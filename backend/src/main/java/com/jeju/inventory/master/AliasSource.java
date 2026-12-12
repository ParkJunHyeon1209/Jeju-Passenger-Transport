package com.jeju.inventory.master;

import com.jeju.inventory.common.LabeledCode;

/** 별칭 등록구분: 초기(가상 데이터·기존 기록 정리) / 운영(관리팀이 검토 중 "기억"하거나 AI 추천을 승인). */
public enum AliasSource implements LabeledCode {
    INITIAL("초기"),
    OPERATION("운영");

    private final String label;

    AliasSource(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }
}
