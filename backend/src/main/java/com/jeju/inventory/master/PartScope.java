package com.jeju.inventory.master;

import com.jeju.inventory.common.LabeledCode;

/** 표준코드의 적용범위(PRD 7장 라 1). 빈칸은 조건 없음. */
public enum PartScope implements LabeledCode {
    ALL("공통"),
    POWERTRAIN("동력원"),
    TYPE("차종"),
    TYPE_YEAR("차종+연식");

    private final String label;

    PartScope(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }
}
