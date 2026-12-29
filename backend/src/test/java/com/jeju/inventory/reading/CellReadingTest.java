package com.jeju.inventory.reading;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Predicate;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

/** 입고 칸만 잘라 다시 읽기(2026-12-29). 글자는 실제 입고 사진 10장에서 구글이 읽은 것 */
class CellReadingTest {

    private static final Predicate<String> REGISTERED = p -> Set.of("2813080000", "5942080000", "256538K000", "256568K000")
            .contains(p.replaceAll("[^0-9A-Z]", "").replace('D', '0'));

    @Test
    void 세_번_이상_똑같이_읽힌_글자로만_바꾼다() {
        assertThat(CellReading.text("삼박이", List.of("삼발이", "삼박이", "삼발이", "삼발이", "삼빌이"))).isEqualTo("삼발이");
        assertThat(CellReading.text("폴러-세퍼레이터", List.of("쿨러-세퍼레이터", "폴러-세퍼레이터", "쿨러-세퍼레이터")))
                .isEqualTo("폴러-세퍼레이터");
        assertThat(CellReading.text("필터 연료 1차", List.of("필터 연료1차", "필터 연료 1차", "필터연료 1차")))
                .as("띄어쓰기만 다르면 그대로").isEqualTo("필터 연료 1차");
    }

    @Test
    void 세_번_같아도_처음과_전혀_다른_글자면_옆_칸으로_보고_바꾸지_않는다() {
        assertThat(CellReading.text("디스크", List.of("스러스트 베아링", "스러스트 베아링", "스러스트 베아링"))).isEqualTo("디스크");
        assertThat(CellReading.text(null, List.of("디스크", "디스크", "디스크"))).isNull();
    }

    @Test
    void 품번은_순번과_H_표시를_떼고_손글씨_1을_슬래시로_읽은_것을_바로잡는다() {
        assertThat(partNo("3/945-84300", 2, "3/945-84300", "31945-84300", "3/945-84300")).isEqualTo("31945-84300");
        assertThat(partNo("1428/30 00000", 1, "428/30 80000", "428/30 80000", "428/30 80000")).isEqualTo("28130-80000");
        assertThat(partNo("559420-80000", 5, "5 59420-8D000", "5 59420-8D000", "5 59420-8D000")).isEqualTo("59420-8D000");
    }

    @Test
    void 등록된_품번이어도_다르게_세_번_읽히면_바꾼다() {
        assertThat(partNo("25656-8K000", 1, "01 25653-8K000", "25653-8K000", "25653-8K000", "25656-8K000"))
                .isEqualTo("25653-8K000");
    }

    @Test
    void D를_0으로_되돌리지_않는다() {
        assertThat(partNo("59420-8D000", 1, "59420-80000", "59420-80000", "59420-80000")).isEqualTo("59420-8D000");
    }

    @Test
    void 일곱째_글자의_모양이_D면_D로_본다() {
        List<String> zero = List.of("99130-80502", "99130-80502", "99130-80502");
        assertThat(CellReading.partNo("99130-80502", 1, zero, List.of(0.42, 0.45, 0.37), REGISTERED)).isEqualTo("99130-8D502");
        assertThat(CellReading.partNo("99130-80502", 1, zero, List.of(0.11, 0.02, 0.3), REGISTERED)).isEqualTo("99130-80502");
        assertThat(CellReading.partNo("99130-80502", 1, zero, List.of(0.42, 0.45), REGISTERED)).as("두 번만 쟀으면 믿지 않음")
                .isEqualTo("99130-80502");
    }

    @Test
    void 칸을_다섯_가지로_잘라_읽고_다시_읽은_글자를_모두_남긴다() {
        AtomicInteger calls = new AtomicInteger();
        CellReading.Applied applied = CellReading.apply(result(), first(), new BufferedImage(2400, 1800, BufferedImage.TYPE_INT_RGB),
                png -> {
                    calls.incrementAndGet();
                    return cellAnswer(png, "92101-8K101");
                }, REGISTERED);
        assertThat(calls.get()).isEqualTo(5);
        assertThat(applied.result().lines().get(0).rawPartNo()).isEqualTo("92101-8K101");
        assertThat(applied.log().toString()).contains("92101-3K101", "92101-8K101", "다시_읽은_글자");
    }

    @Test
    void 원본이_눕혀_저장돼_읽은_사진과_방향이_다르면_다시_읽지_않는다() {
        AtomicInteger calls = new AtomicInteger();
        CellReading.Applied applied = CellReading.apply(result(), first(), new BufferedImage(1800, 2400, BufferedImage.TYPE_INT_RGB),
                png -> {
                    calls.incrementAndGet();
                    return cellAnswer(png, "92101-8K101");
                }, REGISTERED);
        assertThat(calls.get()).isZero();
        assertThat(applied.result().lines().get(0).rawPartNo()).isEqualTo("92101-3K101");
    }

    private static String partNo(String before, int rowNo, String... texts) {
        return CellReading.partNo(before, rowNo, List.of(texts), List.of(), REGISTERED);
    }

    private static ReadResult result() {
        return new ReadResult("거래명세서", null, null, null, ReadResult.Outcome.SUCCESS, null,
                List.of(new ReadResult.Line(null, "92101-3K101", null, null)), null, null);
    }

    private static OcrResult first() {
        return new OcrResult(1, List.of(1600, 1200), 0.9, List.of(), List.of(), List.of(word("92101-3K101", 200, 300, 400, 330)));
    }

    /** 칸이 하나뿐이면 글자는 모은 사진의 한가운데 있다 */
    private static OcrResult cellAnswer(byte[] png, String text) {
        try {
            BufferedImage page = ImageIO.read(new ByteArrayInputStream(png));
            double scale = PhotoQuality.scale(page.getWidth(), page.getHeight()), y = page.getHeight() * scale / 2;
            return new OcrResult(1, List.of(page.getWidth(), page.getHeight()), 0.9, List.of(), List.of(),
                    List.of(word(text, 20, y - 5, 120, y + 5)));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static OcrResult.Word word(String text, double x1, double y1, double x2, double y2) {
        return new OcrResult.Word(text, List.of(x1, y1, x2, y1, x2, y2, x1, y2), List.of());
    }
}
