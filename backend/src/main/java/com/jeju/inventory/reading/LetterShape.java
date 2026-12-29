package com.jeju.inventory.reading;

import java.awt.image.BufferedImage;
import java.util.ArrayDeque;
import java.util.List;

/**
 * 품번의 D와 0을 사진의 글자 모양으로 가른다(2026-12-29). 구글은 59550-8D800의 D를 자주 0으로 읽는다.
 * D는 왼쪽 두 귀퉁이가 꽉 차고 오른쪽 두 귀퉁이가 둥글다. 0은 네 귀퉁이가 모두 둥글어 왼쪽과 오른쪽의 차이가 작다.
 * 품번 7번째 글자에서만 쓴다: 진짜 D 22개는 모두 0.24 이상이었지만, 다른 자리의 진짜 0은 옆 글자와 붙어 열에 하나가 0.2를 넘었다.
 */
final class LetterShape {

    private static final double D_SHAPE = 0.2;
    /** 잰 값이 이만큼은 있어야 믿는다 */
    private static final int MEASURED = 3;

    private LetterShape() {
    }

    static boolean isD(List<Double> shapes) {
        return shapes.size() >= MEASURED && shapes.stream().sorted().toList().get(shapes.size() / 2) >= D_SHAPE;
    }

    /** 칸 하나를 읽은 낱말에서 품번 7번째 글자가 0이면 그 모양. 품번 모양이 아니거나 0이 아니면 null */
    static Double seventh(BufferedImage image, List<OcrResult.Word> words, double scale) {
        List<OcrResult.Symbol> letters = words.stream().flatMap(w -> w.symbols().stream())
                .filter(s -> s.text().matches("[0-9A-Za-z/]")).toList();
        if (letters.size() < 10) {
            return null;
        }
        OcrResult.Symbol s = letters.get(letters.size() - 4);
        if (!"0".equals(s.text()) && !"O".equalsIgnoreCase(s.text())) {
            return null;
        }
        int x1 = Math.max(0, (int) (s.x1() / scale) - 3), y1 = Math.max(0, (int) (s.y1() / scale) - 3);
        int x2 = Math.min(image.getWidth(), (int) (s.x2() / scale) + 3), y2 = Math.min(image.getHeight(), (int) (s.y2() / scale) + 3);
        double v = x2 - x1 < 6 || y2 - y1 < 10 ? Double.NaN : corners(image, x1, y1, x2, y2);
        return Double.isNaN(v) ? null : v;
    }

    static int gray(BufferedImage im, int x, int y) {
        int c = im.getRGB(x, y);
        return ((c >> 16 & 255) * 3 + (c >> 8 & 255) * 6 + (c & 255)) / 10;
    }

    /** 네 귀퉁이에서 획까지의 거리: 오른쪽 두 곳의 합 - 왼쪽 두 곳의 합 */
    private static double corners(BufferedImage im, int x0, int y0, int x1, int y1) {
        int w = x1 - x0, h = y1 - y0;
        int[] count = new int[256];
        for (int y = y0; y < y1; y++) {
            for (int x = x0; x < x1; x++) {
                count[gray(im, x, y)]++;
            }
        }
        int dark = threshold(count);
        boolean[][] ink = new boolean[h][w];
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                ink[y][x] = gray(im, x0 + x, y0 + y) <= dark;
            }
        }
        // 가장 큰 덩어리만 본다. 옆 글자 조각과 표 선을 빼기 위해서다
        int[][] id = new int[h][w];
        int n = 0, letter = 0, most = 0;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (ink[y][x] && id[y][x] == 0) {
                    int size = fill(ink, id, y, x, ++n);
                    if (size > most) {
                        most = size;
                        letter = n;
                    }
                }
            }
        }
        int left = w, right = 0, top = h, bottom = 0;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (letter > 0 && id[y][x] == letter) {
                    left = Math.min(left, x);
                    right = Math.max(right, x);
                    top = Math.min(top, y);
                    bottom = Math.max(bottom, y);
                }
            }
        }
        if (right - left < 5 || bottom - top < 9) {
            return Double.NaN;
        }
        double[] d = {9, 9, 9, 9};
        for (int y = top; y <= bottom; y++) {
            for (int x = left; x <= right; x++) {
                if (id[y][x] == letter) {
                    double u = (x - left) / (double) (right - left), v = (y - top) / (double) (bottom - top);
                    d[0] = Math.min(d[0], u + v);
                    d[1] = Math.min(d[1], 1 - u + v);
                    d[2] = Math.min(d[2], u + 1 - v);
                    d[3] = Math.min(d[3], 1 - u + 1 - v);
                }
            }
        }
        return d[1] + d[3] - d[0] - d[2];
    }

    private static int fill(boolean[][] ink, int[][] id, int y, int x, int n) {
        ArrayDeque<int[]> queue = new ArrayDeque<>();
        queue.add(new int[]{y, x});
        id[y][x] = n;
        int size = 0;
        while (!queue.isEmpty()) {
            int[] p = queue.poll();
            size++;
            for (int a = Math.max(0, p[0] - 1); a <= Math.min(ink.length - 1, p[0] + 1); a++) {
                for (int b = Math.max(0, p[1] - 1); b <= Math.min(ink[0].length - 1, p[1] + 1); b++) {
                    if (ink[a][b] && id[a][b] == 0) {
                        id[a][b] = n;
                        queue.add(new int[]{a, b});
                    }
                }
            }
        }
        return size;
    }

    /** 글자와 종이를 가르는 밝기(오츠 방법) */
    private static int threshold(int[] count) {
        long n = 0, sum = 0;
        for (int i = 0; i < 256; i++) {
            n += count[i];
            sum += (long) i * count[i];
        }
        long w = 0, part = 0;
        double best = -1;
        int at = 127;
        for (int i = 0; i < 256; i++) {
            w += count[i];
            part += (long) i * count[i];
            if (w == 0 || w == n) {
                continue;
            }
            double gap = part / (double) w - (sum - part) / (double) (n - w), v = (double) w * (n - w) * gap * gap;
            if (v > best) {
                best = v;
                at = i;
            }
        }
        return at;
    }
}
