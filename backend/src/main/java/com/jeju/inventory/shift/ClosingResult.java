package com.jeju.inventory.shift;

import com.jeju.inventory.common.LabeledCode;

/**
 * 근무조 마감 결과. 정비원이 앞의 둘 가운데 하나를 남긴다(M-03).
 * 뒤의 둘은 관리팀이 넣던 값인데 PRD v0.17에서 없어져 새로 만들지 않는다. 예전 기록을 읽을 수 있게 이름만 남긴다.
 */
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
