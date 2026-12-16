package com.jeju.inventory.document;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.TimeConfig;
import com.jeju.inventory.master.Vehicle;
import com.jeju.inventory.master.Vendor;
import com.jeju.inventory.reading.ReadResult;
import com.jeju.inventory.reading.WrittenDate;
import com.jeju.inventory.resolve.CodeResolver;
import com.jeju.inventory.resolve.MappingMethod;
import com.jeju.inventory.resolve.MasterSnapshot;
import com.jeju.inventory.resolve.MasterSnapshotLoader;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 판독 결과를 문서에 반영한다(판독 작업이 부른다). 줄마다 코드 결정 규칙으로 표준코드를 정한다.
 * 다시 읽기(재판독)라면 지워지는 이전 줄과 바뀌는 머리 정보를 수정이력으로 남긴다.
 */
@Service
@RequiredArgsConstructor
public class DocumentReadApplier {

    /** 재판독으로 생긴 줄은 상세의 "작업"으로 구분한다(사유 칸 reason은 사람이 입력한 사유 전용). */
    private static final String REREAD = "다시 읽기";

    private final DocumentRepository documentRepository;
    private final HeaderMatcher headerMatcher;
    private final MasterSnapshotLoader snapshotLoader;
    private final SettingService settings;
    private final AuditService audit;
    private final Clock clock;

    public record Pending(Long documentId, Direction direction, String storageKey, String contentType) {
    }

    public record RecommendTarget(Long itemId, String rawName) {
    }

    /** 판독 시작: 판독 중으로 바꾸고 사진 위치를 돌려준다. */
    @Transactional
    public Pending startRead(Long documentId) {
        Document doc = documentRepository.findById(documentId).orElseThrow(() -> ApiException.notFound("문서"));
        doc.markReading(Instant.now(clock));
        return new Pending(doc.getId(), doc.getDirection(), doc.getPhoto().getStorageKey(),
                doc.getPhoto().getContentType());
    }

    /**
     * 판독 결과 반영.
     *
     * @return 추천이 필요한 줄(미등록)이 있으면 true
     */
    @Transactional
    public boolean applyRead(Long documentId, ReadResult result, Long requestedBy) {
        Document doc = documentRepository.findDetail(documentId).orElseThrow(() -> ApiException.notFound("문서"));
        Instant now = Instant.now(clock);
        if (result.retake()) {
            applyRetake(doc, result.retakeReason(), now);
            return false;
        }
        boolean reread = !doc.getItems().isEmpty();

        Vendor vendor = headerMatcher.matchVendor(result.vendor());
        Vehicle vehicle = headerMatcher.matchVehicle(result.plate());
        LocalDate docDate = docDateOf(doc, result.rawDate());
        if (reread) {
            recordReread(doc, result, vendor, vehicle, docDate, requestedBy);
        }
        doc.applyReadHeader(result.docType(), result.vendor(), vendor, result.plate(), vehicle,
                result.rawDate(), docDate);

        // 같은 (문서, 줄번호)가 겹치지 않도록 이전 줄을 먼저 지운다
        doc.replaceItems(List.of());
        documentRepository.flush();

        if (result.failed()) {
            String reason = result.failReason() == null ? "품목을 읽지 못했습니다" : result.failReason();
            doc.replaceItems(List.of(DocumentItem.readFailed(reason)));
            doc.markReadFailed(reason, now);
            startDeadline(doc, now);
            return false;
        }

        CodeResolver resolver = new CodeResolver(snapshotLoader.load());
        List<DocumentItem> items = new ArrayList<>();
        int lineNo = 1;
        for (ReadResult.Line line : result.lines()) {
            DocumentItem item = new DocumentItem(lineNo++, line.rawName(), line.rawPartNo(), line.quantity(),
                    line.unitPrice());
            items.add(item);
        }
        doc.replaceItems(items);
        for (DocumentItem item : doc.getItems()) {
            item.applyResolution(Resolutions.fresh(resolver, doc, item));
        }
        doc.markReadDone(now);
        startDeadline(doc, now);
        return doc.getItems().stream().anyMatch(i -> i.getMappingMethod() == MappingMethod.UNREGISTERED);
    }

    /** 적힌 일자를 날짜로. 재판독이어도 처음 등록한 날을 기준으로 연도를 붙여 결과가 달라지지 않게 한다. */
    private LocalDate docDateOf(Document doc, String rawDate) {
        WrittenDate written = WrittenDate.parse(rawDate);
        return written == null ? null : written.resolve(LocalDate.ofInstant(doc.getRegisteredAt(), TimeConfig.KST),
                settings.getInt(SettingKey.DATE_CHECK_DAYS));
    }

