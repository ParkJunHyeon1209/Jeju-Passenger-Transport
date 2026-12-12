package com.jeju.inventory.document;

import com.jeju.inventory.common.LabeledCode;

/** 구분: 입고(거래명세서·영수증) / 출고(정비일지). */
public enum Direction implements LabeledCode {
    IN("입고"),
    OUT("출고");

    private final String label;

    Direction(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }
}
