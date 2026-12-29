package com.jeju.inventory.audit;

import com.jeju.inventory.common.LabeledCode;

public enum AuditTarget implements LabeledCode {
    DOCUMENT("문서"),
    ITEM("문서품목"),
    ALIAS("별칭"),
    PART("부품"),
    USER("사용자"),
    SHIFT_CLOSING("근무조 마감"),
    VEHICLE("차량"),
    VEHICLE_TYPE("차종"),
    VENDOR("거래처"),
    PART_KIND("부품종류"),
    PART_GROUP("부품군"),
    SYNONYM("줄임말"),
    CANDIDATE("기존 기록"),
    FILE("파일"),
    SETTING("설정");

    private final String label;

    AuditTarget(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }
}
