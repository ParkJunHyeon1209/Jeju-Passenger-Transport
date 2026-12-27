package com.jeju.inventory.document;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditLogRepository;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.document.DocumentViews.AdminDocumentDetail;
import com.jeju.inventory.master.AliasService;
import com.jeju.inventory.master.Part;
import com.jeju.inventory.master.PartKind;
import com.jeju.inventory.master.PartKindRepository;
import com.jeju.inventory.master.PartRepository;
import com.jeju.inventory.master.Vehicle;
import com.jeju.inventory.master.VehicleRepository;
import com.jeju.inventory.master.Vendor;
import com.jeju.inventory.master.VendorRepository;
import com.jeju.inventory.reading.JobKind;
import com.jeju.inventory.reading.ReadingJobService;
import com.jeju.inventory.resolve.CodeResolver;
import com.jeju.inventory.resolve.MappingMethod;
import com.jeju.inventory.resolve.MasterSnapshotLoader;
import com.jeju.inventory.resolve.ResolveResult;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 관리팀 검토(A-02~A-05): 줄 고치기·추가·삭제, 머리 정보 고치기, 다시 읽기, 승인·승인 취소·반려.
 * 모든 변경은 검토 대기 문서에서만 하고, 화면이 가진 version이 지금과 다르면 거부한다(나중 저장 거부).
 */
@Service
@RequiredArgsConstructor
public class ReviewService {

    private final DocumentRepository documentRepository;
    private final DocumentQueryService queryService;
    private final DocumentChecks checks;
    private final ItemReresolver reresolver;
    private final DocumentRegistrationService registrationService;
    private final MasterSnapshotLoader snapshotLoader;
    private final PartKindRepository partKindRepository;
    private final PartRepository partRepository;
    private final VehicleRepository vehicleRepository;
    private final VendorRepository vendorRepository;
    private final AliasService aliasService;
    private final ReadingJobService readingJobs;
    private final AuditService audit;
    private final AuditLogRepository auditLogRepository;
    private final Clock clock;

    // ───────────── 줄 ─────────────

    /** 부품종류 지정(미등록 품명 등). 코드는 부품종류 안에서 규칙으로 정한다. remember면 별칭으로 남긴다. */
    @Transactional
    public AdminDocumentDetail selectKind(LoginUser me, Long docId, Long itemId, long version, Long kindId,
                                          boolean remember) {
        Document doc = loadEditable(docId, version);
        DocumentItem item = item(doc, itemId);
        PartKind kind = partKindRepository.findById(kindId).orElseThrow(() -> ApiException.notFound("부품종류"));
        CodeResolver resolver = new CodeResolver(snapshotLoader.load());
        ResolveResult r = Resolutions.forKind(resolver, doc, kind.getId());
        MappingMethod method = r.partId() != null ? MappingMethod.MANAGER_SELECTED : r.method();
        changeMapping(me, doc, item, new ResolveResult(method, kind.getId(), r.partId()), "부품종류 지정");
        if (remember) {
            aliasService.learn(item.getRawName(), kind, null, null, me.id(), doc.getDocNo(), "부품종류 지정");
        }
        return touchAndView(doc);
    }

    /**
     * 표준코드 지정(후보 선택 필요·차종 코드 없음 등). remember면 별칭으로 남긴다.
     * 입고는 이 거래처 서류에서만 같은 코드로 바로 정하도록 고정코드+고정거래처로 남기고,
     * 출고는 차량마다 코드가 달라지므로 부품종류만 남긴다.
     */
    @Transactional
    public AdminDocumentDetail selectPart(LoginUser me, Long docId, Long itemId, long version, Long partId,
                                          boolean remember) {
        Document doc = loadEditable(docId, version);
        DocumentItem item = item(doc, itemId);
        Part part = partRepository.findById(partId).orElseThrow(() -> ApiException.notFound("표준코드"));
        if (!part.isActive()) {
            throw ApiException.badRequest("PART_INACTIVE", "사용 중지된 표준코드입니다.");
        }
        changeMapping(me, doc, item, new ResolveResult(MappingMethod.MANAGER_SELECTED, part.getPartKind().getId(),
                part.getId()), "표준코드 지정");
        if (remember) {
            boolean fixToVendor = doc.getDirection() == Direction.IN && doc.getVendor() != null;
            aliasService.learn(item.getRawName(), part.getPartKind(), fixToVendor ? part : null,
                    fixToVendor ? doc.getVendor() : null, me.id(), doc.getDocNo(), "표준코드 지정");
        }
        return touchAndView(doc);
    }

