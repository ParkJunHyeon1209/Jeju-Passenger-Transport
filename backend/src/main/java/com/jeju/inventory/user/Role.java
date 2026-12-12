package com.jeju.inventory.user;

import com.jeju.inventory.common.LabeledCode;

/** 역할은 정비원과 관리팀 두 가지(PRD 2장 나, R-02). 시스템 관리자는 관리팀에 통합. */
public enum Role implements LabeledCode {
    MECHANIC("정비원"),
    ADMIN("관리팀");

    private final String label;

    Role(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }
}
