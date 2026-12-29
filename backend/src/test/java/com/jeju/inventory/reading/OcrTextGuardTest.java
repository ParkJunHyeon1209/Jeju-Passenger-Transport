package com.jeju.inventory.reading;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;

/** AI가 나눈 칸을 OCR 글자와 맞춰 보는 안전장치(2026-12-16 결정: 글자는 OCR이 원문, VLM이 글자를 만들어 내면 안 됨). */
class OcrTextGuardTest {

    private static final List<OcrResult.Line> OCR = lines("한라부품상사", "제주여객자동차(주) 귀하", "후미등",
            "92401-E130", "1", "61,200", "02휠너트", "4,000 × 10", "컴프레서 필터", "6EA");

    @Test
    void OCR에_그대로_있는_값은_건드리지_않는다_띄어쓰기_쉼표는_무시() {
        OcrTextGuard.Guarded g = OcrTextGuard.apply(result("한라부품상사",
                line("휠 너트", null, 10, 4000), line("컴프레서필터", null, 6, null)), OCR);
        assertThat(g.changes()).isEmpty();
        assertThat(g.result().outcome()).isEqualTo(ReadResult.Outcome.SUCCESS);
        assertThat(g.result().lines().get(0).rawName()).isEqualTo("휠 너트");
        assertThat(g.result().lines().get(0).unitPrice()).isEqualByComparingTo("4000");
    }

    @Test
    void AI가_오타를_고친_품명_품번은_가장_비슷한_OCR_글자로_되돌린다() {
        // 한 글자만 고쳐도 OCR 글자로 되돌린다(휠→활처럼 OCR이 틀렸어도 AI가 예측한 글자는 쓰지 않음)
        OcrTextGuard.Guarded g = OcrTextGuard.apply(result("한라부품상사",
                line("후미등램프", "92401-E13O", 1, 61200)), OCR);
        ReadResult.Line l = g.result().lines().get(0);
        assertThat(l.rawPartNo()).isEqualTo("92401-E130");
        assertThat(l.rawName()).isEqualTo("후미등");
        assertThat(g.changes()).hasSize(2);
        assertThat(g.changes().get(0)).containsEntry("칸", "1줄 품명").containsEntry("OCR로_되돌림", "후미등");
        // 되돌린 것뿐이면 믿을 수 있는 값이라 '일부'로 바꾸지 않는다
        assertThat(g.result().outcome()).isEqualTo(ReadResult.Outcome.SUCCESS);
    }

    @Test
    void OCR에_없는_숫자는_비우고_일부로_한다() {
        OcrTextGuard.Guarded g = OcrTextGuard.apply(result("한라부품상사", line("후미등", "92401-E130", 1, 61300)), OCR);
        assertThat(g.result().lines().get(0).unitPrice()).isNull();
        assertThat(g.result().lines().get(0).quantity()).isEqualByComparingTo("1");
        assertThat(g.result().outcome()).isEqualTo(ReadResult.Outcome.PARTIAL);
        assertThat(g.result().failReason()).contains("OCR에 없는 글자");
        assertThat(g.changes().get(0)).containsEntry("칸", "1줄 단가").containsEntry("AI", "61300");
    }

    @Test
    void 수량은_따로_적힌_숫자가_있을_때만_믿고_하나는_한_줄에만_쓴다() {
        // 정비일지 10/16(staging D261228-099): 제네레다 벨트의 수량은 구글이 못 읽었는데 AI가 1을 채웠다
        List<OcrResult.Line> ocr = List.of(at(146, "10/16"), at(344, "3/81 서머스타트"), at(350, "1개"),
                at(426, "물펌프"), at(427, "IEA"), at(494, "부동액"), at(489, "20L 보충"), at(569, "제네레다 벨트"));
        OcrTextGuard.Guarded g = OcrTextGuard.apply(result(null, line("제네레다 벨트", null, 1, null),
                line("서머스타트", null, 1, null), line("물펌프", null, 1, null), line("부동액", null, 20, null)), ocr);
        assertThat(g.result().lines().get(0).quantity()).isNull();
        assertThat(g.result().lines().subList(1, 4)).extracting(l -> l.quantity().intValue()).containsExactly(1, 1, 20);
        assertThat(g.changes()).containsExactly(java.util.Map.of("칸", "1줄 수량", "AI", "1",
                "처리", "OCR에 따로 적힌 수량이 없어 비움"));
        assertThat(g.result().outcome()).isEqualTo(ReadResult.Outcome.PARTIAL);
        // 일자·품번·더 긴 숫자의 일부는 수량이 아니다
        for (String t : new String[]{"10/1", "1/16", "2026.12.1", "57100-1", "11개", "0.1", "P/S OIL", "1,000", "//", "TEAM", "XII"}) {
            assertThat(quantityOf(1, t)).as(t).isNull();
        }
        // 붙여 쓴 단위·곱하기·소수·쉼표, 기울어 높이가 다른 줄은 그대로 믿는다
        assertThat(quantityOf(1, "1EA", "/개", "1.0")).isEqualByComparingTo("1");
        assertThat(quantityOf(18, "E/OIL18L")).isEqualByComparingTo("18");
        assertThat(quantityOf(10, "4,000x10")).isEqualByComparingTo("10");
        assertThat(quantityOf(1000, "1,000")).isEqualByComparingTo("1000");
    }

