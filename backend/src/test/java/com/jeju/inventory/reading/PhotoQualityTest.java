package com.jeju.inventory.reading;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import org.junit.jupiter.api.Test;

/** 사진 상태 판정 ① 흐림: 정비원 화면과 같은 크기로 맞추고, 또렷한 사진이 흐린 사진보다 선명도가 크게 나와야 한다. */
class PhotoQualityTest {

    @Test
    void 긴_변을_1600으로_줄이고_비율은_그대로() {
        // 시험 사진 001번 크기
        BufferedImage shrunk = PhotoQuality.shrink(new BufferedImage(1806, 1348, BufferedImage.TYPE_INT_RGB));
        assertThat(shrunk.getWidth()).isEqualTo(1600);
        assertThat(shrunk.getHeight()).isEqualTo(1194);

        // 세로가 긴 사진(086번)은 세로가 1600
        BufferedImage tall = PhotoQuality.shrink(new BufferedImage(1326, 1786, BufferedImage.TYPE_INT_RGB));
        assertThat(tall.getHeight()).isEqualTo(1600);
        assertThat(tall.getWidth()).isEqualTo(1188);
    }

    @Test
    void 이미_작은_사진은_키우지_않는다() {
        BufferedImage small = new BufferedImage(1200, 900, BufferedImage.TYPE_INT_RGB);
        assertThat(PhotoQuality.shrink(small)).isSameAs(small);
    }

    @Test
    void 한_번_더_읽을_사진은_크면_1600으로_줄이고_작으면_2400으로_키운다() throws Exception {
        assertThat(otherSize(2400, 1800)).isEqualTo("1600x1200");
        assertThat(otherSize(768, 1024)).isEqualTo("1800x2400");
        assertThat(PhotoQuality.otherSize("사진이 아님".getBytes())).isNull();
    }

    private static String otherSize(int width, int height) throws Exception {
        java.io.ByteArrayOutputStream jpeg = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), "jpg", jpeg);
        BufferedImage other = javax.imageio.ImageIO.read(
                new java.io.ByteArrayInputStream(PhotoQuality.otherSize(jpeg.toByteArray())));
        return other.getWidth() + "x" + other.getHeight();
    }

    @Test
    void 또렷한_글자가_흐린_글자보다_선명도가_크다() {
        BufferedImage sharp = text(false);
        BufferedImage blurred = text(true);
        assertThat(PhotoQuality.sharpness(sharp)).isGreaterThan(PhotoQuality.sharpness(blurred) * 3);
    }

    private static final PhotoQuality.Thresholds RULE = new PhotoQuality.Thresholds(50, 35, 800);

    @Test
    void 선명도가_기준보다_작으면_흐림_같으면_통과() {
        assertThat(judge(35.0, 160, 1600)).isEqualTo(PhotoQuality.Problem.BLURRY);
        assertThat(judge(49.9, 160, 1600)).isEqualTo(PhotoQuality.Problem.BLURRY);
        // 기준과 같으면 흐림이 아님(읽기로 넘어감)
        assertThat(judge(50.0, 160, 1600)).isNull();
        assertThat(judge(75.9, 160, 1600)).isNull();
    }

    @Test
    void 밝기가_기준보다_작으면_어두움() {
        assertThat(judge(180, 34.9, 1600)).isEqualTo(PhotoQuality.Problem.DARK);
        assertThat(judge(180, 35, 1600)).isNull();
        // 시험 사진 120장 중 가장 어두운 그림자 사진(122.2)은 통과
        assertThat(judge(180, 122.2, 1600)).isNull();
    }

    @Test
    void 긴_변이_기준보다_작으면_작은_사진() {
        assertThat(judge(180, 160, 799)).isEqualTo(PhotoQuality.Problem.SMALL);
        assertThat(judge(180, 160, 800)).isNull();
    }

    @Test
    void 여러_기준에_걸리면_작은_사진_어두움_흐림_순서로_하나만() {
        assertThat(judge(10, 20, 500)).isEqualTo(PhotoQuality.Problem.SMALL);
        assertThat(judge(10, 20, 1600)).isEqualTo(PhotoQuality.Problem.DARK);
    }

    @Test
    void 잰_값_밝기는_흑백_평균_긴_변은_올라온_사진_그대로() {
        BufferedImage gray = new BufferedImage(900, 600, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = gray.createGraphics();
        g.setColor(new Color(100, 100, 100));
        g.fillRect(0, 0, 900, 600);
        g.dispose();
        PhotoQuality.Measure m = PhotoQuality.measure(gray);
        assertThat(m.brightness()).isCloseTo(100.0, org.assertj.core.data.Offset.offset(0.5));
        assertThat(m.longSide()).isEqualTo(900);
        assertThat(m.sharpness()).isZero();
    }

    private static PhotoQuality.Problem judge(double sharpness, double brightness, int longSide) {
        return PhotoQuality.judge(new PhotoQuality.Measure(sharpness, brightness, longSide), RULE);
    }

    @Test
    void 아무것도_없는_빈_종이는_선명도_0() {
        BufferedImage blank = new BufferedImage(400, 300, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = blank.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 400, 300);
        g.dispose();
        assertThat(PhotoQuality.sharpness(blank)).isZero();
    }

    /** 흰 종이에 검은 글자. blur면 주변 5×5칸 평균으로 번지게 한다(초점이 안 맞은 사진 흉내) */
    private static BufferedImage text(boolean blur) {
        BufferedImage img = new BufferedImage(400, 300, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 400, 300);
        g.setColor(Color.BLACK);
        g.setFont(g.getFont().deriveFont(28f));
        g.drawString("BRAKE PAD 4 48000", 20, 80);
        g.drawString("OIL FILTER 2 18000", 20, 160);
        g.dispose();
        return blur ? boxBlur(img, 2) : img;
    }

    private static BufferedImage boxBlur(BufferedImage src, int r) {
        int w = src.getWidth();
        int h = src.getHeight();
        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int sum = 0;
                int n = 0;
                for (int dy = -r; dy <= r; dy++) {
                    for (int dx = -r; dx <= r; dx++) {
                        int yy = Math.min(h - 1, Math.max(0, y + dy));
                        int xx = Math.min(w - 1, Math.max(0, x + dx));
                        sum += src.getRGB(xx, yy) & 0xFF;
                        n++;
                    }
                }
                int v = sum / n;
                out.setRGB(x, y, (v << 16) | (v << 8) | v);
            }
        }
        return out;
    }

    @Test
    void AI에는_긴_변_1600으로_줄여_보내고_작은_사진은_그대로_보낸다() throws Exception {
        byte[] shrunk = PhotoQuality.shrinkJpeg(jpeg(1800, 2400));
        java.awt.image.BufferedImage photo = javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(shrunk));
        assertThat(photo.getWidth()).isEqualTo(1200);
        assertThat(photo.getHeight()).isEqualTo(1600);
        byte[] small = jpeg(768, 1024);
        assertThat(PhotoQuality.shrinkJpeg(small)).isSameAs(small);
        byte[] notPhoto = {1, 2, 3};
        assertThat(PhotoQuality.shrinkJpeg(notPhoto)).isSameAs(notPhoto);
    }

    private static byte[] jpeg(int width, int height) throws Exception {
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(width, height,
                java.awt.image.BufferedImage.TYPE_INT_RGB), "jpeg", out);
        return out.toByteArray();
    }
}