    /** AI 추천 승인. 승인하면 원문 표기를 별칭으로 항상 남긴다(다음부터는 별칭으로 바로 연결). */
    @Transactional
    public AdminDocumentDetail approveRecommendation(LoginUser me, Long docId, Long itemId, long version,
                                                     String kindName) {
        Document doc = loadEditable(docId, version);
        DocumentItem item = item(doc, itemId);
        if (item.getRecommendations() == null || !item.getRecommendations().contains(kindName)) {
            throw ApiException.badRequest("NOT_RECOMMENDED", "추천 목록에 없는 부품종류입니다.");
        }
        PartKind kind = partKindRepository.findByName(kindName)
                .orElseThrow(() -> ApiException.notFound("부품종류"));
        CodeResolver resolver = new CodeResolver(snapshotLoader.load());
        ResolveResult r = Resolutions.forKind(resolver, doc, kind.getId());
        MappingMethod method = r.partId() != null ? MappingMethod.AI_APPROVED : r.method();
        changeMapping(me, doc, item, new ResolveResult(method, kind.getId(), r.partId()), "AI 추천 승인");
        aliasService.learn(item.getRawName(), kind, null, null, me.id(), doc.getDocNo(), "AI 추천 승인");
        return touchAndView(doc);
    }

    /** 수량·단가 고치기(판독 오류 정정). 바뀐 값만 기록한다. */
    @Transactional
    public AdminDocumentDetail updateValues(LoginUser me, Long docId, Long itemId, long version,
                                            BigDecimal quantity, BigDecimal unitPrice) {
        Document doc = loadEditable(docId, version);
        DocumentItem item = item(doc, itemId);
        requireNotNegative(quantity, unitPrice);
        audit.entry(AuditAction.ITEM_UPDATE, AuditTarget.ITEM, item.getId()).label(item.itemNo())
                .document(doc.getId()).field("quantity", item.getQuantity(), quantity).by(me.id()).saveIfChanged();
        audit.entry(AuditAction.ITEM_UPDATE, AuditTarget.ITEM, item.getId()).label(item.itemNo())
                .document(doc.getId()).field("unitPrice", item.getUnitPrice(), unitPrice).by(me.id())
                .saveIfChanged();
        boolean quantityChanged = quantity != null
                && (item.getQuantity() == null || quantity.compareTo(item.getQuantity()) != 0);
        item.changeQuantity(quantity);
        item.changeUnitPrice(unitPrice);
        // 화면의 수량은 재고 단위(L·KG)라, 단위를 모르던 오일류의 수량을 직접 고쳤으면 그 단위로 정한 것이다(1통 → 18)
        if (quantityChanged && item.getCapacityUnit() != null && (item.unitCheckRequired() || item.unitAssumed())) {
            UnitKind before = item.getUnitKind();
            item.confirmCapacityUnit();
            audit.entry(AuditAction.ITEM_UPDATE, AuditTarget.ITEM, item.getId()).label(item.itemNo())
                    .document(doc.getId()).field("unit", before, item.getUnitKind())
                    .detail(Map.of("작업", "수량 직접 입력")).by(me.id()).saveIfChanged();
        }
        return touchAndView(doc);
    }

