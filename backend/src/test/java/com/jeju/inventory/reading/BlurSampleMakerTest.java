package com.jeju.inventory.reading;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;

/**
 * 흐림 기준선 근처 사진 만들기. 시험 사진 120장에는 선명도 35~75.9 사이 사진이 없어서,
 * 정상 사진을 일부러 조금씩 흐리게 해 원하는 선명도(예: 45, 65)의 사진을 만든다. 눈으로 보고, 나중에 OCR에도 넣어 본다.
 *
 * <p>평소 시험에서는 돌지 않는다. 사진 폴더(photos.dir), 원본 파일(blur.sources), 목표 선명도(blur.targets)를 줄 때만 돈다.
 * 만든 사진은 backend/target/blur-samples/ 에 정비원 화면이 올리는 모양(1600px, JPEG 85%) 그대로 저장한다.
 *
 * <p>주의: 컴퓨터로 번지게 한 흐림이라 실제 카메라의 초점 흐림·손떨림과 똑같지는 않다.
 */
@EnabledIfSystemProperty(named = "blur.targets", matches = ".+")
class BlurSampleMakerTest {

    /** 흐림 기준(관리자 설정 photo.blur_min과 같은 뜻). 다른 값으로 보려면 -Dblur.min=60 */
    private static final int BLUR_MIN = Integer.getInteger("blur.min", 5);

    @Test
    void 목표_선명도의_흐린_사진을_만든다() throws Exception {
        Path dir = Path.of(System.getProperty("photos.dir"));
        String[] sources = System.getProperty("blur.sources").split(",");
        double[] targets = Arrays.stream(System.getProperty("blur.targets").split(","))
                .mapToDouble(s -> Double.parseDouble(s.trim())).toArray();
        Path out = Path.of("target", "blur-samples");
        Files.createDirectories(out);

        for (String source : sources) {
            String name = source.trim();
            BufferedImage uploaded = PhotoQualitySurveyTest.asUploaded(ImageIO.read(dir.resolve(name).toFile()));
            System.out.printf("%n%s 원본 선명도 %.1f%n", name, PhotoQuality.sharpness(uploaded));
            for (double target : targets) {
                byte[] jpeg = blurTo(uploaded, target);
                double actual = PhotoQuality.sharpness(ImageIO.read(new ByteArrayInputStream(jpeg)));
                String file = name.replace(".jpg", "") + String.format("_선명도%.0f.jpg", actual);
                Files.write(out.resolve(file), jpeg);
                System.out.printf("  목표 %.0f → 실제 %.1f (%s) : %s%n", target, actual,
                        actual < BLUR_MIN ? "흐림" : "통과", out.resolve(file).toAbsolutePath());
            }
        }
    }

    /** 번짐 정도(sigma)를 반씩 좁혀 가며 찾아, 저장한 JPEG의 선명도가 목표에 가장 가까운 것을 돌려준다 */
    private static byte[] blurTo(BufferedImage img, double target) throws Exception {
        double lo = 0;
        double hi = 8;
        byte[] best = null;
        double bestGap = Double.MAX_VALUE;
        for (int i = 0; i < 14; i++) {
            double sigma = (lo + hi) / 2;
            byte[] jpeg = PhotoQualitySurveyTest.jpeg85(gaussianBlur(img, sigma));
            double s = PhotoQuality.sharpness(ImageIO.read(new ByteArrayInputStream(jpeg)));
            if (Math.abs(s - target) < bestGap) {
                bestGap = Math.abs(s - target);
                best = jpeg;
            }
            // 더 번지게 할수록 선명도가 내려간다
            if (s > target) {
                lo = sigma;
            } else {
                hi = sigma;
            }
        }
        return best;
    }

    /** 가우스 흐림: 칸마다 가까운 칸일수록 크게, 먼 칸일수록 작게 섞는다(초점이 안 맞은 사진 흉내). 가로·세로 두 번에 나눠 계산 */
    static BufferedImage gaussianBlur(BufferedImage src, double sigma) {
        if (sigma < 0.05) {
            return src;
        }
        int r = (int) Math.ceil(sigma * 3);
        double[] k = new double[2 * r + 1];
        double sum = 0;
        for (int i = -r; i <= r; i++) {
            k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
            sum += k[i + r];
        }
        for (int i = 0; i < k.length; i++) {
            k[i] /= sum;
        }
        int w = src.getWidth();
        int h = src.getHeight();
        int[] in = src.getRGB(0, 0, w, h, null, 0, w);
        int[] mid = pass(in, w, h, k, r, true);
        int[] res = pass(mid, w, h, k, r, false);
        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        out.setRGB(0, 0, w, h, res, 0, w);
        return out;
    }

    private static int[] pass(int[] in, int w, int h, double[] k, int r, boolean horizontal) {
        int[] out = new int[in.length];
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                double rs = 0;
                double gs = 0;
                double bs = 0;
                for (int i = -r; i <= r; i++) {
                    int xx = horizontal ? Math.min(w - 1, Math.max(0, x + i)) : x;
                    int yy = horizontal ? y : Math.min(h - 1, Math.max(0, y + i));
                    int p = in[yy * w + xx];
                    double kv = k[i + r];
                    rs += ((p >> 16) & 0xFF) * kv;
                    gs += ((p >> 8) & 0xFF) * kv;
                    bs += (p & 0xFF) * kv;
                }
                out[y * w + x] = ((int) Math.round(rs) << 16) | ((int) Math.round(gs) << 8) | (int) Math.round(bs);
            }
        }
        return out;
    }
}
