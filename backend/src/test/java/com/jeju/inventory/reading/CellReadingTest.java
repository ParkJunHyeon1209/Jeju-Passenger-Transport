package com.jeju.inventory.reading;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.Arrays;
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
    void 문장_기호만_다르게_읽힌_것은_같은_글자로_센다() {
        assertThat(CellReading.text("AK11014", List.of("에어드라이 ASMK110114", "에어드라이 ASM → K110114", "에어드라이 ASMK110114")))
                .as("처음에 칸의 뒤만 읽혔어도 같은 칸").isEqualTo("에어드라이 ASMK110114");
        assertThat(CellReading.text("가스켓 : DPF", List.of("가스켓;DPF", "가스켓:DPF", "가스켓;DPF")))
                .as("글자가 같으면 가장 여러 번 나온 기호로").isEqualTo("가스켓;DPF");
        assertThat(CellReading.text("벨트 22.4", List.of("벨트 22.5", "벨트 225", "벨트 22.5")))
                .as("숫자 사이의 점은 다른 글자").isEqualTo("벨트 22.4");
    }

    @Test
    void 앞이나_뒤가_잘린_글자로는_바꾸지_않는다() {
        assertThat(CellReading.text("제일모터스", List.of("제일모터", "제일모터", "제일모터"))).isEqualTo("제일모터스");
        assertThat(CellReading.text("하이드로카본 도징노", List.of("하이드로카본 도징", "하이드로카본 도징", "하이드로카본 도징")))
                .isEqualTo("하이드로카본 도징노");
    }

    @Test
    void 처음에_등록된_품번으로_읽혔으면_등록되지_않은_품번으로_바꾸지_않는다() {
        assertThat(partNo("25653-8KOOO", 1, "25653-81000", "25653-81000", "25653-81000")).as("품번의 O는 0")
                .isEqualTo("25653-8K000");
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
                sheet -> {
                    calls.incrementAndGet();
                    return cellAnswer(sheet, "92101-8K101");
                }, REGISTERED);
        assertThat(calls.get()).isEqualTo(5);
        assertThat(applied.result().lines().get(0).rawPartNo()).isEqualTo("92101-8K101");
        assertThat(applied.log().toString()).contains("92101-3K101", "92101-8K101", "다시_읽은_글자");
    }

    @Test
    void 원본이_눕혀_저장돼_읽은_사진과_방향이_다르면_다시_읽지_않는다() {
        AtomicInteger calls = new AtomicInteger();
        CellReading.Applied applied = CellReading.apply(result(), first(), new BufferedImage(1800, 2400, BufferedImage.TYPE_INT_RGB),
                sheet -> {
                    calls.incrementAndGet();
                    return cellAnswer(sheet, "92101-8K101");
                }, REGISTERED);
        assertThat(calls.get()).isZero();
        assertThat(applied.result().lines().get(0).rawPartNo()).isEqualTo("92101-3K101");
    }

    /** 품명 세 개가 x=200에서 시작한다. 넷째 줄은 처음에 뒷부분(x=400)만 읽혔고, 셋째 줄 앞에는 볼펜 체크가 있다 */
    @Test
    void 품명은_같은_세로줄에서_시작하는_칸으로_자른다() {
        BufferedImage photo = white();
        ink(photo);
        paint(photo, 200, 450, 100, 30); // 처음에 놓친 "에어드라이"
        paint(photo, 160, 400, 28, 30);  // 볼펜 체크
        List<OcrResult.Word> words = List.of(word("컨넥터", 200, 300, 290, 330), word("와샤", 200, 350, 260, 380),
                word("V", 160, 400, 188, 430), word("박킹", 200, 400, 260, 430), word("K110114", 400, 450, 500, 480));
        List<Integer> black = new ArrayList<>();
        CellReading.apply(names("컨넥터", "와샤", "박킹", "K110114"), first(words), photo, sheet -> look(sheet, 4, black), REGISTERED);
        assertThat(black).as("잘린 칸의 왼쪽에 검은 것이 있는 줄").containsOnly(3).hasSize(5);
    }

    @Test
    void 두_줄이_한_상자로_묶였으면_같은_줄_품번_높이로_자른다() {
        BufferedImage photo = white();
        ink(photo);
        paint(photo, 280, 455, 15, 20);  // 이 줄 품명의 끝 글자
        paint(photo, 200, 490, 100, 30); // 아랫줄 품명
        List<OcrResult.Word> words = List.of(word("컨넥터", 200, 300, 290, 330), word("와샤", 200, 350, 260, 380),
                word("박킹", 200, 400, 260, 430), word("59550-80800", 20, 450, 150, 480), word("AK11014", 200, 450, 300, 520));
        ReadResult r = new ReadResult("거래명세서", null, null, null, ReadResult.Outcome.SUCCESS, null, List.of(
                line("컨넥터", null), line("와샤", null), line("박킹", null), line("AK11014", "59550-80800")), null, null);
        List<Integer> black = new ArrayList<>();
        CellReading.apply(r, first(words), photo, sheet -> look(sheet, 4, black), REGISTERED);
        assertThat(black).isEmpty();
    }

    /** 모은 사진(칸 높이 h, 사이 0.8h)에서 줄마다 왼쪽이 검은지 본다. 여러 스레드에서 불린다 */
    private static OcrResult look(byte[] sheet, int rows, List<Integer> black) {
        BufferedImage page = open(sheet);
        double h = page.getHeight() / (0.8 + rows * 1.8);
        for (int row = 0; row < rows; row++) {
            int dark = 0, all = 0;
            for (int y = (int) (h * (0.8 + row * 1.8)); y < h * (1.8 + row * 1.8); y++) {
                for (int x = (int) (h * 0.8); x < Math.min(page.getWidth(), h * 2.3); x++, all++) {
                    dark += (page.getRGB(x, y) & 0xFF) < 100 ? 1 : 0;
                }
            }
            if (dark > all * 0.05) {
                synchronized (black) {
                    black.add(row);
                }
            }
        }
        return new OcrResult(1, List.of(page.getWidth(), page.getHeight()), 0.9, List.of(), List.of());
    }

    private static BufferedImage white() {
        BufferedImage photo = new BufferedImage(1600, 1200, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = photo.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 1600, 1200);
        g.dispose();
        return photo;
    }

    /** 앞 세 줄 품명의 끝 글자. 글자가 하나도 없는 칸은 밝기를 펼 때 통째로 검어진다 */
    private static void ink(BufferedImage photo) {
        paint(photo, 275, 305, 15, 20);
        paint(photo, 248, 355, 12, 20);
        paint(photo, 248, 405, 12, 20);
    }

    private static void paint(BufferedImage photo, int x, int y, int width, int height) {
        Graphics2D g = photo.createGraphics();
        g.setColor(Color.BLACK);
        g.fillRect(x, y, width, height);
        g.dispose();
    }

    private static ReadResult names(String... names) {
        return new ReadResult("거래명세서", null, null, null, ReadResult.Outcome.SUCCESS, null,
                Arrays.stream(names).map(n -> line(n, null)).toList(), null, null);
    }

    private static ReadResult.Line line(String name, String partNo) {
        return new ReadResult.Line(name, partNo, null, null);
    }

    private static OcrResult first(List<OcrResult.Word> words) {
        return new OcrResult(1, List.of(1600, 1200), 0.9, List.of(), List.of(), words);
    }

    private static String partNo(String before, int rowNo, String... texts) {
        return CellReading.partNo(before, rowNo, List.of(texts), List.of(), REGISTERED);
    }

    private static ReadResult result() {
        return new ReadResult("거래명세서", null, null, null, ReadResult.Outcome.SUCCESS, null,
                List.of(new ReadResult.Line(null, "92101-3K101", null, null)), null, null);
    }

    private static OcrResult first() {
        return first(List.of(word("92101-3K101", 200, 300, 400, 330)));
    }

    /** 칸이 하나뿐이면 글자는 모은 사진의 한가운데 있다 */
    private static OcrResult cellAnswer(byte[] sheet, String text) {
        BufferedImage page = open(sheet);
        double scale = PhotoQuality.scale(page.getWidth(), page.getHeight()), y = page.getHeight() * scale / 2;
        return new OcrResult(1, List.of(page.getWidth(), page.getHeight()), 0.9, List.of(), List.of(),
                List.of(word(text, 20, y - 5, 120, y + 5)));
    }

    private static BufferedImage open(byte[] sheet) {
        try {
            return ImageIO.read(new ByteArrayInputStream(sheet));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static OcrResult.Word word(String text, double x1, double y1, double x2, double y2) {
        return new OcrResult.Word(text, List.of(x1, y1, x2, y1, x2, y2, x1, y2), List.of());
    }
}
