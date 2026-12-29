package com.jeju.inventory.document;

import com.jeju.inventory.audit.AuditLog;
import com.jeju.inventory.audit.AuditLogRepository;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.common.TimeConfig;
import com.jeju.inventory.document.DocumentViews.AdminDocumentDetail;
import com.jeju.inventory.document.DocumentViews.AdminItemView;
import com.jeju.inventory.document.DocumentViews.AuditLogView;
import com.jeju.inventory.document.DocumentViews.Basis;
import com.jeju.inventory.document.DocumentViews.Candidate;
import com.jeju.inventory.document.DocumentViews.CheckView;
import com.jeju.inventory.document.DocumentViews.DocumentPage;
import com.jeju.inventory.document.DocumentViews.DocumentSummary;
import com.jeju.inventory.document.DocumentViews.IdName;
import com.jeju.inventory.document.DocumentViews.MechanicDocumentView;
import com.jeju.inventory.document.DocumentViews.MechanicItemView;
import com.jeju.inventory.document.DocumentViews.PartRef;
import com.jeju.inventory.document.DocumentViews.RejectView;
import com.jeju.inventory.document.DocumentViews.SamePhotoDoc;
import com.jeju.inventory.document.DocumentViews.VehicleView;
import com.jeju.inventory.master.Vehicle;
import com.jeju.inventory.resolve.MasterSnapshot;
import com.jeju.inventory.resolve.MasterSnapshotLoader;
import com.jeju.inventory.resolve.VehicleInfo;
import com.jeju.inventory.user.User;
import com.jeju.inventory.user.UserRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 문서 조회(정비원·관리팀). 바꾸는 일은 하지 않는다. */
@Service
@RequiredArgsConstructor
public class DocumentQueryService {

    /** 정비원 홈의 최근 등록 목록 건수(M-02). */
    static final int MECHANIC_RECENT = 15;

    private static final int MAX_PAGE_SIZE = 200;

    /** 기간을 안 정했을 때의 처음과 끝. 모든 등록일이 들어간다. */
    private static final LocalDate EARLIEST = LocalDate.of(2000, 1, 1);
    private static final LocalDate LATEST = LocalDate.of(9999, 1, 1);

    private final DocumentRepository documentRepository;
    private final DocumentChecks checks;
    private final MasterSnapshotLoader snapshotLoader;
    private final AuditLogRepository auditLogRepository;
    private final UserRepository userRepository;

    @Transactional(readOnly = true)
    public List<MechanicDocumentView> mechanicRecent(Long userId) {
        return documentRepository.findByRegisteredBy_IdOrderByRegisteredAtDesc(userId,
                        PageRequest.of(0, MECHANIC_RECENT))
                .stream().map(this::toMechanicView).toList();
    }

    /**
     * 다시 찍어야 할 문서(M-08): 처리하지 않은 반려 문서 + 판독이 다시 찍으라고 한 문서(retakeReason).
     * 둘 다 정비원이 다시 찍거나 등록을 취소해야 한다. 최근 것부터.
     */
    @Transactional(readOnly = true)
    public List<MechanicDocumentView> mechanicRejected(Long userId) {
        List<Document> docs = new ArrayList<>(documentRepository
                .findByRegisteredBy_IdAndStatusAndRejectResolutionIsNullOrderByRejectedAtDesc(userId,
                        DocumentStatus.REJECTED));
        docs.addAll(documentRepository.findByRegisteredBy_IdAndStatusAndRetakeReasonIsNotNullOrderByRegisteredAtDesc(
                userId, DocumentStatus.MECHANIC_PENDING));
        docs.sort(Comparator.comparing((Document d) -> d.getRejectedAt() != null ? d.getRejectedAt()
                : d.getRegisteredAt()).reversed());
        return docs.stream().map(this::toMechanicView).toList();
    }

    @Transactional(readOnly = true)
    public MechanicDocumentView mechanicDetail(Long id, Long userId) {
        Document doc = documentRepository.findDetail(id).orElseThrow(() -> ApiException.notFound("문서"));
        if (!doc.getRegisteredBy().getId().equals(userId)) {
            throw ApiException.forbidden("본인이 등록한 문서만 볼 수 있습니다.");
        }
        return toMechanicView(doc);
    }

    /**
     * 관리팀 목록 조건. statuses 말고는 null이면 거르지 않는다.
     *
     * @param registeredBy 등록한 정비원
     * @param from         등록일(한국 시간) 시작. 근무조 날짜가 아니다
     * @param to           등록일(한국 시간) 끝. 그날까지 들어간다
     */
    public record AdminListFilter(Collection<DocumentStatus> statuses, Direction direction, Long registeredBy,
                                  LocalDate from, LocalDate to) {
    }

