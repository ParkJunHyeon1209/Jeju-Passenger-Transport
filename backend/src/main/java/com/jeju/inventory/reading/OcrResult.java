package com.jeju.inventory.reading;

import java.util.List;
import java.util.Map;

/**
 * OCR이 사진에서 읽은 글자(구글 Vision, GoogleVisionOcrClient). 판독 엔진의 다시 찍기 판정·AI 칸 나누기·OCR 글자 맞추기가 이 모양을 쓴다.
 * 예전 OCR 서버(PaddleOCR)와 같은 모양이라 판독 로그(ai_raw)의 "OCR" 칸도 그때와 같다. PaddleOCR은 2026-12-21부터 쓰지 않는다.
 *
 * @param tableLines 표의 세로선을 1로 읽은 자리와 처리(TableLine). 판독 로그에 남긴다
 * @param avgScore 줄마다 자신감(0~1)의 평균. 낮으면 사진을 알아보기 어렵다는 뜻
 */
public record OcrResult(double seconds, List<Integer> size, double avgScore, List<Line> lines,
                        List<Map<String, Object>> tableLines) {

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
