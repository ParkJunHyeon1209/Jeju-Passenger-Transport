package com.jeju.inventory.reading;

import java.util.Arrays;

/**
 * 구글이 숫자 1로 읽은 자리가 표의 세로선인지 사진에서 본다.
 * 2026-12-28 staging 정비일지 10/16: 수량 칸 왼쪽 선이 1로 읽혀 "1개"가 "11개"가 됐고, 경고 없이 승인할 수 있었다.
 *
 * <p>손글씨 1은 칸 안에서 끝나고, 표 선은 글자 위아래로 계속 이어진다. 그래서 그 자리의 어두운 세로줄을 위아래로 따라가
 * 글자 높이만큼 더 이어지면 표 선으로 본다. 확실하지 않으면 빼지 않는다(적힌 1을 지우면 안 된다).
 * 실제 10/16 서류에서는 구글이 선과 손글씨 1을 한 글자 자리로 묶어 확실하지 않았다(2026-12-29). 그때는 글자를 두고,
 * 뒤에 숫자가 이어진 수량만 믿지 않는다(OcrResult.Line.lineInNumber).
 */
final class TableLine {

    enum Verdict {
        /** 표 선이 아님 */
        NO,
        /** 표 선 위지만 그 자리에 다른 획도 있어 어느 쪽을 읽었는지 알 수 없음 */
        UNSURE,
        /** 표 선 */
        YES
    }

    /** 옆 종이보다 이만큼 어두우면 획으로 본다(0~255) */
    private static final int DARKER = 18;
    /** 옆 종이의 밝기를 재는 거리(px). 선 굵기보다 멀고 옆 글자보다 가깝다 */
    private static final int NEAR = 5;
    private static final int FAR = 8;
    /** 가로선과 만나는 곳처럼 잠깐 안 보여도 이어진 것으로 보는 높이(px) */
    private static final int GAP = 6;

    private TableLine() {
    }

    /** @param gray 사진 밝기 [y][x](PhotoQuality.gray), @param box 글자 위치 [x1, y1, x2, y2] */
    static Verdict judge(double[][] gray, int[] box) {
        int top = Math.max(0, box[1]);
        int bottom = Math.min(gray.length - 1, box[3]);
        int height = bottom - top;
        // 옆으로 누운 글자는 획이 가로라 이 방법으로 볼 수 없다(2026-12-29 staging: 옆으로 찍힌 메모의 일자 2026-10-08)
        if (height < 8 || height < box[2] - box[0]) {
            return Verdict.NO;
        }
        int middle = (top + bottom) / 2;
        for (int x = Math.max(0, box[0]); x <= Math.min(gray[0].length - 1, box[2]); x++) {
            if (!dark(gray, middle, x)) {
                continue;
            }
            int[] line = new int[height + 1];
            Arrays.fill(line, x);
            int up = follow(gray, middle, x, -1, top - height, line, top);
            int down = follow(gray, middle, x, 1, bottom + height, line, top);
            if (up <= top - height && down >= bottom + height) {
                return otherStroke(gray, box, line, top) ? Verdict.UNSURE : Verdict.YES;
            }
        }
        return Verdict.NO;
    }

    /** 세로줄을 한쪽으로 따라가 끊긴 높이를 돌려준다. 사진이 조금 기울 수 있어 한 줄에 1px씩 옆으로 옮겨 간다 */
    private static int follow(double[][] gray, int y, int x, int step, int goal, int[] line, int top) {
        int last = y;
        for (int row = y; row >= 0 && row < gray.length && Math.abs(row - last) <= GAP; row += step) {
            int next = -1;
            for (int cx = Math.max(0, x - 1); cx <= Math.min(gray[0].length - 1, x + 1); cx++) {
                if (dark(gray, row, cx) && (next < 0 || gray[row][cx] < gray[row][next])) {
                    next = cx;
                }
            }
            if (next >= 0) {
                x = next;
                last = row;
            }
            if (row >= top && row < top + line.length) {
                line[row - top] = x;
            }
            if (row == goal) {
                return last == row || Math.abs(row - last) <= GAP ? goal : last;
            }
        }
        return last;
    }

    /** 글자 자리에 표 선 말고 다른 획이 있는지(셋 중 한 줄 넘게 보이면 있다고 본다) */
    private static boolean otherStroke(double[][] gray, int[] box, int[] line, int top) {
        int rows = 0;
        for (int i = 0; i < line.length; i++) {
            for (int x = Math.max(0, box[0]); x <= Math.min(gray[0].length - 1, box[2]); x++) {
                if (Math.abs(x - line[i]) > 3 && dark(gray, top + i, x)) {
                    rows++;
                    break;
                }
            }
        }
        return rows * 3 > line.length;
    }

    private static boolean dark(double[][] gray, int y, int x) {
        return gray[y][x] < Math.max(side(gray, y, x, -1), side(gray, y, x, 1)) - DARKER;
    }

    private static double side(double[][] gray, int y, int x, int step) {
        double sum = 0;
        int n = 0;
        for (int d = NEAR; d <= FAR; d++) {
            int cx = x + step * d;
            if (cx >= 0 && cx < gray[y].length) {
                sum += gray[y][cx];
                n++;
            }
        }
        return n == 0 ? 0 : sum / n;
    }
}
