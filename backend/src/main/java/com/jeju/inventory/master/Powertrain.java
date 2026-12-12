package com.jeju.inventory.master;

import com.jeju.inventory.common.LabeledCode;

/** 동력원. 표준코드의 적용 자리에서는 EV(전기버스)·IC(일반·디젤버스)로 쓰인다. */
public enum Powertrain implements LabeledCode {
    ELECTRIC("전기"),
    DIESEL("디젤");

    private final String label;

    Powertrain(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }
}