    /**
     * 단위 고르기(단위 확인 필요, DB v4.2). SET로 관리하는 부품인데 서류만 보고 SET인지 낱개인지 모르는 줄에서
     * 관리팀이 고른다. SET를 고르면 수량·단가를 SET당 개수로 환산한다(휠너트 1SET → 10개). 환산한 숫자와 그때의
     * SET당 개수를 수정이력에 남긴다(부품의 SET당 개수가 나중에 바뀌어도 이 기록은 그때 값으로 보이게).
     * 용량 환산 부품은 L(KG)와 통 중에 고르고, 통이면 용기당 용량을 곱한다(DB v4.3).
     */
    @Transactional
    public AdminDocumentDetail chooseUnit(LoginUser me, Long docId, Long itemId, long version, UnitKind unit) {
        Document doc = loadEditable(docId, version);
        DocumentItem item = item(doc, itemId);
        List<UnitKind> choices = item.unitChoices();
        if (choices.isEmpty()) {
            throw ApiException.badRequest("NOT_SET_PART", "SET나 용량으로 환산하는 부품이 아니라 단위를 고를 수 없습니다.");
        }
        if (!choices.contains(unit)) {
            throw ApiException.badRequest("UNIT_NOT_ALLOWED", "이 줄에서 고를 수 있는 단위: "
                    + choices.stream().map(UnitKind::label).collect(Collectors.joining(", ")));
        }
        // 서류에 "통"으로 적힌 출고를 통으로 확정하면 단위 글자는 같아도 막힌 것이 풀리므로 기록을 남긴다
        boolean confirmed = item.unitCheckRequired();
        UnitKind before = item.getUnitKind();
        BigDecimal quantityBefore = item.getQuantity();
        BigDecimal priceBefore = item.getUnitPrice();
        item.chooseUnit(unit);
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("SET당개수", item.getUnitsPerSet());
        detail.put("용기당용량", item.getContainerCapacity());
        detail.put("적힌단위", item.getRawUnit());
        detail.put("수량_전", quantityBefore);
        detail.put("수량_후", item.getQuantity());
        detail.put("단가_전", priceBefore);
        detail.put("단가_후", item.getUnitPrice());
        if (confirmed || before != unit) {
            audit.entry(AuditAction.ITEM_UPDATE, AuditTarget.ITEM, item.getId()).label(item.itemNo())
                    .document(doc.getId()).field("unit", before, unit).detail(detail).by(me.id()).save();
        }
        return touchAndView(doc);
    }

    /** 부품 아님 표시(운반비·공임 등). 재고·확인 항목에서 빠진다. */
    @Transactional
    public AdminDocumentDetail setNotPart(LoginUser me, Long docId, Long itemId, long version, boolean notPart) {
        Document doc = loadEditable(docId, version);
        DocumentItem item = item(doc, itemId);
        audit.entry(AuditAction.ITEM_UPDATE, AuditTarget.ITEM, item.getId()).label(item.itemNo())
                .document(doc.getId()).field("notPart", item.isNotPart(), notPart).by(me.id()).saveIfChanged();
        item.changeNotPart(notPart);
        return touchAndView(doc);
    }

    /**
     * 품목 줄 추가(A-03, R-28). 판독이 빠뜨린 줄이나 AI가 안 될 때 사람이 직접 넣는다.
     * 판독 실패 문서에 처음 넣으면 "판독 실패" 표시 줄을 치우고 판독 완료로 본다(안 그러면 승인할 수 없다).
     */
    @Transactional
    public AdminDocumentDetail addItem(LoginUser me, Long docId, long version, String rawName, String rawPartNo,
                                       BigDecimal quantity, BigDecimal unitPrice) {
        Document doc = loadEditable(docId, version);
        if (doc.getReadStatus() == ReadStatus.WAITING || doc.getReadStatus() == ReadStatus.READING) {
            throw ApiException.conflict("READ_IN_PROGRESS", "판독이 끝난 뒤 줄을 추가할 수 있습니다.");
        }
        String name = Texts.trimToNull(rawName);
        if (name == null) {
            throw ApiException.badRequest("NAME_REQUIRED", "품명을 입력하세요.");
        }
        requireNotNegative(quantity, unitPrice);
        // 지운 줄의 번호는 다시 쓰지 않는다(수정이력의 품목 번호가 다른 줄을 가리키지 않게)
        int lineNo = nextLineNo(doc);
        if (doc.getReadStatus() == ReadStatus.FAILED) {
            List.copyOf(doc.getItems()).stream().filter(i -> i.getMappingMethod() == MappingMethod.READ_FAILED)
                    .forEach(doc::removeItem);
            audit.entry(AuditAction.DOC_UPDATE, AuditTarget.DOCUMENT, doc.getId()).label(doc.getDocNo())
                    .document(doc.getId()).field("readStatus", ReadStatus.FAILED, ReadStatus.DONE)
                    .detail(Map.of("작업", "품목 직접 입력", "판독실패_사유", String.valueOf(doc.getReadError())))
                    .by(me.id()).save();
            doc.markReadDone(Instant.now(clock));
        }
        DocumentItem item = new DocumentItem(lineNo, name, Texts.trimToNull(rawPartNo), quantity, unitPrice);
        doc.addItem(item);
        CodeResolver resolver = new CodeResolver(snapshotLoader.load());
        ResolveResult resolved = Resolutions.fresh(resolver, doc, item);
        item.applyResolution(resolved, resolver.part(resolved.partId()));
        documentRepository.flush();
        audit.entry(AuditAction.ITEM_ADD, AuditTarget.ITEM, item.getId()).label(item.itemNo())
                .document(doc.getId()).field("item", null, name).detail(itemDetail(item)).by(me.id()).save();
        return touchAndView(doc);
    }

