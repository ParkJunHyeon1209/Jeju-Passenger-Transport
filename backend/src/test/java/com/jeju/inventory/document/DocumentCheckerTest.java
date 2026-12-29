package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;

import com.jeju.inventory.setting.SettingKey;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;

/** 확인 항목 규칙(PRD 7장 마) 중 계산만 하는 부분. 문서 전체 검사는 AcceptanceTest에서 본다. */
class DocumentCheckerTest {

    static final List<String> IN_NAMES = List.of("거래명세서", "납품서");
    static final List<String> OUT_NAMES = List.of("정비일지", "작업지시서");

    @Test
    void 문서종류로_구분을_짐작하고_모르면_판단하지_않는다() {
        assertThat(DocumentChecker.detectDirection("거래명세서(공급받는자용)", IN_NAMES, OUT_NAMES)).isEqualTo(Direction.IN);
        assertThat(DocumentChecker.detectDirection("차량 정비일지", IN_NAMES, OUT_NAMES)).isEqualTo(Direction.OUT);
        assertThat(DocumentChecker.detectDirection("영수증", IN_NAMES, OUT_NAMES)).isNull();
        assertThat(DocumentChecker.detectDirection(null, IN_NAMES, OUT_NAMES)).isNull();
    }

    @Test
    void 단가_오차는_기준을_넘을_때만_경고() {
        BigDecimal ref = new BigDecimal("10000");
        assertThat(DocumentChecker.isPriceDeviated(new BigDecimal("13000"), ref, 30)).isFalse(); // 딱 30%는 통과
        assertThat(DocumentChecker.isPriceDeviated(new BigDecimal("13001"), ref, 30)).isTrue();
        assertThat(DocumentChecker.isPriceDeviated(new BigDecimal("6999"), ref, 30)).isTrue();
    }

    /** PRD v0.28 7장 마-2: 직전단가 대비 11% 초과 */
    @Test
    void 기본_기준은_11퍼센트이고_딱_11퍼센트는_경고가_아니다() {
        BigDecimal ref = new BigDecimal("48000");
        int tolerance = Integer.parseInt(SettingKey.PRICE_TOLERANCE_PERCENT.defaultValue());
        assertThat(tolerance).isEqualTo(11);
        assertThat(DocumentChecker.isPriceDeviated(new BigDecimal("53280"), ref, tolerance)).isFalse();
        assertThat(DocumentChecker.isPriceDeviated(new BigDecimal("54000"), ref, tolerance)).isTrue(); // 12.5%
        assertThat(DocumentChecker.isPriceDeviated(new BigDecimal("42720"), ref, tolerance)).isFalse();
        assertThat(DocumentChecker.isPriceDeviated(new BigDecimal("42000"), ref, tolerance)).isTrue();
    }

    @Test
    void 직전단가가_없으면_단가_오차를_판단하지_않는다() {
        assertThat(DocumentChecker.isPriceDeviated(new BigDecimal("99999"), null, 30)).isFalse();
    }

    @Test
    void 막는_항목과_경고_항목이_나뉘어_있다() {
        assertThat(CheckCode.CANDIDATE_REQUIRED.blocking()).isTrue();
        assertThat(CheckCode.PRICE_MISSING.blocking()).isTrue();
        assertThat(CheckCode.PRICE_DEVIATION.blocking()).isFalse();
        assertThat(CheckCode.DATE_CHECK.blocking()).isFalse();
        assertThat(CheckCode.YEAR_FILLED.blocking()).isFalse();
        assertThat(CheckCode.PLATE_LAST_DIGITS.blocking()).isFalse();
        assertThat(CheckCode.QUANTITY_CHECK.blocking()).isFalse();
        assertThat(CheckCode.NAME_CHECK.blocking()).isFalse();
        assertThat(CheckCode.MECHANIC_UNCONFIRMED.blocking()).isFalse();
    }
}
