package com.jeju.inventory.common;

/**
 * DB에는 영문 코드로 저장하고 화면에는 한글로 보이는 값 목록(PRD 9장 다, R-25).
 * 한글 이름은 enum 한 곳에서만 정의하고 /api/meta/codes 로 화면에 내려준다.
 */
public interface LabeledCode {

    String name();

    String label();
}
