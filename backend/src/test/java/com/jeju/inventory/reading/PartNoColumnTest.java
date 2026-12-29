package com.jeju.inventory.reading;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.function.Predicate;
import org.junit.jupiter.api.Test;

/** 입고 서류의 품번·품명 칸에 섞인 옆 칸 글자를 바로잡는 규칙. 글자와 위치는 2026-12-29에 실제 입고 사진에서 읽힌 것이다. */
class PartNoColumnTest {

    /** 등록된 품번. D와 0, 하이픈 차이는 CodeResolver.isRegisteredPartNo처럼 무시한다 */
    private static final Predicate<String> REGISTERED = no -> Set.of("5942080000", "1214000100", "5710080151",
            "2890382190", "3921002F600", "392102F600").contains(no.replaceAll("[\\s-]", "").replaceFirst("^H", "")
            .replace('D', '0'));

    @Test
    void AI가_한_줄_밀어_적은_품번은_품명과_같은_높이에_적힌_품번으로_되돌린다() {
        // 태우상사: 구글은 모두 맞게 읽었는데 AI가 3번 줄 품번을 4번 줄에 적고 3번을 비웠다
        List<OcrResult.Line> ocr = taewoo();
        PartNoColumn.Applied a = apply(List.of(line("유니 부싱-도끼롯드. [유니]", "555548D000"),
                line("현대 키-도끼롯드스냅링,내경80 [대우공용]", null),
                line("유니 고무-활대 반달. (전/후) [유니]", "555568D000"),
                line("유니 부싱-활대.RR ㄷ자쪽 [유니]", "557737H550")), ocr);
        assertThat(partNos(a)).containsExactly("555548D000", "555568D000", "557728D000", "557737H550");
        assertThat(a.changes()).hasSize(2).allSatisfy(c -> assertThat(c.get("처리")).contains("같은 높이"));
    }

    @Test
    void 기울게_찍어_모든_줄의_높이가_어긋난_사진은_품번을_옮기지_않는다() {
        // 품명이 품번보다 한 줄씩 위에 있는 것처럼 보인다. 높이만 믿으면 맞는 품번을 모두 옆줄로 옮긴다
        List<OcrResult.Line> ocr = List.of(at("28130-80000", 100, 300, 300, 330), at("59550-80800", 100, 350, 300, 380),
                at("55772-80000", 100, 400, 300, 430), at("필터 에어", 700, 250, 900, 280),
                at("드라이어", 700, 300, 900, 330), at("고무", 700, 350, 900, 380));
        List<ReadResult.Line> lines = List.of(line("필터 에어", "28130-80000"), line("드라이어", "59550-80800"),
                line("고무", "55772-80000"));
        PartNoColumn.Applied a = apply(lines, ocr);
        assertThat(a.result().lines()).isEqualTo(lines);
        assertThat(a.changes()).isEmpty();
    }

    @Test
    void 품번이_비어_있는_줄에_비고_칸의_다른_번호를_넣지_않는다() {
        List<OcrResult.Line> ocr = new ArrayList<>(taewoo());
        ocr.removeIf(o -> o.text().equals("555568D000"));
        ocr.add(at("12B160107A", 1370, 545, 1475, 568));
        PartNoColumn.Applied a = apply(List.of(line("유니 부싱-도끼롯드. [유니]", "555548D000"),
                line("현대 키-도끼롯드스냅링,내경80 [대우공용]", null),
                line("유니 고무-활대 반달. (전/후) [유니]", "557728D000")), ocr);
        assertThat(partNos(a)).containsExactly("555548D000", null, "557728D000");
    }

    @Test
    void 품번_앞에_붙은_순번은_떼면_등록된_품번이_될_때만_뗀다() {
        List<ReadResult.Line> lines = List.of(line("미니빽 ASSY", "11214000100"), line("가스켓 : DPF", "228903-82190"),
                line("유니 펌프 - 핸들", "0357100-80151"), line("컨넥터", "458911-7H500"), line("셉쿨러:", "559420-80000"));
        PartNoColumn.Applied a = apply(lines, List.of());
        // 4번 줄은 떼어도 등록되지 않은 품번이라 읽은 그대로 둔다. D를 0으로 읽은 글자도 고치지 않는다
        assertThat(partNos(a)).containsExactly("1214000100", "28903-82190", "57100-80151", "458911-7H500", "59420-80000");
        assertThat(a.changes()).hasSize(4);
    }

    @Test
    void 이미_등록된_품번과_순번이_다른_숫자는_떼지_않는다() {
        List<ReadResult.Line> lines = List.of(line("미니빽 ASSY", "1214000100"), line("셉쿨러:", "559420-80000"));
        assertThat(apply(lines, List.of()).result().lines()).isEqualTo(lines);
    }

    @Test
    void 품번_끝의_확인_표시를_뺀다() {
        assertThat(partNos(apply(List.of(line("540 호스", "254168D500/"), line("와샤", "17512-22000")), List.of())))
                .containsExactly("254168D500", "17512-22000");
    }

    @Test
    void 차종_칸이_있는_영수증에서만_품명_앞의_차종_글자를_뺀다() {
        List<ReadResult.Line> lines = List.of(line("7NO 센서 - 차압", "H 39210 2F600"));
        assertThat(apply(lines, List.of(at("차종", 180, 400, 220, 420))).result().lines().get(0).rawName())
                .isEqualTo("센서 - 차압");
        assertThat(apply(lines, List.of()).result().lines()).isEqualTo(lines);
        // 태우상사의 "540 레바"처럼 품명에 원래 있는 숫자는 그대로 둔다
        assertThat(apply(List.of(line("540 레바-신호기", null)), List.of(at("차종", 180, 400, 220, 420)))
                .result().lines().get(0).rawName()).isEqualTo("540 레바-신호기");
    }

    private static List<OcrResult.Line> taewoo() {
        return List.of(at("555548D000", 144, 508, 287, 526), at("555568D000", 145, 551, 287, 568),
                at("557728D000", 145, 593, 287, 610), at("557737H550", 146, 635, 286, 652),
                at("유니 부싱-도끼롯드. [유니]", 377, 503, 690, 527),
                at("현대 키-도끼롯드스냅링,내경80 [대우공용]", 377, 545, 846, 569),
                at("유니 고무-활대 반달. (전/후) [유니]", 376, 587, 760, 613),
                at("유니 부싱-활대.RR ㄷ자쪽 [유니]", 376, 629, 743, 654));
    }

    private static PartNoColumn.Applied apply(List<ReadResult.Line> lines, List<OcrResult.Line> ocr) {
        return PartNoColumn.apply(new ReadResult("거래명세서", null, null, null, ReadResult.Outcome.SUCCESS, null, lines,
                null, null), ocr, REGISTERED);
    }

    private static List<String> partNos(PartNoColumn.Applied a) {
        return a.result().lines().stream().map(ReadResult.Line::rawPartNo).toList();
    }

    private static ReadResult.Line line(String name, String partNo) {
        return new ReadResult.Line(name, partNo, BigDecimal.ONE, null);
    }

    private static OcrResult.Line at(String text, int x1, int y1, int x2, int y2) {
        return new OcrResult.Line(text, 0.9, List.of(x1, y1, x2, y2));
    }
}
