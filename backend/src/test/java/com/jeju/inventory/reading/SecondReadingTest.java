package com.jeju.inventory.reading;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.function.Predicate;
import org.junit.jupiter.api.Test;

/** 다른 크기로 한 번 더 읽어 못 읽은 칸만 채우는 규칙. 글자는 2026-12-29에 실제 출고 사진에서 읽힌 것이다. */
class SecondReadingTest {

    private static final Predicate<String> REGISTERED = name -> Set.of("B/PADRR", "챔바", "라이닝", "연료휠타1차",
            "연료휠타2차", "쇼바앞", "쇼바뒤", "서머스타트", "B/PADFR").contains(name.replace(" ", ""));

    @Test
    void 등록되지_않은_품명은_다른_크기에서_읽힌_등록된_이름으로_바꾸고_첫_번째_글자를_남긴다() {
        SecondReading.Applied a = apply(List.of(line("B/PAO RR", 1)),
                ocr(row(300, "3143", "B/PAO RR", "1개")), ocr(row(300, "3143", "B/PAD RR", "교환")));
        assertThat(a.result().lines().get(0).rawName()).isEqualTo("B/PAD RR");
        assertThat(a.result().lines().get(0).firstName()).isEqualTo("B/PAO RR");
        assertThat(a.changes()).hasSize(1);
    }

    @Test
    void 메모처럼_품명과_수량이_한_줄로_읽혀도_품명만_가져온다() {
        // 작은 메모를 키워 읽어 두 사진의 크기가 다르다
        OcrResult first = new OcrResult(1, List.of(800, 1000), 0.9, List.of(at("・챙바 IEA", 200, 300, 400, 330)), List.of());
        OcrResult second = new OcrResult(1, List.of(1200, 1500), 0.9, List.of(at("-챔바 IEA", 300, 450, 600, 495)),
                List.of());
        assertThat(apply(List.of(line("챙바", 1)), first, second).result().lines().get(0).rawName()).isEqualTo("챔바");
    }

    @Test
    void 이미_읽은_품명과_수량은_다른_크기의_글자로_바꾸지_않는다() {
        // 서머스타트 1개는 1600px에서 11개로, B/PAD FR 1은 키우면 13으로 읽혔다
        List<ReadResult.Line> lines = List.of(line("서머스타트", 1), line("B/PAD FR", 1));
        SecondReading.Applied a = apply(lines, ocr(row(300, "서머스타트", "1개"), row(400, "B/PAD FR", "1")),
                ocr(row(300, "서머스타트", "11개"), row(400, "B/PAD FR", "13")));
        assertThat(a.result().lines()).isEqualTo(lines);
        assertThat(a.changes()).isEmpty();
        assertThat(SecondReading.needed(result(lines), REGISTERED)).isFalse();
    }

    @Test
    void 빈_수량은_다른_크기의_수량_칸에_빗금만_있을_때_1로_채우고_확인_표시를_붙인다() {
        List<OcrResult.Line> title = List.of(at("품명", 300, 200, 380, 230), at("수량", 600, 200, 680, 230),
                at("비고", 900, 200, 980, 230));
        List<OcrResult.Line> name = List.of(at("연료휠타 1차", 300, 300, 500, 330));
        List<ReadResult.Line> empty = List.of(line("연료휠타 1차", null));
        assertThat(SecondReading.needed(result(empty), REGISTERED)).isTrue();

        ReadResult.Line filled = apply(empty, ocr(title, name),
                ocr(title, name, List.of(at("/", 630, 300, 645, 330)))).result().lines().get(0);
        assertThat(filled.quantity()).isEqualByComparingTo("1");
        assertThat(filled.quantityGuessed()).isTrue();
        assertThat(filled.firstName()).isNull();

        // 숫자는 한쪽 크기에서만 틀리게 읽힌 일이 있어(174) 가져오지 않는다. 비고 칸의 표시도 수량이 아니다
        assertThat(apply(empty, ocr(title, name), ocr(title, name, List.of(at("174", 630, 300, 660, 330))))
                .changes()).isEmpty();
        assertThat(apply(empty, ocr(title, name), ocr(title, name, List.of(at("/", 930, 300, 945, 330))))
                .changes()).isEmpty();
    }

    @Test
    void 숫자가_다르거나_다른_자리이거나_비슷하지_않은_이름은_가져오지_않는다() {
        assertThat(apply(List.of(line("연로휠타 2차", 1)), ocr(row(300, "연로휠타 2차", "1")),
                ocr(row(300, "연료휠타 1차", "1"))).changes()).isEmpty();
        assertThat(apply(List.of(line("챙바", 1)), ocr(row(300, "챙바", "1")),
                ocr(row(600, "챔바", "1"))).changes()).isEmpty();
        assertThat(apply(List.of(line("훨씬서", 1)), ocr(row(300, "훨씬서", "1")),
                ocr(row(300, "라이닝", "1"))).changes()).isEmpty();
    }

    @Test
    void 옆줄에_이미_있는_품목이거나_같은_품명이_두_번_적혔으면_그대로_둔다() {
        // 기울어진 사진에서 바로 윗줄의 이름이 같은 높이로 보이는 경우
        assertThat(apply(List.of(line("쇼바 앞", 2), line("쇼바 압", 2)),
                ocr(row(300, "쇼바 앞", "2"), row(320, "쇼바 압", "2")), ocr(row(310, "쇼바 앞", "2"))).changes()).isEmpty();
        assertThat(apply(List.of(line("챙바", 1), line("챙바", 2)),
                ocr(row(300, "챙바", "1"), row(400, "챙바", "2")), ocr(row(300, "챔바", "1"), row(400, "챙바", "2")))
                .changes()).isEmpty();
    }

    private static SecondReading.Applied apply(List<ReadResult.Line> lines, OcrResult first, OcrResult second) {
        return SecondReading.apply(result(lines), first, second, REGISTERED);
    }

    private static ReadResult result(List<ReadResult.Line> lines) {
        return new ReadResult("정비일지", null, "3143", "12/19", ReadResult.Outcome.SUCCESS, null, lines, null, null);
    }

    private static ReadResult.Line line(String name, Integer quantity) {
        return new ReadResult.Line(name, null, quantity == null ? null : BigDecimal.valueOf(quantity), null);
    }

    private static OcrResult.Line at(String text, int x1, int y1, int x2, int y2) {
        return new OcrResult.Line(text, 0.9, List.of(x1, y1, x2, y2));
    }

    /** 높이가 같은 칸들 */
    private static List<OcrResult.Line> row(int y, String... cells) {
        List<OcrResult.Line> out = new ArrayList<>();
        for (int i = 0; i < cells.length; i++) {
            out.add(at(cells[i], 100 + i * 300, y, 300 + i * 300, y + 30));
        }
        return out;
    }

    @SafeVarargs
    private static OcrResult ocr(List<OcrResult.Line>... rows) {
        return new OcrResult(1, List.of(1200, 1600), 0.9, List.of(rows).stream().flatMap(List::stream).toList(), List.of());
    }
}