    /** 품목 줄 삭제(A-03, R-28). 사유는 반드시 받고, 지운 줄의 내용은 수정이력에 남긴다. */
    @Transactional
    public AdminDocumentDetail removeItem(LoginUser me, Long docId, Long itemId, long version, String reason) {
        Document doc = loadEditable(docId, version);
        DocumentItem item = item(doc, itemId);
        String r = Texts.trimToNull(reason);
        if (r == null) {
            throw ApiException.badRequest("REASON_REQUIRED", "품목을 삭제하는 사유를 입력하세요.");
        }
        audit.entry(AuditAction.ITEM_REMOVE, AuditTarget.ITEM, item.getId()).label(item.itemNo())
                .document(doc.getId()).field("item", item.getRawName(), null).reason(r).detail(itemDetail(item))
                .by(me.id()).save();
        doc.removeItem(item);
        return touchAndView(doc);
    }

    // ───────────── 머리 정보 ─────────────

    /** 차량번호 바꾸기. 출고는 바뀐 차량으로 코드를 다시 정한다(부품종류는 그대로). */
    @Transactional
    public AdminDocumentDetail changeVehicle(LoginUser me, Long docId, long version, Long vehicleId) {
        Document doc = loadEditable(docId, version);
        Vehicle vehicle = vehicleRepository.findById(vehicleId).orElseThrow(() -> ApiException.notFound("차량"));
        String before = doc.getVehicle() == null ? doc.getRawPlate() : doc.getVehicle().getPlateNo();
        if (doc.getVehicle() != null && doc.getVehicle().getId().equals(vehicle.getId())) {
            return queryService.adminDetail(docId);
        }
        audit.entry(AuditAction.DOC_UPDATE, AuditTarget.DOCUMENT, doc.getId()).label(doc.getDocNo())
                .document(doc.getId()).field("vehicle", before, vehicle.getPlateNo()).by(me.id()).save();
        doc.changeVehicle(vehicle, Instant.now(clock));
        if (doc.getDirection() == Direction.OUT) {
            reresolver.afterVehicleChange(doc, me.id(), "차량번호 변경");
        }
        return touchAndView(doc);
    }

    /** 서류 일자·거래처 고치기. 입고 거래처가 바뀌면 확인이 필요한 줄만 다시 정한다(거래처 고유 품번·별칭). */
    @Transactional
    public AdminDocumentDetail changeHeader(LoginUser me, Long docId, long version, LocalDate docDate,
                                            Long vendorId) {
        Document doc = loadEditable(docId, version);
        Instant now = Instant.now(clock);
        if (!Objects.equals(doc.getDocDate(), docDate)) {
            audit.entry(AuditAction.DOC_UPDATE, AuditTarget.DOCUMENT, doc.getId()).label(doc.getDocNo())
                    .document(doc.getId()).field("docDate", doc.getDocDate(), docDate).by(me.id()).save();
            doc.changeDocDate(docDate, now);
        }
        Long beforeVendorId = doc.getVendor() == null ? null : doc.getVendor().getId();
        if (!Objects.equals(beforeVendorId, vendorId)) {
            Vendor vendor = vendorId == null ? null
                    : vendorRepository.findById(vendorId).orElseThrow(() -> ApiException.notFound("거래처"));
            audit.entry(AuditAction.DOC_UPDATE, AuditTarget.DOCUMENT, doc.getId()).label(doc.getDocNo())
                    .document(doc.getId())
                    .field("vendor", doc.getVendor() == null ? doc.getRawVendor() : doc.getVendor().getName(),
                            vendor == null ? null : vendor.getName())
                    .by(me.id()).save();
            doc.changeVendor(vendor, now);
            if (doc.getDirection() == Direction.IN) {
                reresolver.fresh(doc, i -> i.getMappingMethod() != null && i.getMappingMethod().needsCheck(),
                        me.id(), "거래처 변경");
            }
        }
        return touchAndView(doc);
    }