    /** 2026-12-29 staging에 남은 판독 기록의 글자와 위치 그대로 */
    @Test
    void 실제로_읽힌_모양의_1은_믿고_못_읽은_수량만_비운다() {
        // D261229-001: 표 선에 걸친 11개는 믿지 않는다
        assertThat(quantities(List.of(new OcrResult.Line("11개", 0.95, List.of(643, 350, 737, 409), true),
                box("3/81 서머스타트", 67, 344, 545, 416), box("물펌프", 311, 426, 525, 485), box("IEA", 666, 427, 746, 472),
                box("//", 127, 448, 163, 471), box("제네레다 벨트", 253, 569, 579, 632)),
                line("서머스타트", null, 11, null), line("물펌프", null, 1, null), line("제네레다 벨트", null, 1, null)))
                .containsExactly(null, 1, null);
        // D261229-002: 옆으로 찍혀 높이가 모두 겹친다. "디스크 시"는 x1을 시로 읽어 1이 없다
        assertThat(quantities(List.of(box("밋션오일 X8L", 486, 325, 616, 565), box("스러스트 B/R XI", 408, 338, 511, 589),
                box("클러치 삼발이 x1", 328, 373, 425, 634), box("2026-10-08 3109", 97, 404, 158, 696),
                box("작업: 클러치 교환", 180, 427, 233, 690), box("디스크 시", 252, 490, 334, 650)),
                line("밋션오일", null, 8, null), line("스러스트 B/R", null, 1, null), line("클러치 삼발이", null, 1, null),
                line("디스크", null, 1, null))).containsExactly(8, 1, 1, null);
        // D261229-006: B/PAD RR의 "1개"는 읽지 못했고, LED헤드램프의 1은 /로 읽었다
        assertThat(quantities(List.of(box("교환", 838, 361, 947, 419), box("7143 B/PAD RR", 102, 374, 577, 430),
                box("3101 훨씬서", 90, 438, 451, 504), box("1개", 660, 440, 739, 495),
                box("3/32 LED헤드램프(조수석)/", 108, 508, 701, 573)),
                line("B/PAD RR", null, 1, null), line("훨씬서", null, 1, null),
                line("LED헤드램프(조수석)/", null, 1, null))).containsExactly(null, 1, 1);
        // D261229-015: 1EA를 IEA·TEA로 읽었다
        assertThat(quantities(List.of(box("에어필타", 304, 285, 488, 329), box("IEA", 690, 313, 751, 343),
                box("7943156 쇼바 뒤", 88, 340, 453, 404), box("2", 705, 380, 740, 405),
                box("79마3156 브레이크 챔바", 78, 479, 558, 556), box("TEA", 681, 518, 748, 551)),
                line("에어필타", null, 1, null), line("쇼바 뒤", null, 2, null), line("브레이크 챔바", null, 1, null)))
                .containsExactly(1, 2, 1);
        // D261229-005: 지운 자국까지 13으로 읽힌 1은 비운다
        assertThat(quantities(List.of(box("B/PAD FR 13", 218, 514, 439, 571), box("구동모터 미미 1", 202, 574, 406, 638)),
                line("B/PAD FR", null, 1, null), line("구동모터 미미", null, 1, null))).containsExactly(null, 1);
    }

