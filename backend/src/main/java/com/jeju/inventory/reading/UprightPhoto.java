package com.jeju.inventory.reading;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import javax.imageio.ImageIO;

/**
 * 원본 사진을 사람이 보는 방향으로 세워서 연다(2026-12-29).
 * 휴대폰은 사진을 눕혀 저장하고 "돌려서 보라"는 방향 값(EXIF Orientation)만 붙인다. 화면이 줄인 사진은 이미 세워져 있지만
 * 자바는 이 값을 보지 않아, 그대로 열면 줄인 사진에서 찾은 칸 자리와 원본의 자리가 어긋난다.
 */
final class UprightPhoto {

    private UprightPhoto() {
    }

    /** @return 세운 사진. 자바가 열지 못하는 형식(HEIC 등)이면 null */
    static BufferedImage read(byte[] file) throws IOException {
        BufferedImage photo = ImageIO.read(new ByteArrayInputStream(file));
        return photo == null ? null : turn(photo, orientation(file));
    }

    /** 방향 값 1~8. 1이면 그대로다 */
    private static BufferedImage turn(BufferedImage src, int orientation) {
        if (orientation == 1) {
            return src;
        }
        int w = src.getWidth(), h = src.getHeight();
        boolean sideways = orientation >= 5;
        BufferedImage out = new BufferedImage(sideways ? h : w, sideways ? w : h, BufferedImage.TYPE_INT_RGB);
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int rgb = src.getRGB(x, y);
                switch (orientation) {
                    case 2 -> out.setRGB(w - 1 - x, y, rgb);
                    case 3 -> out.setRGB(w - 1 - x, h - 1 - y, rgb);
                    case 4 -> out.setRGB(x, h - 1 - y, rgb);
                    case 5 -> out.setRGB(y, x, rgb);
                    case 6 -> out.setRGB(h - 1 - y, x, rgb);
                    case 7 -> out.setRGB(h - 1 - y, w - 1 - x, rgb);
                    default -> out.setRGB(y, w - 1 - x, rgb);
                }
            }
        }
        return out;
    }

    /** JPEG 앞부분(APP1 Exif)에서 방향 값(태그 0x0112)을 찾는다. 없거나 모양이 다르면 1 */
    static int orientation(byte[] f) {
        int at = 2;
        while (at + 4 <= f.length && u8(f, 0) == 0xFF && u8(f, 1) == 0xD8 && u8(f, at) == 0xFF) {
            int marker = u8(f, at + 1), size = u8(f, at + 2) << 8 | u8(f, at + 3);
            if (marker == 0xDA) {
                break; // 여기부터는 사진 내용이다
            }
            int tiff = at + 10;
            if (marker == 0xE1 && size > 16 && tiff + 8 <= f.length && f[at + 4] == 'E' && f[at + 5] == 'x'
                    && f[at + 6] == 'i' && f[at + 7] == 'f') {
                return inTiff(f, tiff, Math.min(f.length, at + 2 + size));
            }
            at += 2 + size;
        }
        return 1;
    }

    private static int inTiff(byte[] f, int tiff, int end) {
        boolean little = f[tiff] == 'I';
        long first = tiff + number(f, tiff + 4, 4, little);
        if (first + 2 > end) {
            return 1;
        }
        int entries = (int) number(f, (int) first, 2, little);
        for (int i = 0; i < entries; i++) {
            int entry = (int) first + 2 + i * 12;
            if (entry + 12 > end) {
                break;
            }
            if (number(f, entry, 2, little) == 0x0112) {
                int value = (int) number(f, entry + 8, 2, little);
                return value >= 1 && value <= 8 ? value : 1;
            }
        }
        return 1;
    }

    private static long number(byte[] f, int at, int bytes, boolean little) {
        long n = 0;
        for (int i = 0; i < bytes; i++) {
            n = n << 8 | u8(f, little ? at + bytes - 1 - i : at + i);
        }
        return n;
    }

    private static int u8(byte[] f, int at) {
        return f[at] & 0xFF;
    }
}
