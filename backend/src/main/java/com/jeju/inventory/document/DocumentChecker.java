package com.jeju.inventory.document;

import com.jeju.inventory.reading.WrittenDate;
import com.jeju.inventory.resolve.MappingMethod;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 승인 조건과 확인 항목 계산(PRD 7장 마 2·3). DB를 쓰지 않는 순수 규칙이라 단위 시험할 수 있다.
 * 화면은 이 결과로 줄별 확인 표시와 승인 버튼 활성 여부를 정한다. 서버도 승인할 때 같은 계산으로 다시 막는다.
 */
public final class DocumentChecker {

    private DocumentChecker() {
    }

    /**
     * @param priceTolerancePercent 단가 오차 기준(%) - 설정값
     * @param dateCheckDays         일자 확인 기준(일) - 설정값
     * @param inDocNames            입고 서류 이름 목록 - 설정값
     * @param outDocNames           출고 서류 이름 목록 - 설정값
     * @param referencePrices       표준코드별 직전단가(가장 최근 확정 입고 단가, 없으면 초기 직전단가)
     * @param registeredDate        등록일(Asia/Seoul)
     */
    public record Context(int priceTolerancePercent, int dateCheckDays, List<String> inDocNames,
                          List<String> outDocNames, Map<Long, BigDecimal> referencePrices,
                          LocalDate registeredDate) {
    }

    public record Result(List<CheckCode> documentCodes, Map<Long, List<CheckCode>> itemCodes,
                         int blockingLineCount, boolean canApprove) {

        public List<CheckCode> codesOf(Long itemId) {
            return itemCodes.getOrDefault(itemId, List.of());
        }
    }

    /** 판독한 문서종류로 구분을 짐작한다. 어느 이름에도 없으면 null(판단 보류). */
    public static Direction detectDirection(String docType, List<String> inDocNames, List<String> outDocNames) {
        if (docType == null || docType.isBlank()) {
            return null;
        }
        if (inDocNames.stream().anyMatch(docType::contains)) {
            return Direction.IN;
        }
        if (outDocNames.stream().anyMatch(docType::contains)) {
            return Direction.OUT;
        }
        return null;
    }

    public static Result check(Document doc, Context ctx) {
        List<CheckCode> docCodes = new ArrayList<>();
        switch (doc.getReadStatus()) {
            case WAITING, READING -> docCodes.add(CheckCode.NOT_READ);
            case FAILED -> docCodes.add(CheckCode.READ_FAILED);
            case DONE -> {
                if (doc.getItems().isEmpty()) {
                    docCodes.add(CheckCode.NO_ITEMS);
                }
            }
        }
        Direction detected = detectDirection(doc.getDocType(), ctx.inDocNames(), ctx.outDocNames());
        if (detected != null && detected != doc.getDirection()) {
            docCodes.add(CheckCode.DIRECTION_MISMATCH);
        }
        if (doc.getDocDate() != null && ctx.registeredDate() != null
                && Math.abs(ChronoUnit.DAYS.between(doc.getDocDate(), ctx.registeredDate())) > ctx.dateCheckDays()) {
            docCodes.add(CheckCode.DATE_CHECK);
        }
        if (isYearFilled(doc.getRawDocDate(), doc.getDocDate(), ctx)) {
            docCodes.add(CheckCode.YEAR_FILLED);
        }
        if (doc.getDirection() == Direction.IN && doc.getVendor() == null) {
            docCodes.add(CheckCode.VENDOR_UNREGISTERED);
        }
        if (doc.getDirection() == Direction.OUT
                && HeaderMatcher.matchedOnlyByLastDigits(doc.getRawPlate(), doc.getVehicle())) {
            docCodes.add(CheckCode.PLATE_LAST_DIGITS);
        }
        if (doc.isAutoForwarded()) {
            docCodes.add(CheckCode.MECHANIC_UNCONFIRMED);
        }

        Map<Long, List<CheckCode>> itemCodes = new LinkedHashMap<>();
        int blockingLines = 0;
        for (DocumentItem item : doc.getItems()) {
            List<CheckCode> codes = checkItem(doc.getDirection(), item, ctx);
            itemCodes.put(item.getId(), codes);
            if (codes.stream().anyMatch(CheckCode::blocking)) {
                blockingLines++;
            }
        }
        boolean docBlocked = docCodes.stream().anyMatch(CheckCode::blocking);
        return new Result(docCodes, itemCodes, blockingLines, !docBlocked && blockingLines == 0);
    }