    @Transactional(readOnly = true)
    public List<DocumentSummary> adminList(AdminListFilter filter, int limit) {
        LocalDate from = filter.from() == null ? EARLIEST : filter.from();
        LocalDate to = filter.to() == null ? LATEST : filter.to();
        if (to.isBefore(from)) {
            throw ApiException.badRequest("INVALID_PERIOD", "기간을 확인하세요(시작일 ≤ 끝일).");
        }
        return documentRepository.findForAdmin(filter.statuses(),
                        filter.direction() == null ? EnumSet.allOf(Direction.class) : EnumSet.of(filter.direction()),
                        filter.registeredBy(), from.atStartOfDay(TimeConfig.KST).toInstant(),
                        to.plusDays(1).atStartOfDay(TimeConfig.KST).toInstant(), PageRequest.of(0, limit))
                .stream().map(this::toSummary).toList();
    }

    /** 검토 목록의 한 페이지(A-01). 문서가 아무리 많아도 잘리지 않게 거르기·검색·세기를 모두 DB에서 한다. */
    @Transactional(readOnly = true)
    public DocumentPage adminPage(Collection<DocumentStatus> statuses, Direction direction, String keyword,
                                  int page, int size) {
        int pageNo = Math.max(0, page);
        int pageSize = Math.min(Math.max(1, size), MAX_PAGE_SIZE);
        var found = documentRepository.findPageForAdmin(statuses,
                direction == null ? EnumSet.allOf(Direction.class) : EnumSet.of(direction),
                Texts.isBlank(keyword) ? "" : keyword.trim().toLowerCase(Locale.ROOT),
                PageRequest.of(pageNo, pageSize));
        return new DocumentPage(found.getTotalElements(), pageNo, pageSize,
                found.stream().map(this::toSummary).toList());
    }

    @Transactional(readOnly = true)
    public AdminDocumentDetail adminDetail(Long id) {
        Document doc = documentRepository.findDetail(id).orElseThrow(() -> ApiException.notFound("문서"));
        DocumentChecks.Evaluation eval = checks.evaluate(doc);
        MasterSnapshot snapshot = snapshotLoader.load();
        VehicleInfo vehicleInfo = MasterSnapshotLoader.toInfo(doc.getVehicle());
        Map<Long, String> userNames = userNames();

        List<AdminItemView> items = doc.getItems().stream()
                .map(item -> toItemView(doc, item, eval, snapshot, vehicleInfo)).toList();
        boolean vatIncluded = checks.vatIncluded(doc);
        BigDecimal total = Vat.supplyOf(writtenAmount(doc), vatIncluded);
        var ctx = eval.context();
        Long dateDiff = doc.getDocDate() == null ? null
                : Math.abs(ChronoUnit.DAYS.between(doc.getDocDate(), ctx.registeredDate()));
        return new AdminDocumentDetail(doc.getId(), doc.getDocNo(), doc.getDirection(), doc.getStatus(),
                doc.getReadStatus(), doc.getReadError(), doc.getDocType(),
                doc.getVendor() == null ? null : new IdName(doc.getVendor().getId(), doc.getVendor().getName()),
                doc.getRawVendor(), toVehicleView(doc.getVehicle()), doc.getRawPlate(),
                doc.getRawDocDate(), doc.getDocDate(),
                doc.getShiftDate(), doc.getRegisteredAt(),
                new IdName(doc.getRegisteredBy().getId(), doc.getRegisteredBy().getName()),
                doc.getMechanicDeadlineAt(), doc.getMechanicConfirmedAt(), doc.isAutoForwarded(),
                doc.getApprovedBy() == null ? null : new IdName(doc.getApprovedBy(), userNames.get(doc.getApprovedBy())),
                doc.getApprovedAt(), doc.getCancelReason(), doc.getPhoto().getId(), doc.getVersion(),
                eval.result().canApprove(), eval.result().blockingLineCount(),
                eval.result().documentCodes().stream().map(CheckView::of).toList(),
                new Basis(ctx.priceTolerancePercent(), ctx.dateCheckDays(), ctx.registeredDate(), dateDiff),
                items, total, vatIncluded, rejectView(doc), reshootOf(doc));
    }

    @Transactional(readOnly = true)
    public List<AuditLogView> documentAuditLogs(Long documentId) {
        Map<Long, String> names = userNames();
        return auditLogRepository.findByDocumentIdOrderByAtAscIdAsc(documentId).stream()
                .map(a -> toAuditView(a, names)).toList();
    }

