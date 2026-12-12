package com.jeju.inventory.document;

import com.jeju.inventory.common.LabeledCode;

/** 정비원이 반려 문서를 처리한 방법(M-08). 아직 처리하지 않았으면 값이 없다. */
public enum RejectResolution implements LabeledCode {
    RESHOT("다시 촬영"),
    WITHDRAWN("등록 취소");

    private final String label;

    RejectResolution(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }
}
