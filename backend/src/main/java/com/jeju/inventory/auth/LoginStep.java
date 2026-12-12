package com.jeju.inventory.auth;

/** 로그인 응답의 next 값. 화면은 이 값을 보고 다음에 보여 줄 칸을 정한다. */
public enum LoginStep {
    /** 로그인 끝 */
    DONE,
    /** 임시 비밀번호로 들어옴 → 새 비밀번호 정하기 */
    PASSWORD_CHANGE,
    /** 관리팀인데 인증 앱이 아직 없음 → 등록하기 */
    OTP_SETUP,
    /** 관리팀 → 인증 앱의 6자리 번호 넣기 */
    OTP
}
