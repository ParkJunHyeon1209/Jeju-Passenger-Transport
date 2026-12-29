package com.jeju.inventory.reading;

import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;

/**
 * 사진 상태 판정. 판독(OCR·VLM)에 보내기 전에 사진이 읽을 만한지 숫자로 잰다: 흐림(선명도), 어두움(밝기), 작은 사진(긴 변).
 * AI가 아니라 계산이라 무료이고, 같은 사진이면 언제나 같은 숫자가 나온다. 기준값은 관리자 설정(photo.*)에 둔다.
 * 옆으로·거꾸로 찍힌 사진은 막지 않는다(OCR이 바로 세워 읽는다, 2026-12-16 시험에서 90·180·270도 모두 읽힘).
 */
public final class PhotoQuality {

    /** 정비원 화면이 올리는 크기(frontend/src/lib/image.ts)와 같게. 크기가 다르면 선명도 숫자가 달라져 기준을 그대로 쓸 수 없다 */
    static final int MAX_SIDE = 1600;
    /** 작은 사진을 한 번 더 읽을 때 키우는 크기. 1024px 메모 5장을 1600~3072px로 읽혀 가장 많이 맞았다(22줄 중 21줄) */
    private static final int LARGE_SIDE = 2400;

    /** 걸린 이유. 다시 찍기 문장은 이유마다 설정(retake.*)에서 고른다 */
    public enum Problem { SMALL, DARK, BLURRY }

    /** 판정 기준(그때 설정값). 판독 로그에 함께 남겨, 나중에 기준이 바뀌어도 그때 왜 막았는지 보이게 한다 */
    public record Thresholds(int blurMin, int darkMin, int minLongSide) {
    }

    /**
     * 잰 값.
     *
     * @param sharpness  선명도(라플라시안 분산, 긴 변 1600px 기준). 작을수록 흐림
     * @param brightness 밝기(흑백 평균 0 검정 ~ 255 흰색). 작을수록 어두움
     * @param longSide   올라온 사진의 긴 변(px). 작을수록 글자가 뭉개짐
     */
    public record Measure(double sharpness, double brightness, int longSide) {
    }

    private PhotoQuality() {
    }

    public static Measure measure(BufferedImage photo) {
        double[][] g = gray(shrink(photo));
        return new Measure(laplacianVariance(g), mean(g), Math.max(photo.getWidth(), photo.getHeight()));
    }

    /**
     * 기준에 걸리면 그 이유, 아니면 null. 작은 사진은 선명도·밝기 숫자도 믿기 어려우니 먼저 보고, 어두움을 흐림보다 먼저 본다
     * (어두우면 경계가 약해져 선명도도 낮게 나오므로, 사진 찍는 사람에게는 "밝은 곳에서"가 맞는 안내다).
     */
    public static Problem judge(Measure m, Thresholds t) {
        if (m.longSide() < t.minLongSide()) {
            return Problem.SMALL;
        }
        if (m.brightness() < t.darkMin()) {
            return Problem.DARK;
        }
        if (m.sharpness() < t.blurMin()) {
            return Problem.BLURRY;
        }
        return null;
    }

    /** 선명도: 긴 변 1600px로 맞춘 뒤 잰 라플라시안 분산. 클수록 또렷하고, 작을수록 흐리다 */
    public static double sharpness(BufferedImage photo) {
        return laplacianVariance(gray(shrink(photo)));
    }

    /** 긴 변을 1600px로 줄인다. 이보다 작은 사진은 키우지 않는다(키우면 흐려지고 정비원 화면과도 달라짐) */
    static BufferedImage shrink(BufferedImage src) {
        double scale = scale(src.getWidth(), src.getHeight());
        // 브라우저 캔버스가 줄일 때 쓰는 방식(쌍선형)과 같게
        return scale == 1.0 ? src : resize(src, scale, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
    }

    private static BufferedImage resize(BufferedImage src, double scale, Object interpolation) {
        int width = (int) Math.round(src.getWidth() * scale);
        int height = (int) Math.round(src.getHeight() * scale);
        BufferedImage out = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = out.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, interpolation);
        g.drawImage(src, 0, 0, width, height, null);
        g.dispose();
        return out;
    }