    /** 구분(입고·출고) 바꾸기. 코드를 처음부터 다시 정하고, 미등록 줄은 추천을 다시 받는다. */
    @Transactional
    public AdminDocumentDetail changeDirection(LoginUser me, Long docId, long version, Direction direction) {
        Document doc = loadEditable(docId, version);
        if (direction == null || direction == doc.getDirection()) {
            return queryService.adminDetail(docId);
        }
        audit.entry(AuditAction.DOC_UPDATE, AuditTarget.DOCUMENT, doc.getId()).label(doc.getDocNo())
                .document(doc.getId()).field("direction", doc.getDirection(), direction).by(me.id()).save();
        doc.changeDirection(direction, doc.getShiftDate(), Instant.now(clock));
        if (doc.getReadStatus() == ReadStatus.DONE) {
            reresolver.fresh(doc, i -> true, me.id(), "구분 변경");
            registrationService.enqueueRecommendIfNeeded(doc, me.id());
        }
        return touchAndView(doc);
    }

    /**
     * 코드 다시 정하기(PRD 7장 바): 별칭·차량·부품의 적용 조건을 고친 뒤, 이 검토 대기 문서에 반영한다.
     * 사람이 고르거나 승인한 줄은 그대로 둔다. 바뀐 줄마다 수정이력이 남는다.
     */
    @Transactional
    public AdminDocumentDetail reresolve(LoginUser me, Long docId, long version) {
        Document doc = loadEditable(docId, version);
        if (doc.getReadStatus() != ReadStatus.DONE) {
            throw ApiException.conflict("READ_NOT_DONE", "판독이 끝난 문서만 코드를 다시 정할 수 있습니다.");
        }
        reresolver.fresh(doc, i -> i.getMappingMethod() != MappingMethod.MANAGER_SELECTED
                && i.getMappingMethod() != MappingMethod.AI_APPROVED, me.id(), "코드 다시 정하기");
        return touchAndView(doc);
    }

    /** 다시 읽기(재판독). 판독이 끝나면 이전 줄은 지워지고 지운 줄은 수정이력에 남는다. */
    @Transactional
    public AdminDocumentDetail reread(LoginUser me, Long docId, long version) {
        Document doc = loadEditable(docId, version);
        if (doc.getReadStatus() == ReadStatus.WAITING || doc.getReadStatus() == ReadStatus.READING) {
            throw ApiException.conflict("READ_IN_PROGRESS", "이미 판독 중입니다.");
        }
        audit.entry(AuditAction.DOC_REREAD, AuditTarget.DOCUMENT, doc.getId()).label(doc.getDocNo())
                .document(doc.getId()).field("readStatus", doc.getReadStatus(), ReadStatus.WAITING)
                .by(me.id()).save();
        doc.markReadWaiting(Instant.now(clock));
        readingJobs.enqueue(doc.getId(), JobKind.READ, me.id());
        documentRepository.flush();
        return queryService.adminDetail(docId);
    }

    // ───────────── 승인 ─────────────

