package com.jeju.inventory.document;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.resolve.CodeResolver;
import com.jeju.inventory.resolve.MappingMethod;
import com.jeju.inventory.resolve.MasterSnapshot;
import com.jeju.inventory.resolve.MasterSnapshotLoader;
import com.jeju.inventory.resolve.PartInfo;
import com.jeju.inventory.resolve.ResolveResult;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.function.Predicate;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * 머리 정보(차량·거래처·구분)가 바뀌었을 때 줄의 코드를 다시 정한다(PRD 7장 라 4).
 * 코드나 매핑방법이 실제로 바뀐 줄만 "코드 다시 정함"으로 기록한다.
 */
@Component
@RequiredArgsConstructor
class ItemReresolver {

    private final MasterSnapshotLoader snapshotLoader;
    private final AuditService audit;

    /** 차량번호 변경: 부품종류는 두고 코드만 다시 정한다. 품번 일치·관리팀 선택 줄은 그대로 둔다. */
    int afterVehicleChange(Document doc, Long userId, String reason) {
        MasterSnapshot snapshot = snapshotLoader.load();
        CodeResolver resolver = new CodeResolver(snapshot);
        int changed = 0;
        for (DocumentItem item : doc.getItems()) {
            if (item.isNotPart() || item.getPartKindId() == null
                    || !MappingMethod.RERESOLVE_ON_VEHICLE_CHANGE.contains(item.getMappingMethod())) {
                continue;
            }
            ResolveResult r = Resolutions.forKind(resolver, doc, item.getPartKindId());
            // AI 추천으로 부품종류를 정한 줄은 코드가 정해지면 매핑방법을 AI 추천 승인으로 둔다(부품종류를 정한 근거 유지)
            if (item.getMappingMethod() == MappingMethod.AI_APPROVED && r.partId() != null) {
                r = new ResolveResult(MappingMethod.AI_APPROVED, r.kindId(), r.partId());
            }
            if (apply(doc, item, r, snapshot, userId, reason)) {
                changed++;
            }
        }
        return changed;
    }

    /**
     * 처음부터 다시 정한다(구분 변경, 입고 거래처 변경). filter에 맞는 줄만 본다.
     * 미등록 품명 줄은 다시 해도 미등록이면 AI 추천을 지우지 않도록 그대로 둔다.
     */
    int fresh(Document doc, Predicate<DocumentItem> filter, Long userId, String reason) {
        MasterSnapshot snapshot = snapshotLoader.load();
        CodeResolver resolver = new CodeResolver(snapshot);
        int changed = 0;
        for (DocumentItem item : doc.getItems()) {
            if (item.isNotPart() || item.getMappingMethod() == MappingMethod.READ_FAILED || !filter.test(item)) {
                continue;
            }
            ResolveResult r = Resolutions.fresh(resolver, doc, item);
            if (r.method() == MappingMethod.UNREGISTERED
                    && MappingMethod.UNREGISTERED_NAME.contains(item.getMappingMethod())) {
                continue;
            }
            if (apply(doc, item, r, snapshot, userId, reason)) {
                changed++;
            }
        }
        return changed;
    }

    private boolean apply(Document doc, DocumentItem item, ResolveResult r, MasterSnapshot snapshot, Long userId,
                          String reason) {
        boolean codeChanged = !Objects.equals(item.getPartId(), r.partId());
        boolean methodChanged = item.getMappingMethod() != r.method();
        PartInfo part = snapshot.part(r.partId()).orElse(null);
        // 코드는 같아도 관리팀이 부품의 출고 방식을 바꿨으면 이 줄에 반영한다
        boolean outMethodChanged = part != null && item.getOutMethod() != part.outMethod();
        // 입고·출고를 바꾸거나 용기당 용량을 고치면 코드는 그대로여도 통·드럼 수가 달라진다
        BigDecimal capacity = item.capacityFor(part);
        boolean capacityChanged = capacity == null ? item.getContainerCapacity() != null
                : item.getContainerCapacity() == null || capacity.compareTo(item.getContainerCapacity()) != 0;
        if (!codeChanged && !methodChanged && !outMethodChanged && !capacityChanged
                && Objects.equals(item.getPartKindId(), r.kindId())) {
            return false;
        }
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("매핑방법_전", item.getMappingMethod() == null ? null : item.getMappingMethod().name());
        detail.put("매핑방법_후", r.method().name());
        detail.put("차량", doc.getVehicle() == null ? doc.getRawPlate() : doc.getVehicle().getPlateNo());
        // 무엇 때문에 다시 정했는지(차량번호 변경 등)는 사람이 입력한 사유가 아니므로 상세에 남긴다
        detail.put("작업", reason);
        if (outMethodChanged) {
            detail.put("출고방식_전", item.getOutMethod() == null ? null : item.getOutMethod().name());
            detail.put("출고방식_후", part.outMethod().name());
        }
        BigDecimal quantityBefore = item.getQuantity();
        BigDecimal capacityBefore = item.getContainerCapacity();
        String partBefore = codeOf(snapshot, item.getPartId());
        item.applyResolution(r, part);
        if (capacityChanged) {
            detail.put("용기당용량_전", capacityBefore);
            detail.put("용기당용량_후", item.getContainerCapacity());
            detail.put("수량_전", quantityBefore);
            detail.put("수량_후", item.getQuantity());
        }
        audit.entry(AuditAction.ITEM_RERESOLVE, AuditTarget.ITEM, item.getId())
                .label(item.itemNo()).document(doc.getId())
                .field("part", partBefore, codeOf(snapshot, r.partId()))
                .detail(detail).by(userId).save();
        return true;
    }

    private static String codeOf(MasterSnapshot snapshot, Long partId) {
        return snapshot.part(partId).map(p -> p.code()).orElse(null);
    }
}
