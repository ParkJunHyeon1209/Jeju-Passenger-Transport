package com.jeju.inventory.user;

import com.jeju.inventory.common.LabeledCode;

/** 정비원마다 근무조 하나를 사용자 정보에 고정한다(PRD 7장 마 4, R-24). 시작 시각은 설정값. */
public enum ShiftType implements LabeledCode {
    DAY("주간"),
    NIGHT("야간");

    private final String label;

    ShiftType(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }
}