    /**
     * 승인. 승인을 막는 항목이 하나라도 있으면 거부한다. 승인 순간 남아 있던 경고(단가 오차 등)와
     * 그때의 기준값을 기록에 함께 남긴다(나중에 기준이 바뀌어도 그때 판단을 볼 수 있게).
     */
    @Transactional
    public AdminDocumentDetail approve(LoginUser me, Long docId, long version) {
        Document doc = loadEditable(docId, version);
        DocumentChecks.Evaluation eval = checks.evaluate(doc);
        DocumentChecker.Result result = eval.result();
        if (!result.canApprove()) {
            throw ApiException.conflict("APPROVAL_BLOCKED",
                    "승인할 수 없습니다. 확인 항목이 남은 줄: " + result.blockingLineCount() + "줄"
                            + (result.documentCodes().stream().anyMatch(CheckCode::blocking)
                            ? ", 문서 확인 항목: " + result.documentCodes().stream().filter(CheckCode::blocking)
                            .map(CheckCode::label).toList() : ""));
        }
        List<Map<String, Object>> warnings = new ArrayList<>();
        result.documentCodes().forEach(c -> warnings.add(Map.of("항목", c.name())));
        for (DocumentItem item : doc.getItems()) {
            for (CheckCode c : result.codesOf(item.getId())) {
                Map<String, Object> w = new LinkedHashMap<>();
                w.put("항목", c.name());
                w.put("품목", item.itemNo());
                if (c == CheckCode.PRICE_DEVIATION) {
                    w.put("단가", item.getUnitPrice());
                    w.put("직전단가", eval.references().get(item.getPartId()).price());
                }
                warnings.add(w);
            }
        }
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("경고", warnings);
        detail.put("단가오차기준_퍼센트", eval.context().priceTolerancePercent());
        detail.put("일자확인기준_일", eval.context().dateCheckDays());
        detail.put("줄수", doc.getItems().size());
        audit.entry(AuditAction.DOC_APPROVE, AuditTarget.DOCUMENT, doc.getId()).label(doc.getDocNo())
                .document(doc.getId()).field("status", DocumentStatus.REVIEW_PENDING, DocumentStatus.CONFIRMED)
                .detail(detail).by(me.id()).save();
        doc.approve(me.id(), Instant.now(clock));
        documentRepository.flush();
        return queryService.adminDetail(docId);
    }

    /** 승인 취소: 검토 대기로 되돌린다. 사유는 반드시 받는다. 재고는 확정 문서로 계산하므로 바로 되돌아간다. */
    @Transactional
    public AdminDocumentDetail unapprove(LoginUser me, Long docId, long version, String reason) {
        Document doc = documentRepository.findDetail(docId).orElseThrow(() -> ApiException.notFound("문서"));
        checkVersion(doc, version);
        if (doc.getStatus() != DocumentStatus.CONFIRMED) {
            throw ApiException.conflict("NOT_CONFIRMED", "확정된 문서만 승인 취소할 수 있습니다.");
        }
        String r = Texts.trimToNull(reason);
        if (r == null) {
            throw ApiException.badRequest("REASON_REQUIRED", "승인 취소 사유를 입력하세요.");
        }
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("승인일시", doc.getApprovedAt() == null ? null : doc.getApprovedAt().toString());
        detail.put("승인자ID", doc.getApprovedBy());
        audit.entry(AuditAction.DOC_UNAPPROVE, AuditTarget.DOCUMENT, doc.getId()).label(doc.getDocNo())
                .document(doc.getId()).field("status", DocumentStatus.CONFIRMED, DocumentStatus.REVIEW_PENDING)
                .reason(r).detail(detail).by(me.id()).save();
        doc.unapprove(r, Instant.now(clock));
        documentRepository.flush();
        return queryService.adminDetail(docId);
    }

    /**
     * 반려(A-05, R-38): 정비원에게 돌려보낸다. 승인 조건이 안 맞아도 할 수 있고 사유는 반드시 받는다.
     * 정비원은 이 문서를 다시 찍거나 등록을 취소한다(M-08).
     */
    @Transactional
    public AdminDocumentDetail reject(LoginUser me, Long docId, long version, String reason) {
        Document doc = documentRepository.findDetail(docId).orElseThrow(() -> ApiException.notFound("문서"));
        checkVersion(doc, version);
        if (doc.getStatus() != DocumentStatus.REVIEW_PENDING) {
            throw ApiException.conflict("NOT_REVIEW_PENDING", "검토 대기 문서만 반려할 수 있습니다.");
        }
        String r = Texts.trimToNull(reason);
        if (r == null) {
            throw ApiException.badRequest("REASON_REQUIRED", "반려 사유를 입력하세요. 정비원에게 그대로 보입니다.");
        }
        audit.entry(AuditAction.DOC_REJECT, AuditTarget.DOCUMENT, doc.getId()).label(doc.getDocNo())
                .document(doc.getId()).field("status", DocumentStatus.REVIEW_PENDING, DocumentStatus.REJECTED)
                .reason(r).by(me.id()).save();
        doc.reject(me.id(), r, Instant.now(clock));
        documentRepository.flush();
        return queryService.adminDetail(docId);
    }

    // ───────────── 도우미 ─────────────

