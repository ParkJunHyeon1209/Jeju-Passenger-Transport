package com.jeju.inventory.resolve;

import com.jeju.inventory.common.LabeledCode;
import java.util.EnumSet;
import java.util.Set;

/**
 * 매핑방법: 문서품목의 표준코드를 어떻게 정했는지(PRD 7장 라 매핑방법 값 12가지).
 * needsCheck=true 인 값은 관리팀 확인 항목이며 승인을 막는다.
 */
public enum MappingMethod implements LabeledCode {
    PART_NO_MATCH("품번 일치", false),
    REGISTERED_MATCH("등록 표기 일치", false),
    REGISTERED_WITH_VEHICLE("등록 표기 + 차종", false),
    AI_APPROVED("AI 추천 승인", false),
    MANAGER_SELECTED("관리팀 선택", false),
    CANDIDATE_REQUIRED("후보 선택 필요", true),
    AI_RECOMMENDED("AI 추천", true),
    NO_RECOMMENDATION("추천 없음", true),
    UNREGISTERED("미등록", true),
    VEHICLE_UNKNOWN("차량 미확인", true),
    NO_TYPE_CODE("차종 코드 없음", true),
    READ_FAILED("판독 실패", true);

    /** 차량번호를 바꾸면 부품종류는 두고 코드만 다시 정하는 줄(PRD 7장 라 4). 품번 일치·관리팀 선택은 그대로 둔다. */
    public static final Set<MappingMethod> RERESOLVE_ON_VEHICLE_CHANGE = EnumSet.of(
            REGISTERED_MATCH, REGISTERED_WITH_VEHICLE, CANDIDATE_REQUIRED, VEHICLE_UNKNOWN, NO_TYPE_CODE, AI_APPROVED);

    /** 원문 품명이 부품종류에 연결되지 않은 상태(승인을 막는 "미등록 품명"). */
    public static final Set<MappingMethod> UNREGISTERED_NAME = EnumSet.of(UNREGISTERED, AI_RECOMMENDED,
            NO_RECOMMENDATION);

    private final String label;
    private final boolean needsCheck;

    MappingMethod(String label, boolean needsCheck) {
        this.label = label;
        this.needsCheck = needsCheck;
    }

    @Override
    public String label() {
        return label;
    }

    public boolean needsCheck() {
        return needsCheck;
    }
}