    /** 긴 변을 1600px로 맞추는 비율. 이미 작으면 1 */
    static double scale(int width, int height) {
        // (double)이 없으면 정수 나눗셈이라 1600/1806 = 0이 되어 사진이 사라진다
        return Math.min(1.0, (double) MAX_SIDE / Math.max(1, Math.max(width, height)));
    }

    /**
     * AI에 보낼 사진. 출고 사진은 글자를 읽는 구글에만 크게(긴 변 2400px) 보내고, 칸만 나누는 AI에는 전처럼 1600px로 줄여 보낸다
     * (2026-12-29). 줄일 필요가 없거나 자바가 열지 못하는 형식이면 받은 사진 그대로 돌려준다
     */
    static byte[] shrinkJpeg(byte[] image) {
        try {
            BufferedImage photo = ImageIO.read(new ByteArrayInputStream(image));
            return photo == null || scale(photo.getWidth(), photo.getHeight()) == 1.0 ? image : jpeg(shrink(photo));
        } catch (IOException e) {
            return image;
        }
    }

    /**
     * 구글에 한 번 더 보낼 다른 크기의 사진(SecondReading). 1600px보다 크면 1600px로 줄이고, 작으면 2400px로 키운다.
     * 자바가 열지 못하는 형식이면 null이고 한 번만 읽는다
     */
    static byte[] otherSize(byte[] image) {
        try {
            BufferedImage photo = ImageIO.read(new ByteArrayInputStream(image));
            if (photo == null) {
                return null;
            }
            if (scale(photo.getWidth(), photo.getHeight()) < 1.0) {
                return jpeg(shrink(photo));
            }
            double up = (double) LARGE_SIDE / Math.max(photo.getWidth(), photo.getHeight());
            return jpeg(resize(photo, up, RenderingHints.VALUE_INTERPOLATION_BICUBIC));
        } catch (IOException e) {
            return null;
        }
    }

    private static byte[] jpeg(BufferedImage photo) throws IOException {
        return jpeg(photo, 0.85f); // 화면이 줄일 때와 같은 품질
    }

    static byte[] jpeg(BufferedImage photo, float quality) throws IOException {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        ImageWriteParam param = writer.getDefaultWriteParam();
        param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
        param.setCompressionQuality(quality);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ImageOutputStream stream = ImageIO.createImageOutputStream(out)) {
            writer.setOutput(stream);
            writer.write(null, new IIOImage(photo, null, null), param);
        } finally {
            writer.dispose();
        }
        return out.toByteArray();
    }

    /** 흑백 밝기(0~255). 흐림은 색이 아니라 밝기 경계로 판단하므로 색을 버린다. 비율은 OpenCV와 같은 0.299·0.587·0.114 */
    static double[][] gray(BufferedImage img) {
        int w = img.getWidth();
        int h = img.getHeight();
        double[][] g = new double[h][w];
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int rgb = img.getRGB(x, y);
                int r = (rgb >> 16) & 0xFF;
                int gr = (rgb >> 8) & 0xFF;
                int b = rgb & 0xFF;
                g[y][x] = 0.299 * r + 0.587 * gr + 0.114 * b;
            }
        }
        return g;
    }

    static double mean(double[][] g) {
        double sum = 0;
        long n = 0;
        for (double[] row : g) {
            for (double v : row) {
                sum += v;
                n++;
            }
        }
        return n == 0 ? 0 : sum / n;
    }

    /**
     * 라플라시안 분산. 칸마다 "위·아래·왼쪽·오른쪽 평균과 얼마나 다른가"를 구하고(경계에서 크게 튐),
     * 그 값들이 얼마나 들쭉날쭉한지(분산)를 낸다. 또렷한 글자는 경계가 칼같아 크게, 흐린 사진은 경계가 번져 작게 나온다.
     */
    static double laplacianVariance(double[][] g) {
        int h = g.length;
        int w = h == 0 ? 0 : g[0].length;
        if (h < 3 || w < 3) {
            return 0;
        }
        double sum = 0;
        double sumSq = 0;
        long n = 0;
        // 가장자리 칸은 이웃이 모자라 뺀다
        for (int y = 1; y < h - 1; y++) {
            for (int x = 1; x < w - 1; x++) {
                double lap = g[y - 1][x] + g[y + 1][x] + g[y][x - 1] + g[y][x + 1] - 4 * g[y][x];
                sum += lap;
                sumSq += lap * lap;
                n++;
            }
        }
        double mean = sum / n;
        return sumSq / n - mean * mean;
    }
}
