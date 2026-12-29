package com.jeju.inventory.reading;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 단가 칸 없이 금액(수량×단가)만 적힌 서류(영수증 등)에서 단가를 금액÷수량으로 채운다(2026-12-18).
 * 금액이 단가 칸에 들어가면 입고 금액(수량×단가)이 수량만큼 또 곱해진다(캐빈필터 2개 19,800 → 39,600).
 * AI는 적힌 금액을 금액 칸에 옮기기만 하고(OCR 검사를 거침) 나누기는 여기서 한다: VLM이 숫자를 만들어 내지 않게.
 * <ul>
 *   <li>단가가 적혀 있으면 건드리지 않는다(거래명세서처럼 단가 칸이 있는 서류)</li>
 *   <li>원 단위로 나누어떨어지지 않으면 반올림한다(2026-12-18 결정: 관리팀 손을 덜기 위해.
 *       그래서 수량×단가 합계가 영수증과 몇 원 다를 수 있다)</li>
 *   <li>수량이 없거나 0이면 단가를 비워 둔다(단가 누락으로 관리팀이 넣음)</li>
 * </ul>
 * 계산한 줄은 changes로 돌려주어 판독 로그(ai_raw)에 남긴다.
 */
public final class UnitPriceFromAmount {

    public record Filled(ReadResult result, List<Map<String, String>> changes) {
    }

    private UnitPriceFromAmount() {
    }

    public static Filled apply(ReadResult r) {
        List<Map<String, String>> changes = new ArrayList<>();
        List<ReadResult.Line> lines = new ArrayList<>();
        int no = 1;
        for (ReadResult.Line line : r.lines()) {
            String at = no++ + "줄 ";
            BigDecimal unitPrice = line.unitPrice();
            BigDecimal qty = line.quantity();
            if (unitPrice == null && line.amount() != null && qty != null && qty.signum() > 0) {
                unitPrice = line.amount().divide(qty, 0, RoundingMode.HALF_UP);
                boolean rounded = unitPrice.multiply(qty).compareTo(line.amount()) != 0;
                Map<String, String> change = new LinkedHashMap<>();
                change.put("칸", at + "단가");
                change.put("계산", plain(line.amount()) + " ÷ " + plain(qty) + " = " + plain(unitPrice)
                        + (rounded ? " (반올림)" : ""));
                changes.add(change);
            }
            lines.add(new ReadResult.Line(line.rawName(), line.rawPartNo(), qty, unitPrice, line.amount(),
                    line.rawPlate(), line.newVehicle(), line.rawUnit(), line.quantityGuessed()));
        }
        return new Filled(new ReadResult(r.docType(), r.vendor(), r.plate(), r.rawDate(), r.outcome(), r.failReason(),
                lines, r.raw(), r.retakeReason()), changes);
    }

    private static String plain(BigDecimal n) {
        return n.stripTrailingZeros().toPlainString();
    }
}