    @Transactional(readOnly = true)
    public List<AuditLogView> recentAuditLogs() {
        Map<Long, String> names = userNames();
        return auditLogRepository.findTop200ByOrderByAtDescIdDesc().stream()
                .map(a -> toAuditView(a, names)).toList();
    }

    static AuditLogView toAuditView(AuditLog a, Map<Long, String> names) {
        return new AuditLogView(a.getId(), a.getAt(), a.getAction().name(), a.getAction().label(),
                a.getTargetType().name(), a.getTargetId(), a.getTargetLabel(), a.getField(), a.getBeforeValue(),
                a.getAfterValue(), a.getReason(), a.getDetail(),
                a.getUserId() == null ? null : new IdName(a.getUserId(), names.get(a.getUserId())));
    }

    private Map<Long, String> userNames() {
        return userRepository.findAll().stream().collect(Collectors.toMap(User::getId, User::getName));
    }

    private AdminItemView toItemView(Document doc, DocumentItem item, DocumentChecks.Evaluation eval,
                                     MasterSnapshot snapshot, VehicleInfo vehicleInfo) {
        IdName kind = snapshot.kind(item.getPartKindId()).map(k -> new IdName(k.id(), k.name())).orElse(null);
        PartRef part = snapshot.part(item.getPartId()).map(p -> new PartRef(p.id(), p.code(), p.name()))
                .orElse(null);
        Map<String, Long> kindIdsByName = snapshot.allKinds().stream()
                .collect(Collectors.toMap(MasterSnapshot.KindInfo::name, MasterSnapshot.KindInfo::id, (a, b) -> a));
        List<IdName> recs = item.getRecommendations() == null ? List.of()
                : item.getRecommendations().stream().map(n -> new IdName(kindIdsByName.get(n), n)).toList();
        ReferencePriceQuery.Reference ref = item.getPartId() == null ? null : eval.references().get(item.getPartId());
        BigDecimal diff = null;
        if (ref != null && ref.price().signum() != 0 && item.getUnitPrice() != null) {
            diff = item.getUnitPrice().subtract(ref.price()).multiply(BigDecimal.valueOf(100))
                    .divide(ref.price(), 1, RoundingMode.HALF_UP);
        }
        List<Candidate> candidates = item.getPartKindId() == null ? List.of()
                : snapshot.activePartsOfKind(item.getPartKindId()).stream()
                .map(p -> new Candidate(p.id(), p.code(), p.name(), p.scope(),
                        doc.getDirection() == Direction.OUT && vehicleInfo != null ? p.fits(vehicleInfo) : null))
                .toList();
        return new AdminItemView(item.getId(), item.itemNo(), item.getLineNo(), item.getRawName(),
                item.getRawPartNo(), kind, part, item.getMappingMethod(),
                item.getMappingMethod() == null ? null : item.getMappingMethod().label(), recs,
                item.getQuantity(), item.getUnitPrice(), item.amount(), item.isNotPart(),
                ref == null ? null : ref.price(), ref == null ? null : ref.source(), diff,
                eval.result().codesOf(item.getId()).stream().map(CheckView::of).toList(), candidates,
                item.getRawUnit(), item.getUnitKind(), item.getUnitsPerSet(), item.unitChoices(), item.getUnitFactor(),
                item.getCapacityUnit(), item.getReadName());
    }

    private DocumentSummary toSummary(Document doc) {
        DocumentChecker.Result r = checks.evaluateLight(doc);
        BigDecimal written = writtenAmount(doc);
        boolean vatIncluded = checks.vatIncluded(doc);
        BigDecimal supply = Vat.supplyOf(written, vatIncluded);
        return new DocumentSummary(doc.getId(), doc.getDocNo(), doc.getDirection(), doc.getStatus(),
                doc.getReadStatus(), doc.getDocType(), doc.getVendor() == null ? null : doc.getVendor().getName(),
                doc.getRawVendor(), doc.getVehicle() == null ? null : doc.getVehicle().getPlateNo(),
                doc.getRawPlate(), doc.getVehicle() == null ? null : doc.getVehicle().getVehicleType().getName(),
                doc.getDocDate(), doc.getShiftDate(), doc.getRegisteredAt(),
                new IdName(doc.getRegisteredBy().getId(), doc.getRegisteredBy().getName()),
                doc.getMechanicDeadlineAt(), doc.isAutoForwarded(), doc.getItems().size(),
                r.blockingLineCount(), r.canApprove(), supply, vatIncluded ? written : Vat.add(supply),
                doc.getApprovedAt(), doc.getRejectReason(), doc.getRejectResolution());
    }

