package com.jeju.inventory.document;

import com.jeju.inventory.master.PartScope;
import com.jeju.inventory.master.Powertrain;
import com.jeju.inventory.resolve.MappingMethod;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * 문서 화면에 내려주는 값. 백엔드는 "무엇이 어떤 상태인지"를 값(code)으로 넘기고,
 * 화면 문구는 프론트가 정한다(label은 기본 표시용으로 함께 준다).
 */
public final class DocumentViews {

    private DocumentViews() {
    }

    public record IdName(Long id, String name) {
    }

    public record CheckView(CheckCode code, String label, boolean blocking) {
        static CheckView of(CheckCode c) {
            return new CheckView(c, c.label(), c.blocking());
        }
    }

    public record VehicleView(Long id, String plateNo, String typeCode, String typeName, Powertrain powertrain,
                              int modelYear) {
    }

    public record PartRef(Long id, String code, String name) {
    }

    /**
     * 정비원 화면: 판독 결과를 사진과 비교해 확인하고, 내 등록 내역에서 연결된 부품을 본다(M-04·M-06).
     * quantity·unitPrice는 낱개로 환산한 값이라 서류의 "2SET"과 다르게 보인다. 정비원이 잘못 읽은 줄 알고 취소하지 않게
     * 적힌 단위와 SET당 개수를 함께 준다(뜻은 {@link AdminItemView}와 같음).
     *
     * @param amount 줄 금액(서류에 적힌 금액). 수량이나 단가가 없으면 null
     */
    public record MechanicItemView(Long id, int lineNo, String rawName, String rawPartNo, BigDecimal quantity,
                                   BigDecimal unitPrice, MappingMethod mappingMethod, boolean needsCheck,
                                   boolean notPart, String kindName, String partCode, String partName,
                                   String rawUnit, UnitKind unit, Integer unitsPerSet, BigDecimal amount,
                                   BigDecimal unitFactor, UnitKind stockUnit) {
    }

    /**
     * 반려 정보(A-05·M-08).
     *
     * @param resolution 정비원이 처리한 방법. null이면 아직 처리하지 않음
     * @param newDocument 다시 찍은 새 문서(다시 촬영했을 때만)
     */
    public record RejectView(String reason, Instant rejectedAt, IdName rejectedBy, RejectResolution resolution,
                             Instant resolvedAt, IdName newDocument) {
    }

    /**
     * 같은 사진에서 나온 다른 서류 하나(2026-12-21). 사진 한 장에 차량이 여러 대면 차량마다 서류가 생기므로,
     * 정비원이 사진 한 장을 보고 나뉜 서류를 모두 확인할 수 있게 함께 내려준다.
     *
     * @param status   취소·관리팀 검토 대기 등 지금 상태(형제 서류는 상태와 상관없이 모두 준다)
     * @param rawPlate 그 줄에 적힌 차량번호 글자. 알아볼 수 없었으면 null(차량 미확인)
     * @param vehicle  연결된 차량. 없으면 null(차량 미확인)
     */
    public record SamePhotoDoc(Long id, String docNo, DocumentStatus status, String rawPlate, VehicleView vehicle,
                               List<MechanicItemView> items) {
    }

    /**
     * @param vendorId      연결된 거래처. 등록된 거래처를 찾지 못했으면 null(거래처 미확인)
     * @param retakeReason  사진 상태 때문에 판독이 다시 찍으라고 한 문장(V4). 판독 실패(readError)와 다르다. 없으면 null
     * @param samePhotoDocs 같은 사진에서 나온 다른 서류(차량마다 나뉜 서류). 없으면 빈 목록
     */
    public record MechanicDocumentView(Long id, String docNo, Direction direction, DocumentStatus status,
                                       ReadStatus readStatus, String readError, String retakeReason,
                                       String docType, String rawVendor, Long vendorId,
                                       String vendorName, String rawPlate, String plateNo, LocalDate docDate,
                                       LocalDate shiftDate, Instant registeredAt, Instant mechanicDeadlineAt,
                                       boolean autoForwarded, boolean directionMismatch, Long photoId,
                                       List<MechanicItemView> items, RejectView reject, IdName reshootOf,
                                       long version, VehicleView vehicle, List<SamePhotoDoc> samePhotoDocs) {
    }

    /**
     * @param totalAmount        부가세를 뺀 금액 합계(부품 아님 줄 제외)
     * @param totalAmountWithVat 부가세 포함 금액 합계. 영수증은 적힌 금액 그대로
     */
    public record DocumentSummary(Long id, String docNo, Direction direction, DocumentStatus status,
                                  ReadStatus readStatus, String docType, String vendorName, String rawVendor,
                                  String plateNo, String rawPlate, String vehicleTypeName, LocalDate docDate,
                                  LocalDate shiftDate,
                                  Instant registeredAt, IdName registeredBy, Instant mechanicDeadlineAt,
                                  boolean autoForwarded, int itemCount, int blockingLineCount, boolean canApprove,
                                  BigDecimal totalAmount, BigDecimal totalAmountWithVat,
                                  Instant approvedAt, String rejectReason,
                                  RejectResolution rejectResolution) {
    }

