package com.jeju.inventory.reading;

import java.math.BigDecimal;
import java.util.List;

/**
 * 판독 결과(AI 응답 JSON을 옮긴 값). 판독상태가 실패이거나 품목이 없으면 문서는 판독 실패가 된다.
 *
 * @param rawDate 서류에 적힌 일자 글자 그대로("12/3"). 날짜로 바꾸고 연도를 붙이는 일은 문서에 반영할 때 한다(등록일이 필요해서)
 * @param raw AI(또는 시뮬레이션)가 돌려준 원문. 판독 로그에 남긴다
 * @param retakeReason 사진 상태 때문에 읽지 않고 다시 찍게 할 때의 사유 문장(정비원 화면에 그대로 보임). 아니면 null
 */
public record ReadResult(String docType, String vendor, String plate, String rawDate, Outcome outcome,
                         String failReason, List<Line> lines, String raw, String retakeReason) {

    /** 사진 상태 판정에 걸려 읽지 않은 결과. raw에는 판정 근거(잰 숫자와 그때 기준)를 남긴다 */
    public static ReadResult retake(String reason, String raw) {
        return new ReadResult(null, null, null, null, Outcome.FAILED, reason, List.of(), raw, reason);
    }

    public boolean retake() {
        return retakeReason != null;
    }

    /** 판독상태: 성공 | 일부 | 실패. */
    public enum Outcome { SUCCESS, PARTIAL, FAILED }

    /**
     * @param amount 줄 금액(수량×단가) 칸에 적힌 숫자. 단가 칸 없이 금액만 적힌 영수증에서 단가를 계산하는 데만 쓰고
     *               문서에는 저장하지 않는다(UnitPriceFromAmount, 2026-12-18)
     */
    public record Line(String rawName, String rawPartNo, BigDecimal quantity, BigDecimal unitPrice, BigDecimal amount) {

        /** 금액 칸이 없는 결과(시뮬레이션 예시·시드 문서) */
        public Line(String rawName, String rawPartNo, BigDecimal quantity, BigDecimal unitPrice) {
            this(rawName, rawPartNo, quantity, unitPrice, null);
        }
    }

    public boolean failed() {
        return outcome == Outcome.FAILED || lines.isEmpty();
    }
}
