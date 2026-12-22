package com.jeju.inventory.user;

import com.jeju.inventory.common.LabeledCode;

/**
 * 역할(PRD 2장 나, R-02). 서버 관리자는 관리팀이 하는 일을 모두 하고, AI 연결 설정·서버 상태·재고 조정을 더 맡는다.
 * 관리팀이면 되는지는 ADMIN과 비교하지 말고 isManager()로 본다(서버 관리자가 빠지지 않게).
 */
public enum Role implements LabeledCode {
    MECHANIC("정비원"),
    ADMIN("관리팀"),
    SERVER_ADMIN("서버 관리자");

    private final String label;

    Role(String label) {
        this.label = label;
    }

    /** 관리팀 화면과 기능을 쓰는 역할인지(관리팀·서버 관리자). */
    public boolean isManager() {
        return this != MECHANIC;
    }

    @Override
    public String label() {
        return label;
    }
}
