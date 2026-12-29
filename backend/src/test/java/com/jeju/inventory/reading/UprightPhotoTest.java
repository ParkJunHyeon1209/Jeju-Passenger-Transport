package com.jeju.inventory.reading;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** 휴대폰 원본의 방향 값(EXIF) 맞추기. 실제 입고 손글씨 사진 5장이 모두 6이었다(2026-12-29) */
class UprightPhotoTest {

    /** 왼쪽 위만 검은 가로 120·세로 80 사진에 방향 값을 붙였을 때, 세운 뒤 검은 곳이 오는 자리 */
    @ParameterizedTest
    @CsvSource({"1,120,80,왼쪽,위", "2,120,80,오른쪽,위", "3,120,80,오른쪽,아래", "4,120,80,왼쪽,아래",
            "5,80,120,왼쪽,위", "6,80,120,오른쪽,위", "7,80,120,오른쪽,아래", "8,80,120,왼쪽,아래"})
    void 방향_값대로_세운다(int orientation, int width, int height, String side, String end) throws IOException {
        for (boolean little : new boolean[]{true, false}) {
            BufferedImage up = UprightPhoto.read(withOrientation(jpeg(), orientation, little));
            assertThat(up.getWidth()).isEqualTo(width);
            assertThat(up.getHeight()).isEqualTo(height);
            int x = side.equals("왼쪽") ? 8 : width - 9, y = end.equals("위") ? 8 : height - 9;
            assertThat(up.getRGB(x, y) & 0xFF).as("검은 귀퉁이").isLessThan(60);
            assertThat(up.getRGB(width - 1 - x, height - 1 - y) & 0xFF).as("맞은편 귀퉁이").isGreaterThan(200);
        }
    }

    @Test
    void 방향_값이_없거나_깨졌으면_그대로_연다() throws IOException {
        assertThat(UprightPhoto.read(jpeg()).getWidth()).isEqualTo(120);
        assertThat(UprightPhoto.orientation(withOrientation(jpeg(), 9, true))).isEqualTo(1);
        assertThat(UprightPhoto.orientation(new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF})).isEqualTo(1);
        assertThat(UprightPhoto.read(new byte[]{1, 2, 3})).isNull();
    }

    private static byte[] jpeg() throws IOException {
        BufferedImage photo = new BufferedImage(120, 80, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = photo.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 120, 80);
        g.setColor(Color.BLACK);
        g.fillRect(0, 0, 32, 32);
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(photo, "jpg", out);
        return out.toByteArray();
    }

    private static byte[] withOrientation(byte[] jpeg, int value, boolean little) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(jpeg, 0, 2);
        int[] head = {0xFF, 0xE1, 0, 34, 'E', 'x', 'i', 'f', 0, 0};
        int[] tiff = little
                ? new int[]{'I', 'I', 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, value, 0, 0, 0, 0, 0, 0, 0}
                : new int[]{'M', 'M', 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, value, 0, 0, 0, 0, 0, 0};
        for (int[] part : new int[][]{head, tiff}) {
            for (int b : part) {
                out.write(b);
            }
        }
        out.write(jpeg, 2, jpeg.length - 2);
        return out.toByteArray();
    }
}