    /** 서류에 적힌 금액 합계. 영수증이면 부가세가 들어 있다. */
    private static BigDecimal writtenAmount(Document doc) {
        return doc.getItems().stream()
                .filter(i -> !i.isNotPart() && i.amount() != null)
                .map(DocumentItem::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** 반려된 적이 없으면 null. */
    private RejectView rejectView(Document doc) {
        if (doc.getRejectedAt() == null) {
            return null;
        }
        IdName by = userRepository.findById(doc.getRejectedBy()).map(u -> new IdName(u.getId(), u.getName()))
                .orElse(null);
        IdName newDocument = doc.getRejectResolution() != RejectResolution.RESHOT ? null
                : documentRepository.findFirstByReshootOf_Id(doc.getId())
                .map(d -> new IdName(d.getId(), d.getDocNo())).orElse(null);
        return new RejectView(doc.getRejectReason(), doc.getRejectedAt(), by, doc.getRejectResolution(),
                doc.getRejectResolvedAt(), newDocument);
    }

    private static IdName reshootOf(Document doc) {
        Document original = doc.getReshootOf();
        return original == null ? null : new IdName(original.getId(), original.getDocNo());
    }

    MechanicDocumentView toMechanicView(Document doc) {
        MasterSnapshot snapshot = snapshotLoader.load();
        boolean directionMismatch = checks.evaluateLight(doc).documentCodes().contains(CheckCode.DIRECTION_MISMATCH);
        return new MechanicDocumentView(doc.getId(), doc.getDocNo(), doc.getDirection(), doc.getStatus(),
                doc.getReadStatus(), doc.getReadError(), doc.getRetakeReason(), doc.getDocType(), doc.getRawVendor(),
                doc.getVendor() == null ? null : doc.getVendor().getId(),
                doc.getVendor() == null ? null : doc.getVendor().getName(), doc.getRawPlate(),
                doc.getVehicle() == null ? null : doc.getVehicle().getPlateNo(), doc.getDocDate(),
                doc.getShiftDate(), doc.getRegisteredAt(), doc.getMechanicDeadlineAt(), doc.isAutoForwarded(),
                directionMismatch, doc.getPhoto().getId(), mechanicItems(doc, snapshot), rejectView(doc),
                reshootOf(doc), doc.getVersion(), toVehicleView(doc.getVehicle()), samePhotoDocs(doc, snapshot));
    }

    private static List<MechanicItemView> mechanicItems(Document doc, MasterSnapshot snapshot) {
        return doc.getItems().stream().map(i -> {
            var part = snapshot.part(i.getPartId());
            return new MechanicItemView(i.getId(), i.getLineNo(), i.getRawName(), i.getRawPartNo(),
                    i.getQuantity(), i.getUnitPrice(), i.getMappingMethod(),
                    !i.isNotPart() && i.getMappingMethod() != null && i.getMappingMethod().needsCheck(),
                    i.isNotPart(), snapshot.kind(i.getPartKindId()).map(MasterSnapshot.KindInfo::name)
                    .orElse(null), part.map(p -> p.code()).orElse(null), part.map(p -> p.name()).orElse(null),
                    i.getRawUnit(), i.getUnitKind(), i.getUnitsPerSet(), i.amount(), i.getUnitFactor(),
                    i.getCapacityUnit());
        }).toList();
    }

    /** 같은 사진에서 나온 다른 서류(차량마다 나뉜 서류, 2026-12-21). 정비원이 첫 서류만 보고 모두를 확인하지 않게 함께 준다 */
    private List<SamePhotoDoc> samePhotoDocs(Document doc, MasterSnapshot snapshot) {
        return documentRepository.findByPhoto_IdAndIdNotOrderByIdAsc(doc.getPhoto().getId(), doc.getId()).stream()
                .map(d -> new SamePhotoDoc(d.getId(), d.getDocNo(), d.getStatus(), d.getRawPlate(),
                        toVehicleView(d.getVehicle()), mechanicItems(d, snapshot))).toList();
    }

    private static VehicleView toVehicleView(Vehicle v) {
        if (v == null) {
            return null;
        }
        return new VehicleView(v.getId(), v.getPlateNo(), v.getVehicleType().getCode(), v.getVehicleType().getName(),
                v.getVehicleType().getPowertrain(), v.getModelYear());
    }
}