    @Test
    void 출고는_OCR이_못_읽은_수량을_AI_값과_확인_표시로_두고_표_선에_걸친_숫자만_비운다() {
        ReadResult ai = result(null, line("서머스타트", null, 11, null), line("물펌프", null, 1, null),
                line("제네레다 벨트", null, 1, null));
        List<OcrResult.Line> ocr = List.of(new OcrResult.Line("11개", 0.95, List.of(643, 350, 737, 409), true),
                box("3/81 서머스타트", 67, 344, 545, 416), box("물펌프", 311, 426, 525, 485), box("IEA", 666, 427, 746, 472),
                box("제네레다 벨트", 253, 569, 579, 632));
        OcrTextGuard.Guarded g = OcrTextGuard.apply(ai, ocr, true);
        assertThat(g.result().lines()).extracting(l -> l.quantity() == null ? null : l.quantity().intValue())
                .containsExactly(null, 1, 1);
        assertThat(g.result().lines()).extracting(ReadResult.Line::quantityGuessed).containsExactly(false, false, true);
        assertThat(g.changes().toString()).contains("1줄 수량", "없어 비움", "3줄 수량", "AI 값에 확인 표시");
        assertThat(g.result().outcome()).isEqualTo(ReadResult.Outcome.PARTIAL);
        // 입고는 그대로 비운다
        assertThat(OcrTextGuard.apply(ai, ocr).result().lines().get(2).quantity()).isNull();
    }

    /** 2026-12-29 staging 정비일지 11/21에서 구글이 읽은 글자와 위치 그대로 */
    @Test
    void 출고는_수량_칸에_빗금만_있으면_1로_보고_확인_표시를_붙인다() {
        OcrResult.Line name = box("경우휠타 1차 단품", 304, 370, 610, 411);
        OcrResult.Line stroke = box("/", 663, 375, 701, 413);
        List<OcrResult.Line> title = List.of(box("품명", 445, 291, 475, 301), box("수량", 672, 295, 702, 305),
                box("비고", 880, 297, 914, 311));
        for (Integer ai : new Integer[]{null, 0}) {
            OcrTextGuard.Guarded g = OcrTextGuard.apply(
                    result(null, line("경우휠타 1차 단품", null, ai, null)), join(title, name, stroke), true);
            assertThat(g.result().lines().get(0).quantity()).isEqualByComparingTo("1");
            assertThat(g.result().lines().get(0).quantityGuessed()).isTrue();
            assertThat(g.result().outcome()).isEqualTo(ReadResult.Outcome.SUCCESS);
            assertThat(g.changes().toString()).contains("1줄 수량", "1로 보고 확인 표시");
        }

        // 그대로 빈칸: 입고, 비고 칸의 /, 다른 줄의 /, 윗줄과 같다는 //, 칸 제목이 없는 메모
        ReadResult empty = result(null, line("경우휠타 1차 단품", null, null, null));
        assertThat(OcrTextGuard.apply(empty, join(title, name, stroke)).result().lines().get(0).quantity()).isNull();
        assertThat(slashQuantity(empty, join(title, name, box("/", 880, 375, 914, 413)))).isNull();
        assertThat(slashQuantity(empty, join(title, name, box("/", 663, 428, 701, 461)))).isNull();
        assertThat(slashQuantity(empty, join(title, name, box("//", 663, 375, 701, 413)))).isNull();
        assertThat(slashQuantity(empty, List.of(name, stroke))).isNull();
        // 같은 품명이 두 번 적히면 어느 줄의 /인지 알 수 없다
        assertThat(slashQuantity(empty, join(title, name, stroke, box("경우휠타 1차 단품", 304, 420, 610, 458)))).isNull();
    }

    private static BigDecimal slashQuantity(ReadResult ai, List<OcrResult.Line> ocr) {
        return OcrTextGuard.apply(ai, ocr, true).result().lines().get(0).quantity();
    }

    private static List<OcrResult.Line> join(List<OcrResult.Line> title, OcrResult.Line... more) {
        List<OcrResult.Line> all = new java.util.ArrayList<>(title);
        all.addAll(List.of(more));
        return all;
    }

    private static List<Integer> quantities(List<OcrResult.Line> ocr, ReadResult.Line... lines) {
        return OcrTextGuard.apply(result(null, lines), ocr).result().lines().stream()
                .map(l -> l.quantity() == null ? null : l.quantity().intValue()).toList();
    }

    private static OcrResult.Line box(String text, int x1, int y1, int x2, int y2) {
        return new OcrResult.Line(text, 0.9, List.of(x1, y1, x2, y2));
    }

    private static BigDecimal quantityOf(int ai, String... ocr) {
        List<OcrResult.Line> all = new java.util.ArrayList<>(List.of(at(0, "필터")));
        for (String t : ocr) {
            all.add(at(500, t));
        }
        return OcrTextGuard.apply(result(null, line("필터", null, ai, null)), all).result().lines().get(0).quantity();
    }