    /**
     * 사진 상태 판정에 걸린 문서. 정비원 확인 대기 문서는 다시 찍게 하고(확인 기한을 정하지 않아 자동으로 넘어가지 않음),
     * 이미 관리팀에 있는 문서(재판독)는 다시 찍을 사람이 없으므로 판독 실패로 둔다. 앞서 읽은 줄은 지운다.
     */
    private void applyRetake(Document doc, String reason, Instant now) {
        doc.replaceItems(List.of());
        documentRepository.flush();
        if (doc.getStatus() == DocumentStatus.MECHANIC_PENDING) {
            doc.markRetake(reason, now);
            return;
        }
        doc.replaceItems(List.of(DocumentItem.readFailed(reason)));
        doc.markReadFailed(reason, now);
    }

    @Transactional
    public void failRead(Long documentId, String reason) {
        Document doc = documentRepository.findDetail(documentId).orElseThrow(() -> ApiException.notFound("문서"));
        doc.replaceItems(List.of());
        documentRepository.flush();
        doc.replaceItems(List.of(DocumentItem.readFailed(reason)));
        Instant now = Instant.now(clock);
        doc.markReadFailed(reason, now);
        startDeadline(doc, now);
    }

    private void startDeadline(Document doc, Instant now) {
        doc.startMechanicDeadline(now.plus(Duration.ofMinutes(settings.getInt(SettingKey.MECHANIC_CONFIRM_MINUTES))));
    }

    /** 추천할 줄: 미등록이고 부품 아님이 아닌 줄. */
    @Transactional(readOnly = true)
    public List<RecommendTarget> recommendTargets(Long documentId) {
        Document doc = documentRepository.findDetail(documentId).orElseThrow(() -> ApiException.notFound("문서"));
        return doc.getItems().stream()
                .filter(i -> i.getMappingMethod() == MappingMethod.UNREGISTERED && !i.isNotPart())
                .map(i -> new RecommendTarget(i.getId(), i.getRawName())).toList();
    }

    @Transactional(readOnly = true)
    public List<String> kindNames() {
        return snapshotLoader.load().allKinds().stream().map(MasterSnapshot.KindInfo::name).toList();
    }

    /** 추천 반영. 목록에 없는 이름은 버리고 3개까지만 둔다. 그사이 사람이 고친 줄은 건드리지 않는다. */
    @Transactional
    public void applyRecommendations(Long documentId, Map<Long, List<String>> byItem) {
        Document doc = documentRepository.findDetail(documentId).orElseThrow(() -> ApiException.notFound("문서"));
        Set<String> known = new HashSet<>(kindNames());
        boolean changed = false;
        for (DocumentItem item : doc.getItems()) {
            List<String> names = byItem.get(item.getId());
            if (names == null || item.getMappingMethod() != MappingMethod.UNREGISTERED) {
                continue;
            }
            item.applyRecommendations(names.stream().filter(known::contains).distinct().limit(3).toList());
            changed = true;
        }
        if (changed) {
            doc.touch(Instant.now(clock));
        }
    }

    private void recordReread(Document doc, ReadResult result, Vendor vendor, Vehicle vehicle,
                              LocalDate docDate, Long userId) {
        for (DocumentItem old : doc.getItems()) {
            Map<String, Object> detail = new LinkedHashMap<>();
            detail.put("원문품명", old.getRawName());
            detail.put("매핑방법", old.getMappingMethod() == null ? null : old.getMappingMethod().name());
            detail.put("표준코드ID", old.getPartId());
            detail.put("수량", old.getQuantity());
            detail.put("단가", old.getUnitPrice());
            detail.put("작업", REREAD);
            audit.entry(AuditAction.ITEM_DELETE, AuditTarget.ITEM, old.getId())
                    .label(old.itemNo()).document(doc.getId()).detail(detail).by(userId).save();
        }
        String label = doc.getDocNo();
        Map<String, Object> work = Map.of("작업", REREAD);
        audit.entry(AuditAction.DOC_UPDATE, AuditTarget.DOCUMENT, doc.getId()).label(label).document(doc.getId())
                .field("docType", doc.getDocType(), result.docType()).detail(work).by(userId).saveIfChanged();
        audit.entry(AuditAction.DOC_UPDATE, AuditTarget.DOCUMENT, doc.getId()).label(label).document(doc.getId())
                .field("vendor", doc.getVendor() == null ? doc.getRawVendor() : doc.getVendor().getName(),
                        vendor == null ? result.vendor() : vendor.getName())
                .detail(work).by(userId).saveIfChanged();
        audit.entry(AuditAction.DOC_UPDATE, AuditTarget.DOCUMENT, doc.getId()).label(label).document(doc.getId())
                .field("vehicle", doc.getVehicle() == null ? doc.getRawPlate() : doc.getVehicle().getPlateNo(),
                        vehicle == null ? result.plate() : vehicle.getPlateNo())
                .detail(work).by(userId).saveIfChanged();
        audit.entry(AuditAction.DOC_UPDATE, AuditTarget.DOCUMENT, doc.getId()).label(label).document(doc.getId())
                .field("docDate", doc.getDocDate(), docDate).detail(work).by(userId).saveIfChanged();
    }
}
