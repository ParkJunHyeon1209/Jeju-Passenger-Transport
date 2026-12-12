package com.jeju.inventory.document;

import com.jeju.inventory.common.LabeledCode;

/** 판독 진행 상태(M-02): 대기 / 판독 중 / 완료 / 실패. */
public enum ReadStatus implements LabeledCode {
    WAITING("대기"),
    READING("판독 중"),
    DONE("완료"),
    FAILED("실패");

    private final String label;

    ReadStatus(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }
}
