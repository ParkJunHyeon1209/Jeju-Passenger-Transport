package com.jeju.inventory.reading;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * 판독 결과(AI 응답 JSON을 옮긴 값). 판독상태가 실패이거나 품목이 없으면 문서는 판독 실패가 된다.
 *
 * @param raw AI(또는 시뮬레이션)가 돌려준 원문. 판독 로그에 남긴다
 */
public record ReadResult(String docType, String vendor, String plate, LocalDate date, Outcome outcome,
                         String failReason, List<Line> lines, String raw) {

    /** 판독상태: 성공 | 일부 | 실패. */
    public enum Outcome { SUCCESS, PARTIAL, FAILED }

    public record Line(String rawName, String rawPartNo, BigDecimal quantity, BigDecimal unitPrice) {
    }

    public boolean failed() {
        return outcome == Outcome.FAILED || lines.isEmpty();
    }
}
