package com.jeju.inventory.reading;

import com.jeju.inventory.common.LabeledCode;

/** 판독 모드. 시뮬레이션은 AI 없이 고정 판독 결과로 전체 흐름을 시험한다(PRD 7장 다 운영 도구). */
public enum ReadMode implements LabeledCode {
    AI("AI"),
    SIMULATION("시뮬레이션");

    private final String label;

    ReadMode(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }
}