    private static OcrResult.Line at(int y, String text) {
        return new OcrResult.Line(text, 0.9, List.of(0, y, 100, y + 50));
    }

    @Test
    void 비슷한_OCR_글자도_없는_품번_거래처는_비운다_품명은_남기고_일부() {
        OcrTextGuard.Guarded g = OcrTextGuard.apply(result("삼다오일", line("브레이크 패드", "58302-E220", 1, 61200)), OCR);
        assertThat(g.result().vendor()).isNull();
        assertThat(g.result().lines().get(0).rawPartNo()).isNull();
        assertThat(g.result().lines().get(0).rawName()).isEqualTo("브레이크 패드"); // 품명은 빈칸이 될 수 없다
        assertThat(g.result().outcome()).isEqualTo(ReadResult.Outcome.PARTIAL);
    }

    @Test
    void AI가_붙인_연도는_OCR에_없으면_떼어_낸다() {
        // 양식 아래 "2026.11 개정"이 있어도 서류 일자의 연도는 아니다
        OcrTextGuard.Guarded g = date("2026-12-03", "12/3주간", "정비-03(2026.11개정)");
        assertThat(g.result().rawDate()).isEqualTo("12/3");
        assertThat(g.changes().get(0)).containsEntry("칸", "일자").containsEntry("AI", "2026-12-03")
                .containsEntry("OCR로_되돌림", "12/3");
        assertThat(g.result().outcome()).isEqualTo(ReadResult.Outcome.SUCCESS);
    }

    @Test
    void 일자는_OCR에_적힌_글자로_둔다() {
        assertThat(date("12/3", "12/3").changes()).isEmpty();
        assertThat(date("2026-12-10", "2026,12.10").result().rawDate()).isEqualTo("2026,12.10");
        assertThat(date("17월30일", "17월30일").result().rawDate()).isEqualTo("17월30일"); // 없는 날짜도 읽은 글자는 남긴다
        assertThat(date("12/3", "2026.12.03").result().rawDate()).isEqualTo("2026.12.03"); // 적힌 연도를 AI가 빠뜨림
        assertThat(date("2026-12-03", "2026년", "12월", "3일").result().rawDate()).isEqualTo("2026년 12월 3일");
        assertThat(date("2026-12-02 13:55", "거래일시:2026-12-0213:55").result().rawDate()).isEqualTo("2026-12-02");
        // 2026-12-28 staging: AI가 글자 그대로 옮겨도, 숫자 모양으로 바꿔 써도 OCR의 일자를 찾는다
        assertThat(date("2026年12月2日", "西紀 2026 年 12月 2日", "12/2 P/S OIL").result().rawDate())
                .isEqualTo("2026 年 12月 2日");
        assertThat(date("2026-12-02", "2026 年 12月 2日").result().rawDate()).isEqualTo("2026 年 12月 2日");
        assertThat(date("26-10-19 08시 47분 05초", "26-10-19 08시 47분 05초").result().rawDate()).isEqualTo("26-10-19");
        assertThat(date("2026/12/05-1", "2026/12/05-1").result().rawDate()).isEqualTo("2026/12/05");
    }

    @Test
    void OCR에_없는_일자는_비슷해도_비우고_일부로_한다() {
        for (String[] c : new String[][]{{"11/30", "1/30"}, {"1/30", "11/30"}, {"2025-12-03", "2026.12.03"}}) {
            OcrTextGuard.Guarded g = date(c[0], c[1]);
            assertThat(g.result().rawDate()).as(c[0]).isNull();
            assertThat(g.result().outcome()).isEqualTo(ReadResult.Outcome.PARTIAL);
            assertThat(g.changes().get(0)).containsEntry("처리", "OCR에 없는 일자라 비움");
        }
    }

    @Test
    void AI가_이미_실패라고_한_결과는_그대로_실패() {
        ReadResult failed = new ReadResult(null, null, null, null, ReadResult.Outcome.FAILED, "품목 없음", List.of(),
                "{}", null);
        assertThat(OcrTextGuard.apply(failed, OCR).result().outcome()).isEqualTo(ReadResult.Outcome.FAILED);
    }

    // ───── 품목 줄의 차량번호(2026-12-21) ─────

