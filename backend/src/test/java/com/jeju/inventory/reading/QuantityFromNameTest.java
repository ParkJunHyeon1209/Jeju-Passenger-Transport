package com.jeju.inventory.reading;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;

/** 품명에 붙은 수량·"교환" 나누기(2026-12-28). 글자는 staging에서 시험한 화이트보드·메모에 적힌 것이다 */
class QuantityFromNameTest {

    @Test
    void 교환과_수량을_품명에서_나눈다() {
        assertThat(split("톱니벨트B79 1개 교환", null)).isEqualTo("톱니벨트B79 | 1 | 개");
        assertThat(split("정차벨 스위치 2개 \"", null)).isEqualTo("정차벨 스위치 | 2 | 개");
        assertThat(split("데루등 1개", null)).isEqualTo("데루등 | 1 | 개");
        assertThat(split("챔바 1EA", null)).isEqualTo("챔바 | 1 | EA");
        assertThat(split("디스크 x1", null)).isEqualTo("디스크 | 1 | null");
        assertThat(split("밋션오일 x 8L", null)).isEqualTo("밋션오일 | 8 | L");
        assertThat(split("톱니 벨트 B79 1개 교환", "0")).isEqualTo("톱니 벨트 B79 | 1 | 개"); // AI가 빈칸 대신 0을 씀
        assertThat(split("엔오 15W-40 x 24ㄴ", null)).isEqualTo("엔오 15W-40 | 24 | ㄴ");
        assertThat(split("에어샵고무2개 교환", "2")).isEqualTo("에어샵고무 | 2 | 개");
    }

    @Test
    void 수량이_안_적혔으면_1로_채우지_않고_비워_둔다() {
        assertThat(split("미니빽 ASSY 교환", null)).isEqualTo("미니빽 ASSY | null | null");
        assertThat(split("구리스", null)).isEqualTo("구리스 | null | null");
        assertThat(split("미니빽 ASSY 교환", "0")).isEqualTo("미니빽 ASSY | 0 | null"); // 0도 수량 누락으로 막힌다
        assertThat(split("톱니 벨트 B791개", "0")).isEqualTo("톱니 벨트 B791개 | 0 | null"); // 붙어 읽히면 나눌 수 없다
    }

    @Test
    void 수량_1을_그은_획이_품명_끝에_붙었으면_뗀다() {
        assertThat(split("LED헤드램프(조수석)/", "1")).isEqualTo("LED헤드램프(조수석) | 1 | null");
        assertThat(split("LED헤드램프(조수석)/", null)).isEqualTo("LED헤드램프(조수석)/ | null | null");
        assertThat(split("LED헤드램프(조수석)/", "2")).isEqualTo("LED헤드램프(조수석)/ | 2 | null");
        assertThat(split("A/FILTER", "1")).isEqualTo("A/FILTER | 1 | null");
    }

    @Test
    void 규격_숫자와_AI가_적은_다른_수량은_그대로_둔다() {
        assertThat(split("에어샵 고무 661", null)).isEqualTo("에어샵 고무 661 | null | null");
        assertThat(split("에어샵 고무 661", "2")).isEqualTo("에어샵 고무 661 | 2 | null");
        assertThat(split("톱니벨트 B79", null)).isEqualTo("톱니벨트 B79 | null | null");
        assertThat(split("엔오 15W-40", "1")).isEqualTo("엔오 15W-40 | 1 | null");
        assertThat(split("에어컨벨트 8PK1963", null)).isEqualTo("에어컨벨트 8PK1963 | null | null");
        assertThat(split("데루등 1개", "3")).isEqualTo("데루등 1개 | 3 | null");
        assertThat(split("교환", null)).isEqualTo("교환 | null | null");
    }

    @Test
    void OCR에_없는_품명에서는_숫자를_꺼내지_않는다() {
        ReadResult r = result("데루등 1개", null);
        assertThat(QuantityFromName.apply(r, List.of(new OcrResult.Line("데루등", 0.9, List.of(0, 0, 1, 1))))
                .result().lines()).isEqualTo(r.lines());
    }

    private static String split(String name, String quantity) {
        ReadResult.Line l = QuantityFromName.apply(result(name, quantity),
                List.of(new OcrResult.Line("3174: " + name, 0.9, List.of(0, 0, 1, 1)))).result().lines().get(0);
        return l.rawName() + " | " + l.quantity() + " | " + l.rawUnit();
    }

    private static ReadResult result(String name, String quantity) {
        return new ReadResult("정비일지", null, null, null, ReadResult.Outcome.SUCCESS, null,
                List.of(new ReadResult.Line(name, null, quantity == null ? null : new BigDecimal(quantity), null, null,
                        null, false, null)), "{}", null);
    }
}
