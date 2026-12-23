package com.jeju.inventory.auth;

import com.jeju.inventory.common.LabeledCode;

/** 접속기록의 종류. 무엇을 틀렸는지까지만 남기고 입력한 값은 남기지 않는다. */
public enum LoginEvent implements LabeledCode {
    LOGIN("로그인"),
    LOGOUT("로그아웃"),
    IDLE_LOGOUT("오래 쓰지 않아 로그아웃"),
    PASSWORD_WRONG("비밀번호 틀림"),
    PASSWORD_NOT_READY("쓸 수 있는 비밀번호 없음"),
    /** 인증 앱은 2026-12-23에 없어져 아래 둘은 새로 남기지 않는다. 예전 기록을 읽을 수 있게 둔다 */
    OTP_WRONG("인증 앱 번호 틀림"),
    RECOVERY_WRONG("복구 코드 틀림"),
    NOT_REGISTERED("등록되지 않은 이메일"),
    INACTIVE("사용 중지된 계정"),
    LOCKED("잠긴 계정");

    private final String label;

    LoginEvent(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }
}
