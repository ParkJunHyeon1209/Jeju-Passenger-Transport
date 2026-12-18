package com.jeju.inventory.reading;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

/** 단가 칸 없이 금액만 적힌 영수증은 금액÷수량(반올림)으로 단가를 채운다(2026-12-18). */
class UnitPriceFromAmountTest {

    /** 시연용 가상 영수증(신제주부품, 2026-12-18 09:42, 합계 91,300)을 OCR이 읽은 줄 */
    private static final List<OcrClient.Line> RECEIPT_OCR = ocr("영수증", "신제주부품", "2026-12-18 09:42", "품명", "수량",
            "금액", "캐빈필터", "2", "19,800", "와이퍼 블레이드", "2", "36,000", "퓨즈 세트", "1", "8,500",
            "브레이크 오일 1L", "3", "27,000", "합계(부가세 포함)", "91,300", "카드 결제", "91,300");

    /** 지시문대로 AI가 금액만 금액 칸에 옮기고 단가는 비운 응답 */
    private static final String RECEIPT_AI = """
            {"문서종류":"영수증","거래처":"신제주부품","차량번호":"","일자":"2026-12-18","판독상태":"성공","실패사유":"",
             "품목":[{"원문품명":"캐빈필터","품번":"","수량":2,"단가":null,"금액":19800},
                     {"원문품명":"와이퍼 블레이드","품번":"","수량":2,"단가":null,"금액":"36,000"},
                     {"원문품명":"퓨즈 세트","품번":"","수량":1,"단가":null,"금액":8500},
                     {"원문품명":"브레이크 오일 1L","품번":"","수량":3,"단가":null,"금액":27000}]}
            """;

    @Test
    void 영수증_금액은_수량으로_나눠_단가가_되고_수량x단가_합계는_영수증_합계와_같다() {
        ReadResult parsed = new ReadingResultParser(new ObjectMapper()).parseRead(RECEIPT_AI);
        OcrTextGuard.Guarded guarded = OcrTextGuard.apply(parsed, RECEIPT_OCR);
        assertThat(guarded.changes()).isEmpty(); // 금액은 모두 영수증에 적힌 숫자라 OCR 검사를 통과

        UnitPriceFromAmount.Filled filled = UnitPriceFromAmount.apply(guarded.result());

        List<ReadResult.Line> lines = filled.result().lines();
        assertThat(lines).extracting(ReadResult.Line::unitPrice).usingElementComparator(BigDecimal::compareTo)
                .containsExactly(new BigDecimal("9900"), new BigDecimal("18000"), new BigDecimal("8500"),
                        new BigDecimal("9000"));
        BigDecimal total = lines.stream().map(l -> l.quantity().multiply(l.unitPrice()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(total).isEqualByComparingTo("91300");
        assertThat(filled.result().outcome()).isEqualTo(ReadResult.Outcome.SUCCESS);
        // 판독 로그에 계산 근거가 남는다
        assertThat(filled.changes().get(0)).containsEntry("칸", "1줄 단가").containsEntry("계산", "19800 ÷ 2 = 9900");
        assertThat(filled.changes()).hasSize(4);
    }

    @Test
    void 나누어떨어지지_않으면_원_단위로_반올림하고_로그에_반올림이라고_남긴다() {
        UnitPriceFromAmount.Filled filled = UnitPriceFromAmount.apply(result(
                line(3, null, 10000), line(3, null, 20000)));
        assertThat(filled.result().lines().get(0).unitPrice()).isEqualByComparingTo("3333");
        assertThat(filled.result().lines().get(1).unitPrice()).isEqualByComparingTo("6667");
        assertThat(filled.changes().get(0)).containsEntry("계산", "10000 ÷ 3 = 3333 (반올림)");
    }

    @Test
    void 단가가_적혀_있으면_금액이_있어도_그대로_둔다() {
        // 거래명세서처럼 단가 칸과 금액 칸이 둘 다 있는 서류: 맞는 단가를 또 나누지 않는다
        UnitPriceFromAmount.Filled filled = UnitPriceFromAmount.apply(result(line(2, 9900, 19800)));
        assertThat(filled.result().lines().get(0).unitPrice()).isEqualByComparingTo("9900");
        assertThat(filled.changes()).isEmpty();
    }

    @Test
    void 수량이_없거나_0이거나_금액이_없으면_단가는_비운_채로_둔다() {
        UnitPriceFromAmount.Filled filled = UnitPriceFromAmount.apply(result(
                line(null, null, 19800), line(0, null, 19800), line(2, null, null)));
        assertThat(filled.result().lines()).extracting(ReadResult.Line::unitPrice).containsOnlyNulls();
        assertThat(filled.changes()).isEmpty();
    }

    @Test
    void OCR에_없는_금액은_비워져_단가를_계산하지_않는다() {
        // AI가 금액을 지어내면(19,900) OCR 검사가 비우고 '일부'로 하므로 그 숫자로 나누지 않는다
        ReadResult ai = result(new ReadResult.Line("캐빈필터", null, BigDecimal.valueOf(2), null,
                BigDecimal.valueOf(19900)));
        OcrTextGuard.Guarded guarded = OcrTextGuard.apply(ai, RECEIPT_OCR);
        assertThat(guarded.result().lines().get(0).amount()).isNull();
        assertThat(guarded.result().outcome()).isEqualTo(ReadResult.Outcome.PARTIAL);
        assertThat(guarded.changes().get(0)).containsEntry("칸", "1줄 금액").containsEntry("AI", "19900");

        UnitPriceFromAmount.Filled filled = UnitPriceFromAmount.apply(guarded.result());
        assertThat(filled.result().lines().get(0).unitPrice()).isNull(); // 단가 누락으로 관리팀이 넣음
    }

    private static ReadResult result(ReadResult.Line... lines) {
        return new ReadResult("영수증", "신제주부품", null, null, ReadResult.Outcome.SUCCESS, null, List.of(lines), "{}",
                null);
    }

    private static ReadResult.Line line(Integer qty, Integer price, Integer amount) {
        return new ReadResult.Line("캐빈필터", null, qty == null ? null : BigDecimal.valueOf(qty),
                price == null ? null : BigDecimal.valueOf(price), amount == null ? null : BigDecimal.valueOf(amount));
    }

    private static List<OcrClient.Line> ocr(String... texts) {
        return Arrays.stream(texts).map(t -> new OcrClient.Line(t, 0.98, List.of(0, 0, 10, 10))).toList();
    }
}
