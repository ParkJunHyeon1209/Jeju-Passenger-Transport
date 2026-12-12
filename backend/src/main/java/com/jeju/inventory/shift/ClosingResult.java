package com.jeju.inventory.shift;

import com.jeju.inventory.common.LabeledCode;

/** 근무조 마감 결과. 앞의 둘은 정비원이, 뒤의 둘은 관리팀이 남긴다(PRD M-07, A-12). */
public enum ClosingResult implements LabeledCode {
    REGISTERED_ALL("출고 등록 다 했음", false),
    NO_USAGE("사용 부품 없음", false),
    DAY_OFF("휴무", true),
    ADMIN_CONFIRMED("관리팀 확인", true);

    private final String label;
    private final boolean byAdmin;

    ClosingResult(String label, boolean byAdmin) {
        this.label = label;
        this.byAdmin = byAdmin;
    }

    @Override
    public String label() {
        return label;
    }

    public boolean byAdmin() {
        return byAdmin;
    }
}