    private static void requireNotNegative(BigDecimal quantity, BigDecimal unitPrice) {
        if (quantity != null && quantity.signum() < 0 || unitPrice != null && unitPrice.signum() < 0) {
            throw ApiException.badRequest("NEGATIVE_VALUE", "수량·단가는 0보다 작을 수 없습니다.");
        }
    }

    private int nextLineNo(Document doc) {
        int used = doc.getItems().stream().mapToInt(DocumentItem::getLineNo).max().orElse(0);
        return Math.max(used, auditLogRepository.maxRemovedLineNo(doc.getId())) + 1;
    }

    private static Map<String, Object> itemDetail(DocumentItem item) {
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("줄번호", item.getLineNo());
        detail.put("원문품번", item.getRawPartNo());
        detail.put("수량", item.getQuantity());
        detail.put("단가", item.getUnitPrice());
        detail.put("단위", item.getUnitKind() == null ? null : item.getUnitKind().name());
        detail.put("SET당개수", item.getUnitsPerSet());
        detail.put("용기당용량", item.getContainerCapacity());
        detail.put("표준코드ID", item.getPartId());
        detail.put("매핑방법", item.getMappingMethod() == null ? null : item.getMappingMethod().name());
        return detail;
    }

    /**
     * 코드 바꾸기 기록. work(부품종류 지정·표준코드 지정·AI 추천 승인)는 어떤 작업으로 바뀌었는지라서
     * 사람이 입력한 사유 칸(reason)이 아니라 상세(detail)의 "작업"에 남긴다.
     */
    private void changeMapping(LoginUser me, Document doc, DocumentItem item, ResolveResult r, String work) {
        var snapshot = snapshotLoader.load();
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("작업", work);
        detail.put("매핑방법_전", item.getMappingMethod() == null ? null : item.getMappingMethod().name());
        detail.put("매핑방법_후", r.method().name());
        detail.put("부품종류_전", snapshot.kind(item.getPartKindId()).map(k -> k.name()).orElse(null));
        detail.put("부품종류_후", snapshot.kind(r.kindId()).map(k -> k.name()).orElse(null));
        String beforeCode = snapshot.part(item.getPartId()).map(p -> p.code()).orElse(null);
        String afterCode = snapshot.part(r.partId()).map(p -> p.code()).orElse(null);
        BigDecimal quantityBefore = item.getQuantity();
        BigDecimal priceBefore = item.getUnitPrice();
        item.applyResolution(r, snapshot.part(r.partId()).orElse(null));
        // SET·용량 환산 부품으로(또는 그 부품에서) 바뀌면 수량·단가가 환산된다. 바뀐 숫자와 그때의 환산 값을 남긴다
        if (!Objects.equals(quantityBefore, item.getQuantity()) || !Objects.equals(priceBefore, item.getUnitPrice())) {
            detail.put("SET당개수_후", item.getUnitsPerSet());
            detail.put("용기당용량_후", item.getContainerCapacity());
            detail.put("수량_전", quantityBefore);
            detail.put("수량_후", item.getQuantity());
            detail.put("단가_전", priceBefore);
            detail.put("단가_후", item.getUnitPrice());
        }
        audit.entry(AuditAction.ITEM_UPDATE, AuditTarget.ITEM, item.getId()).label(item.itemNo())
                .document(doc.getId()).field("part", beforeCode, afterCode).detail(detail).by(me.id()).save();
    }

    private AdminDocumentDetail touchAndView(Document doc) {
        doc.touch(Instant.now(clock));
        documentRepository.flush();
        return queryService.adminDetail(doc.getId());
    }

    private Document loadEditable(Long docId, long version) {
        Document doc = documentRepository.findDetail(docId).orElseThrow(() -> ApiException.notFound("문서"));
        checkVersion(doc, version);
        if (!doc.isEditableByAdmin()) {
            throw ApiException.conflict("NOT_EDITABLE",
                    "검토 대기 문서만 고칠 수 있습니다. 확정 문서는 승인 취소한 뒤 고치세요.");
        }
        return doc;
    }

    private static void checkVersion(Document doc, long version) {
        if (doc.getVersion() != version) {
            throw ApiException.staleVersion();
        }
    }

    private static DocumentItem item(Document doc, Long itemId) {
        return doc.getItems().stream().filter(i -> i.getId().equals(itemId)).findFirst()
                .orElseThrow(() -> ApiException.notFound("품목"));
    }
}