    @Test
    void 품목의_차량번호는_OCR에_그대로_있으면_두고_비슷한_번호로_되돌리지_않는다() {
        List<OcrResult.Line> memo = lines("모터 103899", "30%: 에야드로이 assy 교환", "3099: 파워워 6통");
        OcrTextGuard.Guarded g = OcrTextGuard.apply(result(null, plated("에야드로이 assy", "3097"),
                plated("파워워", "3099"), plated("에야드로이 assy", "30%")), memo);
        // 3097은 OCR에 없다: 가장 비슷한 3099로 되돌리면 다른 차량의 부품이 되므로 비우고, 번호가 적혔다는 사실은 남긴다
        assertThat(g.result().lines().get(0).rawPlate()).isNull();
        assertThat(g.result().lines().get(0).newVehicle()).isTrue();
        assertThat(g.changes()).containsExactly(java.util.Map.of("칸", "1줄 차량번호", "AI", "3097",
                "처리", "OCR에 없는 번호라 차량 미확인"));
        assertThat(g.result().lines().get(1).rawPlate()).isEqualTo("3099");
        assertThat(g.result().lines().get(2).rawPlate()).isEqualTo("30%"); // 이상하게 읽힌 번호도 OCR 글자면 그대로
    }

    @Test
    void 앞뒤에_숫자가_이어진_자리는_그_번호가_아니다() {
        // "모터 103899" 안의 99는 99호 차가 아니다
        OcrTextGuard.Guarded g = OcrTextGuard.apply(result(null, plated("모터", "99")), lines("모터 103899"));
        assertThat(g.result().lines().get(0).rawPlate()).isNull();
        // 숫자가 아닌 글자와 붙은 번호는 그 번호다(3013.그리스, 3225:)
        g = OcrTextGuard.apply(result(null, plated("그리스", "3013")), lines("3013.그리스"));
        assertThat(g.result().lines().get(0).rawPlate()).isEqualTo("3013");
        assertThat(g.changes()).isEmpty();
        // 날짜 뒤에 띄어 쓴 번호도 그 번호다(26.11.03 3186)
        g = OcrTextGuard.apply(result(null, plated("라이닝", "3186"), plated("디스크", "3109"),
                plated("쇼바", "79아3114")), lines("26.11.03 3186", "2026-10-08 3109", "79아 3114"));
        assertThat(g.result().lines()).extracting(ReadResult.Line::rawPlate)
                .containsExactly("3186", "3109", "79아3114");
    }

    @Test
    void 단위는_OCR에_있을_때만_남기고_없으면_비운다_판독상태는_그대로() {
        // OCR "휠너트 2SET" → AI가 나눈 단위 SET는 OCR에 있어 그대로
        OcrTextGuard.Guarded g = OcrTextGuard.apply(result(null, united("휠너트", 2, "SET")), lines("휠너트 2SET"));
        assertThat(g.result().lines().get(0).rawUnit()).isEqualTo("SET");
        assertThat(g.changes()).isEmpty();
        // OCR에는 "휠너트 2"뿐인데 AI가 SET를 붙였다 → 비운다(SET당 개수만큼 곱해지지 않게). 관리팀이 단위를 고른다
        g = OcrTextGuard.apply(result(null, united("휠너트", 2, "SET")), lines("휠너트 2"));
        assertThat(g.result().lines().get(0).rawUnit()).isNull();
        assertThat(g.changes().get(0)).containsEntry("칸", "1줄 단위").containsEntry("처리", "OCR에 없는 단위라 비움");
        assertThat(g.result().outcome()).isEqualTo(ReadResult.Outcome.SUCCESS);
    }

    private static ReadResult.Line united(String name, int qty, String unit) {
        return new ReadResult.Line(name, null, BigDecimal.valueOf(qty), null, null, null, false, unit);
    }

    private static ReadResult.Line plated(String name, String plate) {
        return new ReadResult.Line(name, null, null, null, null, plate, true);
    }

    private static ReadResult result(String vendor, ReadResult.Line... lines) {
        return new ReadResult("거래명세서", vendor, null, null, ReadResult.Outcome.SUCCESS, null, List.of(lines), "{}",
                null);
    }

    private static OcrTextGuard.Guarded date(String ai, String... ocr) {
        return OcrTextGuard.apply(new ReadResult("정비일지", null, null, ai, ReadResult.Outcome.SUCCESS, null,
                List.of(), "{}", null), lines(ocr));
    }

    private static ReadResult.Line line(String name, String partNo, Integer qty, Integer price) {
        return new ReadResult.Line(name, partNo, qty == null ? null : BigDecimal.valueOf(qty),
                price == null ? null : BigDecimal.valueOf(price));
    }

    private static List<OcrResult.Line> lines(String... texts) {
        return java.util.Arrays.stream(texts).map(t -> new OcrResult.Line(t, 0.98, List.of(0, 0, 10, 10))).toList();
    }
}