    /** 연도 없이 적힌 일자에 서버가 붙인 날짜가 그대로 있는지. 관리팀이 다른 날짜로 고치면 경고가 사라진다. */
    static boolean isYearFilled(String rawDocDate, LocalDate docDate, Context ctx) {
        WrittenDate written = WrittenDate.parse(rawDocDate);
        return docDate != null && written != null && written.year() == null
                && docDate.equals(written.resolve(ctx.registeredDate()));
    }

    static List<CheckCode> checkItem(Direction direction, DocumentItem item, Context ctx) {
        List<CheckCode> codes = new ArrayList<>();
        // 부품 아님 줄은 확인 항목에서 뺀다
        if (item.isNotPart()) {
            return codes;
        }
        MappingMethod method = item.getMappingMethod();
        if (MappingMethod.UNREGISTERED_NAME.contains(method)) {
            codes.add(CheckCode.UNREGISTERED_NAME);
        } else if (method == MappingMethod.CANDIDATE_REQUIRED) {
            codes.add(CheckCode.CANDIDATE_REQUIRED);
        } else if (method == MappingMethod.VEHICLE_UNKNOWN) {
            codes.add(CheckCode.VEHICLE_UNKNOWN);
        } else if (method == MappingMethod.NO_TYPE_CODE) {
            codes.add(CheckCode.NO_TYPE_CODE);
        } else if (method == MappingMethod.READ_FAILED) {
            codes.add(CheckCode.READ_FAILED);
        } else if (item.getPartId() == null) {
            codes.add(CheckCode.CODE_MISSING);
        }
        if (method == MappingMethod.READ_FAILED) {
            return codes;
        }
        if (item.getQuantity() == null || item.getQuantity().signum() <= 0) {
            codes.add(CheckCode.QUANTITY_MISSING);
        } else if (item.isQuantityGuessed()) {
            codes.add(CheckCode.QUANTITY_CHECK);
        }
        // 관리팀이 부품을 직접 골랐으면 이미 확인한 줄이다
        if (item.getReadName() != null && method != MappingMethod.MANAGER_SELECTED) {
            codes.add(CheckCode.NAME_CHECK);
        }
        // SET인지 낱개인지(DB v4.2), 통인지 L인지(DB v4.3)에 따라 재고가 달라지므로 모르면 승인을 막는다
        if (item.unitCheckRequired()) {
            codes.add(CheckCode.UNIT_CHECK_REQUIRED);
        }
        if (direction == Direction.IN) {
            if (item.getUnitPrice() == null) {
                codes.add(CheckCode.PRICE_MISSING);
            } else if (item.getPartId() != null && isPriceDeviated(item.getUnitPrice(),
                    ctx.referencePrices().get(item.getPartId()), ctx.priceTolerancePercent())) {
                codes.add(CheckCode.PRICE_DEVIATION);
                // 단위가 없어 부품의 단위로 본 줄인데 단가까지 크게 다르면 단위를 잘못 본 것일 수 있다.
                // 실제 대장의 요소수 600L가 "1, 528,000원"으로 적혀 그대로 두면 1L만 들어간다(2026-12-27)
                if (item.unitAssumed()) {
                    codes.add(CheckCode.UNIT_CHECK_REQUIRED);
                }
            }
        }
        return codes;
    }

    /** 직전단가 대비 기준(%)을 넘게 다르면 단가 오차. 직전단가가 없으면 판단하지 않는다. */
    static boolean isPriceDeviated(BigDecimal price, BigDecimal reference, int tolerancePercent) {
        if (reference == null || reference.signum() == 0) {
            return false;
        }
        BigDecimal diffPercent = price.subtract(reference).abs()
                .multiply(BigDecimal.valueOf(100))
                .divide(reference, 2, RoundingMode.HALF_UP);
        return diffPercent.compareTo(BigDecimal.valueOf(tolerancePercent)) > 0;
    }
}
