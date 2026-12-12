package com.jeju.inventory.document;

import com.jeju.inventory.common.LabeledCode;

/**
 * 문서 상태 흐름: 정비원 확인 대기 → 검토 대기 → 확정 또는 반려(PRD 7장 마 3).
 * 반려 문서는 정비원이 다시 촬영하거나 등록 취소할 때까지 반려로 남는다(RejectResolution).
 * 정비원이 취소한 문서는 정비원 취소로 남기고 재고·결산에서 뺀다. 확정 문서만 재고에 반영된다.
 */
public enum DocumentStatus implements LabeledCode {
    MECHANIC_PENDING("정비원 확인 대기"),
    MECHANIC_CANCELLED("정비원 취소"),
    REVIEW_PENDING("검토 대기"),
    CONFIRMED("확정"),
    REJECTED("반려");

    private final String label;

    DocumentStatus(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }
}