    /** @param totalCount 이 페이지가 아니라 조건에 맞는 전체 건수 */
    public record DocumentPage(long totalCount, int page, int size, List<DocumentSummary> entries) {
    }

    public record Candidate(Long partId, String code, String name, PartScope scope, Boolean fitsVehicle) {
    }

    /**
     * 관리팀 품목 한 줄.
     *
     * @param referencePrice   단가 오차를 판단한 직전단가(입고만). 이 서류가 부가세 포함(영수증·부가세 포함 거래처)이면
     *                         공급가에 부가세를 더한 값이라 이 줄의 단가와 같은 기준으로 나란히 볼 수 있다
     * @param referenceSource  직전단가 출처: 최근 확정 입고(CONFIRMED_IN) 또는 초기 직전단가(INITIAL)
     * @param priceDiffPercent 직전단가와의 차이(%)
     * @param rawUnit          서류에 적힌 단위 글자 그대로(SET, 세트, 개 등)
     * @param unit             SET·EA(낱개)·CONTAINER(통·드럼)·L·KG. 모르면 null
     * @param unitsPerSet      코드를 정한 그때 부품의 SET당 개수(SET로 관리하지 않으면 null). 수량·단가는 이 값으로 환산한
     *                         낱개 기준이다(unit이 SET면 서류의 "2SET"이 수량 20으로 보임)
     * @param unitChoices      이 줄에서 고를 수 있는 단위. 비어 있으면 단위를 고르지 않는 부품
     * @param unitFactor       적힌 수량에 곱해 둔 수(SET당 개수 또는 용기당 용량, 안 바꿨으면 1). 수량 ÷ 이 값이 서류에 적힌
     *                         수량이다(수량 200, unitFactor 200, rawUnit 드럼 → 서류에는 1드럼)
     * @param stockUnit        용량 환산 부품의 재고 단위(L·KG). 수량은 이 단위다. 용량 환산 부품이 아니면 null
     * @param readName         사진에서 읽은 품명 글자 그대로. 서버가 rawName을 등록된 이름이나 수량을 뗀 이름으로 고쳤거나,
     *                         다른 크기로 다시 읽은 글자를 쓴 줄에만 있다
     */
    public record AdminItemView(Long id, String itemNo, int lineNo, String rawName, String rawPartNo,
                                IdName kind, PartRef part, MappingMethod mappingMethod, String mappingLabel,
                                List<IdName> recommendations, BigDecimal quantity, BigDecimal unitPrice,
                                BigDecimal amount, boolean notPart, BigDecimal referencePrice,
                                ReferencePriceQuery.Source referenceSource, BigDecimal priceDiffPercent,
                                List<CheckView> checks, List<Candidate> candidates, String rawUnit,
                                UnitKind unit, Integer unitsPerSet, List<UnitKind> unitChoices, BigDecimal unitFactor,
                                UnitKind stockUnit, String readName) {
    }

    /** 판단 근거: 그때 적용한 기준값과 계산에 쓴 날짜. */
    public record Basis(int priceTolerancePercent, int dateCheckDays, LocalDate registeredDate,
                        Long docDateDiffDays) {
    }

    /**
     * @param rawDocDate  서류에 적힌 일자 글자 그대로(V5). docDate가 비어 있을 때 무엇을 읽었는지 보여 줄 수 있다
     * @param totalAmount 부가세를 뺀 금액 합계(목록과 같은 값). 줄의 단가·금액은 서류에 적힌 그대로다
     * @param vatIncluded 줄의 단가·금액에 부가세가 이미 들어 있는지(영수증)
     */
    public record AdminDocumentDetail(Long id, String docNo, Direction direction, DocumentStatus status,
                                      ReadStatus readStatus, String readError, String docType, IdName vendor,
                                      String rawVendor, VehicleView vehicle, String rawPlate,
                                      String rawDocDate, LocalDate docDate,
                                      LocalDate shiftDate, Instant registeredAt, IdName registeredBy,
                                      Instant mechanicDeadlineAt, Instant mechanicConfirmedAt,
                                      boolean autoForwarded, IdName approvedBy, Instant approvedAt,
                                      String cancelReason, Long photoId, long version, boolean canApprove,
                                      int blockingLineCount, List<CheckView> checks, Basis basis,
                                      List<AdminItemView> items, BigDecimal totalAmount, boolean vatIncluded,
                                      RejectView reject, IdName reshootOf) {
    }

    public record AuditLogView(Long id, Instant at, String action, String actionLabel, String targetType,
                               Long targetId, String targetLabel, String field, String before, String after,
                               String reason, Map<String, Object> detail, IdName user) {
    }
}
