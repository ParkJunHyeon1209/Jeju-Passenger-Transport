package com.jeju.inventory.document;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.common.TimeConfig;
import com.jeju.inventory.document.DocumentViews.MechanicDocumentView;
import com.jeju.inventory.photo.Photo;
import com.jeju.inventory.photo.PhotoRepository;
import com.jeju.inventory.photo.PhotoStorage;
import com.jeju.inventory.reading.JobKind;
import com.jeju.inventory.reading.ReadingJobService;
import com.jeju.inventory.resolve.MappingMethod;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import com.jeju.inventory.shift.ShiftCalculator;
import com.jeju.inventory.user.User;
import com.jeju.inventory.user.UserRepository;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/**
 * 정비원 쪽 문서 일(M-01~M-06, M-08): 사진 등록, 판독 결과 확인·취소, 구분 바꾸기, 반려 문서 처리,
 * 기한 지난 문서 자동 넘김.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class DocumentRegistrationService {

    private static final Set<String> PHOTO_TYPES = Set.of("image/jpeg", "image/png", "image/webp");
    /** 원본은 열지 않고 보관만 하므로 아이폰 형식(HEIC)도 받는다 */
    private static final Set<String> ORIGINAL_TYPES =
            Set.of("image/jpeg", "image/png", "image/webp", "image/heic", "image/heif");

    private final DocumentRepository documentRepository;
    private final DocumentQueryService queryService;
    private final DocNoGenerator docNoGenerator;
    private final PhotoStorage photoStorage;
    private final PhotoRepository photoRepository;
    private final UserRepository userRepository;
    private final ReadingJobService readingJobs;
    private final ItemReresolver reresolver;
    private final SettingService settings;
    private final AuditService audit;
    private final AppProperties props;
    private final Clock clock;

    /**
     * 사진 등록. 문서·사진을 저장하고 판독 작업을 넣은 뒤 바로 돌려준다(판독은 따로 돈다, R-08).
     * 근무조 날짜는 이 순간의 설정값으로 정해 문서에 남긴다. 정비원 확인 기한은 판독이 끝날 때 정한다(R-37).
     *
     * @param file     화면이 줄인 사진. 판독과 화면 표시에 쓴다
     * @param original 찍은 그대로의 원본. 증빙으로 보관만 한다. 배포 전에 열어 둔 화면은 보내지 않아 null일 수 있다
     */
    @Transactional
    public MechanicDocumentView register(LoginUser me, Direction direction, MultipartFile file,
                                         MultipartFile original) {
        if (direction == null) {
            throw ApiException.badRequest("DIRECTION_REQUIRED", "입고 또는 출고를 고르세요.");
        }
        return queryService.toMechanicView(save(me, direction, file, original, null));
    }

    /**
     * 반려 문서 또는 판독이 다시 찍으라고 한 문서를 다시 촬영(M-08). 새 문서를 만들어 원래 문서와 잇는다.
     * 근무조 날짜는 원래 문서의 것을 물려받는다(부품을 쓴 날은 그대로이므로).
     * 다시 찍으라고 한 문서는 관리팀에 간 적이 없으므로 정비원 취소로 닫는다(반려 문서는 다시 촬영으로 기록).
     */
    @Transactional
    public MechanicDocumentView reshoot(LoginUser me, Long id, MultipartFile file, MultipartFile originalPhoto) {
        Document original = loadOwnRetakeOrRejected(me, id);
        Document doc = save(me, original.getDirection(), file, originalPhoto, original);
        if (original.isRetakeOpen()) {
            original.cancelByMechanic(Instant.now(clock));
            audit.entry(AuditAction.DOC_RESHOOT, AuditTarget.DOCUMENT, original.getId())
                    .label(original.getDocNo()).document(original.getId())
                    .field("status", DocumentStatus.MECHANIC_PENDING, DocumentStatus.MECHANIC_CANCELLED)
                    .detail(Map.of("새_문서", doc.getDocNo(), "다시_찍기_사유", original.getRetakeReason()))
                    .by(me.id()).save();
            return queryService.toMechanicView(doc);
        }
        original.resolveReject(RejectResolution.RESHOT, Instant.now(clock));
        audit.entry(AuditAction.DOC_RESHOOT, AuditTarget.DOCUMENT, original.getId())
                .label(original.getDocNo()).document(original.getId())
                .field("rejectResolution", null, RejectResolution.RESHOT)
                .detail(Map.of("새_문서", doc.getDocNo())).by(me.id()).save();
        return queryService.toMechanicView(doc);
    }

    /** 반려 문서 또는 다시 찍으라고 한 문서의 등록 취소(M-08). 문서와 사진은 지우지 않고 없던 일로만 친다. */
    @Transactional
    public MechanicDocumentView withdraw(LoginUser me, Long id) {
        Document doc = loadOwnRetakeOrRejected(me, id);
        if (doc.isRetakeOpen()) {
            doc.cancelByMechanic(Instant.now(clock));
            audit.entry(AuditAction.DOC_WITHDRAW, AuditTarget.DOCUMENT, doc.getId())
                    .label(doc.getDocNo()).document(doc.getId())
                    .field("status", DocumentStatus.MECHANIC_PENDING, DocumentStatus.MECHANIC_CANCELLED)
                    .detail(Map.of("다시_찍기_사유", doc.getRetakeReason())).by(me.id()).save();
            return queryService.toMechanicView(doc);
        }
        doc.resolveReject(RejectResolution.WITHDRAWN, Instant.now(clock));
        audit.entry(AuditAction.DOC_WITHDRAW, AuditTarget.DOCUMENT, doc.getId())
                .label(doc.getDocNo()).document(doc.getId())
                .field("rejectResolution", null, RejectResolution.WITHDRAWN).by(me.id()).save();
        return queryService.toMechanicView(doc);
    }

    private Document save(LoginUser me, Direction direction, MultipartFile file, MultipartFile original,
                          Document reshootOf) {
        if (file == null || file.isEmpty() || original != null && original.isEmpty()) {
            throw ApiException.badRequest("PHOTO_REQUIRED", "사진이 없습니다.");
        }
        String contentType = file.getContentType() == null ? "" : file.getContentType();
        // SVG처럼 안에 코드를 담을 수 있는 그림은 받지 않는다(사진을 열 때 실행될 수 있음)
        if (!PHOTO_TYPES.contains(contentType)) {
            throw ApiException.badRequest("PHOTO_TYPE", "사진 파일(JPG, PNG, WEBP)만 올릴 수 있습니다.");
        }
        byte[] bytes = bytesOf(file);
        byte[] originalBytes = original == null ? null : bytesOf(original);
        User user = userRepository.findById(me.id()).orElseThrow(() -> ApiException.notFound("사용자"));
        Instant now = Instant.now(clock);
        LocalDate registeredDate = LocalDate.ofInstant(now, TimeConfig.KST);
        LocalDate shiftDate = reshootOf != null ? reshootOf.getShiftDate()
                : ShiftCalculator.shiftDate(now, user.getShiftType(), settings.getTime(SettingKey.SHIFT_DAY_START),
                        settings.getTime(SettingKey.SHIFT_NIGHT_START), TimeConfig.KST);

        // 증빙인 원본부터 저장한다. 원본을 저장하지 못하면 등록하지 않아, 원본 없는 서류가 생기지 않는다
        String originalKey = originalBytes == null ? null
                : photoStorage.storeOriginal(originalBytes, originalType(original));
        String key = photoStorage.store(bytes, contentType);
        Photo photo = photoRepository.save(new Photo(key, originalKey, contentType, bytes.length, user.getId(), now));
        Document doc = documentRepository.save(new Document(docNoGenerator.next(registeredDate), direction, photo,
                user, now, shiftDate, reshootOf));
        readingJobs.enqueue(doc.getId(), JobKind.READ, user.getId());
        return doc;
    }

    private static byte[] bytesOf(MultipartFile file) {
        try {
            return file.getBytes();
        } catch (IOException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "PHOTO_READ", "사진을 읽지 못했습니다.");
        }
    }

    /** 모르는 형식이어도 등록을 막지 않고 그대로 보관한다. 브라우저가 그림으로 열어 실행하지 않게 일반 파일로 적는다 */
    private static String originalType(MultipartFile original) {
        String type = original.getContentType();
        return type != null && ORIGINAL_TYPES.contains(type) ? type : "application/octet-stream";
    }

    /**
     * 정비원 확인: 판독 결과를 사진과 비교해 맞으면 관리팀 검토 대기로 넘긴다.
     * 같은 사진에서 나온 정비원 확인 대기 서류(차량마다 나뉜 서류, 2026-12-21)도 함께 넘긴다. 정비원은 사진 한 장을 보고
     * 확인하므로 한 건만 넘기면 나머지가 기한이 지나 "정비원 미확인"으로 넘어가기 때문이다. 이력은 서류마다 남긴다.
     */
    @Transactional
    public MechanicDocumentView confirm(LoginUser me, Long id) {
        Document doc = loadOwnPending(me, id);
        List<Document> together = withSamePhotoPending(doc);
        for (Document d : together) {
            if (d.getReadStatus() == ReadStatus.WAITING || d.getReadStatus() == ReadStatus.READING) {
                throw ApiException.conflict("READ_NOT_FINISHED", "판독이 끝난 뒤 확인할 수 있습니다.");
            }
            // 다시 찍으라고 한 문서는 읽은 내용이 없으므로 관리팀으로 넘기지 않는다(화면 MechanicDocumentPage와 같은 코드)
            if (d.isRetakeOpen()) {
                throw ApiException.conflict("RETAKE_REQUIRED", "AI 판독이 다시 찍기를 요청한 문서입니다. 다시 찍거나 등록을 취소해 주세요.");
            }
        }
        Instant now = Instant.now(clock);
        for (Document d : together) {
            d.confirmByMechanic(now);
            audit.entry(AuditAction.DOC_MECHANIC_CONFIRM, AuditTarget.DOCUMENT, d.getId())
                    .label(d.getDocNo()).document(d.getId())
                    .field("status", DocumentStatus.MECHANIC_PENDING, DocumentStatus.REVIEW_PENDING)
                    .detail(togetherDetail(doc, d)).by(me.id()).save();
        }
        return queryService.toMechanicView(doc);
    }

    /**
     * 정비원 취소: 잘못 찍은 사진 등. 문서는 지우지 않고 정비원 취소 상태로 남긴다(재고·마감 건수에서 빠짐).
     * 누른 서류 한 건만 취소한다. 같은 사진에서 차량마다 나뉜 서류(2026-12-21)라도 한 차량만 잘못 읽혔을 수 있으므로
     * 다른 차량 서류는 그대로 둔다(2026-12-22). 정비원 화면은 취소한 뒤 남은 확인 대기 차량으로 넘어간다.
     */
    @Transactional
    public MechanicDocumentView cancel(LoginUser me, Long id, String reason) {
        Document doc = loadOwnPending(me, id);
        doc.cancelByMechanic(Instant.now(clock));
        audit.entry(AuditAction.DOC_MECHANIC_CANCEL, AuditTarget.DOCUMENT, doc.getId())
                .label(doc.getDocNo()).document(doc.getId())
                .field("status", DocumentStatus.MECHANIC_PENDING, DocumentStatus.MECHANIC_CANCELLED)
                .reason(Texts.trimToNull(reason)).by(me.id()).save();
        return queryService.toMechanicView(doc);
    }

    /**
     * 정비원 재판독: 사진은 괜찮은데 잘못 읽었을 때, 취소하지 않고 같은 사진을 다시 읽는다. 앞서 읽은 줄은 판독이 끝나면 새 줄로 바뀐다.
     * 읽는 동안 관리팀으로 자동으로 넘어가지 않게 확인 기한을 비우고, 판독이 끝날 때 다시 정한다(R-37).
     * 다시 찍으라고 한 문서는 같은 사진을 읽어도 결과가 같으므로 받지 않는다.
     */
    @Transactional
    public MechanicDocumentView reread(LoginUser me, Long id) {
        Document doc = loadOwnPending(me, id);
        if (doc.getReadStatus() == ReadStatus.WAITING || doc.getReadStatus() == ReadStatus.READING) {
            throw ApiException.conflict("READ_IN_PROGRESS", "이미 판독 중입니다.");
        }
        if (doc.isRetakeOpen()) {
            throw ApiException.conflict("RETAKE_REQUIRED", "AI 판독이 다시 찍기를 요청한 문서입니다. 다시 찍거나 등록을 취소해 주세요.");
        }
        audit.entry(AuditAction.DOC_REREAD, AuditTarget.DOCUMENT, doc.getId())
                .label(doc.getDocNo()).document(doc.getId())
                .field("readStatus", doc.getReadStatus(), ReadStatus.WAITING).by(me.id()).save();
        doc.markReadWaiting(Instant.now(clock));
        doc.startMechanicDeadline(null);
        readingJobs.enqueue(doc.getId(), JobKind.READ, me.id());
        return queryService.toMechanicView(doc);
    }

    /** 이 서류와, 같은 사진에서 나온 본인의 정비원 확인 대기 서류(이 서류가 맨 앞) */
    private List<Document> withSamePhotoPending(Document doc) {
        List<Document> out = new ArrayList<>(List.of(doc));
        documentRepository.findByPhoto_IdAndIdNotOrderByIdAsc(doc.getPhoto().getId(), doc.getId()).stream()
                .filter(d -> d.getStatus() == DocumentStatus.MECHANIC_PENDING
                        && d.getRegisteredBy().getId().equals(doc.getRegisteredBy().getId()))
                .forEach(out::add);
        return out;
    }

    /** 함께 처리된 서류의 이력에는 정비원이 실제로 누른 서류를 남긴다(누른 서류 자신은 없음) */
    private static Map<String, Object> togetherDetail(Document pressed, Document d) {
        return pressed == d ? null : Map.of("같은_사진으로_함께_처리", pressed.getDocNo());
    }

    /** 입고·출고를 잘못 눌렀을 때 정비원이 바꾼다. 판독이 끝났으면 코드를 처음부터 다시 정한다. */
    @Transactional
    public MechanicDocumentView changeDirection(LoginUser me, Long id, Direction direction) {
        Document doc = loadOwnPending(me, id);
        if (direction == null || direction == doc.getDirection()) {
            return queryService.toMechanicView(doc);
        }
        Direction before = doc.getDirection();
        doc.changeDirection(direction, doc.getShiftDate(), Instant.now(clock));
        audit.entry(AuditAction.DOC_UPDATE, AuditTarget.DOCUMENT, doc.getId())
                .label(doc.getDocNo()).document(doc.getId())
                .field("direction", before, direction).by(me.id()).save();
        if (doc.getReadStatus() == ReadStatus.DONE) {
            reresolver.fresh(doc, i -> true, me.id(), "구분 변경");
            enqueueRecommendIfNeeded(doc, me.id());
        }
        return queryService.toMechanicView(doc);
    }

    /**
     * 정비원 확인 기한이 지난 문서를 관리팀 검토 대기로 넘긴다(M-06, 정비원 미확인 표시).
     * 기록에는 그 문서의 기한(판독이 끝날 때 정한 값)을 함께 남긴다.
     * 같은 클래스 안에서 부르면 autoForwardOverdue의 @Transactional이 걸리지 않아 상태는 저장되지 않고 이력만 쌓인다.
     * 그래서 여기에도 붙인다.
     */
    @Scheduled(fixedDelay = 10_000, initialDelay = 10_000)
    @Transactional
    public void scheduledAutoForward() {
        if (props.reading().schedulerEnabled()) {
            int count = autoForwardOverdue();
            if (count > 0) {
                log.info("정비원 확인 기한이 지난 문서 {}건을 관리팀 검토 대기로 넘겼습니다.", count);
            }
        }
    }

    @Transactional
    public int autoForwardOverdue() {
        Instant now = Instant.now(clock);
        List<Document> overdue = documentRepository.findByStatusAndMechanicDeadlineAtBefore(
                DocumentStatus.MECHANIC_PENDING, now);
        for (Document doc : overdue) {
            Map<String, Object> detail = new LinkedHashMap<>();
            detail.put("정비원확인기한", doc.getMechanicDeadlineAt().toString());
            detail.put("판독상태", doc.getReadStatus().name());
            doc.autoForward(now);
            audit.entry(AuditAction.DOC_AUTO_FORWARD, AuditTarget.DOCUMENT, doc.getId())
                    .label(doc.getDocNo()).document(doc.getId())
                    .field("status", DocumentStatus.MECHANIC_PENDING, DocumentStatus.REVIEW_PENDING)
                    .detail(detail).by(null).save();
        }
        return overdue.size();
    }

    void enqueueRecommendIfNeeded(Document doc, Long userId) {
        boolean needs = doc.getItems().stream()
                .anyMatch(i -> !i.isNotPart() && i.getMappingMethod() == MappingMethod.UNREGISTERED);
        if (needs) {
            readingJobs.enqueue(doc.getId(), JobKind.RECOMMEND, userId);
        }
    }

    private Document loadOwnRetakeOrRejected(LoginUser me, Long id) {
        Document doc = documentRepository.findDetail(id).orElseThrow(() -> ApiException.notFound("문서"));
        if (!doc.getRegisteredBy().getId().equals(me.id())) {
            throw ApiException.forbidden("본인이 등록한 문서만 바꿀 수 있습니다.");
        }
        if (!doc.isRejectOpen() && !doc.isRetakeOpen()) {
            throw ApiException.conflict("NOT_REJECTED", "반려·다시 찍기 요청 문서가 아니거나 이미 처리한 문서입니다.");
        }
        return doc;
    }

    private Document loadOwnPending(LoginUser me, Long id) {
        Document doc = documentRepository.findDetail(id).orElseThrow(() -> ApiException.notFound("문서"));
        if (!doc.getRegisteredBy().getId().equals(me.id())) {
            throw ApiException.forbidden("본인이 등록한 문서만 바꿀 수 있습니다.");
        }
        if (doc.getStatus() != DocumentStatus.MECHANIC_PENDING) {
            throw ApiException.conflict("NOT_MECHANIC_PENDING", "이미 관리팀으로 넘어갔거나 취소한 문서입니다.");
        }
        return doc;
    }
}
