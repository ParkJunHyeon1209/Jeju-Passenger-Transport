package com.jeju.inventory.reading;

import java.util.List;
import java.util.Map;

/**
 * OCR이 사진에서 읽은 글자(구글 Vision, GoogleVisionOcrClient). 판독 엔진의 다시 찍기 판정·AI 칸 나누기·OCR 글자 맞추기가 이 모양을 쓴다.
 * 예전 OCR 서버(PaddleOCR)와 같은 모양이라 판독 로그(ai_raw)의 "OCR" 칸도 그때와 같다. PaddleOCR은 2026-12-21부터 쓰지 않는다.
 *
 * @param tableLines 표의 세로선을 1로 읽은 자리와 처리(TableLine). 판독 로그에 남긴다
 * @param words 낱말마다의 글자와 네 귀퉁이 자리(기울기까지). 칸만 잘라 다시 읽을 때 쓰고 판독 로그에는 남기지 않는다(CellReading)
 * @param avgScore 줄마다 자신감(0~1)의 평균. 낮으면 사진을 알아보기 어렵다는 뜻
 */
public record OcrResult(double seconds, List<Integer> size, double avgScore, List<Line> lines,
                        List<Map<String, Object>> tableLines, List<Word> words) {

    public OcrResult(double seconds, List<Integer> size, double avgScore, List<Line> lines,
                     List<Map<String, Object>> tableLines) {
        this(seconds, size, avgScore, lines, tableLines, List.of());
    }

    /** 글자 하나와 그 자리 */
    public record Symbol(String text, double x1, double y1, double x2, double y2) {
    }

    /** @param corners 왼쪽 위부터 시계 방향으로 네 귀퉁이 [x, y, x, y, x, y, x, y] */
    public record Word(String text, List<Double> corners, List<Symbol> symbols) {

        double centerX() {
            return (corners.get(0) + corners.get(4)) / 2;
        }

        double centerY() {
            return (corners.get(1) + corners.get(5)) / 2;
        }

        double length() {
            return Math.hypot(corners.get(2) - corners.get(0), corners.get(3) - corners.get(1));
        }

        double height() {
            return Math.hypot(corners.get(6) - corners.get(0), corners.get(7) - corners.get(1));
        }

        double angle() {
            return Math.atan2(corners.get(3) - corners.get(1) + corners.get(5) - corners.get(7),
                    corners.get(2) - corners.get(0) + corners.get(4) - corners.get(6));
        }
    }

    /**
     * 글자 줄 하나. box는 사진 안 위치 [x1, y1, x2, y2]
     *
     * @param lineInNumber 표 선에 걸친 1로 시작해 숫자가 이어지는 줄("11개"). 선까지 숫자로 읽었을 수 있어 수량으로 믿지 않는다
     */
    public record Line(String text, double score, List<Integer> box, boolean lineInNumber) {

        public Line(String text, double score, List<Integer> box) {
            this(text, score, box, false);
        }
    }
}
