package com.jeju.inventory.document;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * 부가세 10% 계산(PRD 7장 마). 거래명세서 단가는 부가세 별도, 영수증 금액은 부가세 포함이다.
 * DB에는 서류에 적힌 값을 그대로 두고, 보여 줄 때 여기서 나눈다. 원 미만은 버린다(프론트 lib/money.ts와 같은 규칙).
 * 결산처럼 여러 문서를 더할 때는 같은 규칙을 SQL로 적은 SettlementService.AMOUNTS를 쓴다.
 */
public final class Vat {

    private static final BigDecimal RATE = new BigDecimal("0.1");
    /** 부가세 포함 금액은 공급가 10 + 부가세 1 = 11로 나뉜다. */
    private static final BigDecimal INCLUDED_PARTS = BigDecimal.valueOf(11);

    private Vat() {
    }

    /** 부가세를 뺀 금액. included는 적힌 금액에 부가세가 이미 들어 있는지. */
    public static BigDecimal supplyOf(BigDecimal written, boolean included) {
        return written == null || !included ? written
                : written.subtract(written.divide(INCLUDED_PARTS, 0, RoundingMode.FLOOR));
    }

    /** 부가세를 뺀 금액에 부가세를 더한다. */
    public static BigDecimal add(BigDecimal supply) {
        return supply == null ? null : supply.add(supply.multiply(RATE).setScale(0, RoundingMode.FLOOR));
    }
}
