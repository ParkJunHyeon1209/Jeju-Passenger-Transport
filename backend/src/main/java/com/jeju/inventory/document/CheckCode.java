package com.jeju.inventory.document;

import com.jeju.inventory.common.LabeledCode;

/**
 * 관리팀 확인 항목(PRD 7장 마 2). blocking=true는 승인을 막고, false는 경고만 한다.
 * 기준값(11%, 30일)은 설정값이며 판단 근거는 상세 화면에 함께 내려준다.
 */
public enum CheckCode implements LabeledCode {
    // 문서 단위
    NOT_READ("판독 전", true),
    NO_ITEMS("판독 결과 없음", true),
    READ_FAILED("판독 실패", true),
    DIRECTION_MISMATCH("구분 오류", true),
    // 줄 단위
    UNREGISTERED_NAME("미등록 품명", true),
    CANDIDATE_REQUIRED("후보 선택 필요", true),
    VEHICLE_UNKNOWN("차량 미확인", true),
    NO_TYPE_CODE("차종 코드 없음", true),
    CODE_MISSING("표준코드 없음", true),
    QUANTITY_MISSING("수량 누락", true),
    PRICE_MISSING("단가 누락", true),
    /** SET로 관리하거나(DB v4.2) 용량 환산을 하는(DB v4.3) 부품인데 서류만 보고 단위를 모름. 관리팀이 단위를 고른 뒤 승인한다 */
    UNIT_CHECK_REQUIRED("단위 확인 필요", true),
    // 경고만
    PRICE_DEVIATION("단가 오차", false),
    DATE_CHECK("일자 확인", false),
    /** 서류에 연도가 없어 서버가 등록일을 보고 붙임(12/3 → 2026-12-03). 사진의 날짜와 대조할 것. */
    YEAR_FILLED("연도 보완", false),
    VENDOR_UNREGISTERED("거래처 미등록", false),
    /** 끝 4자리는 같지만 앞부분이 다르게 읽힘(80바3114 → 79아3114). 맞는 차량인지 사진과 대조할 것. */
    PLATE_LAST_DIGITS("차량번호 끝 4자리만 일치", false),
    /** 줄 단위. 수량을 OCR이 못 읽어 AI가 사진에서 읽은 값만 있음. 사진과 대조할 것(2026-12-29) */
    QUANTITY_CHECK("수량 확인", false),
    /** 줄 단위. 읽은 품명이 등록된 이름과 아주 비슷해 그 이름으로 고침(챙바 → 챔바). 사진과 대조할 것(2026-12-29) */
    NAME_CHECK("품명 확인", false),
    MECHANIC_UNCONFIRMED("정비원 미확인", false);

    private final String label;
    private final boolean blocking;

    CheckCode(String label, boolean blocking) {
        this.label = label;
        this.blocking = blocking;
    }

    @Override
    public String label() {
        return label;
    }

    public boolean blocking() {
        return blocking;
    }
}
