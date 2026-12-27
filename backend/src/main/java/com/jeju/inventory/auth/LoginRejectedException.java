package com.jeju.inventory.auth;

import com.jeju.inventory.common.ApiException;
import lombok.Getter;
import org.springframework.http.HttpStatus;

/**
 * 이메일이나 비밀번호가 맞지 않아 거절한 로그인. 밖으로는 이유가 무엇이든 번호·코드·문구가 똑같다.
 * 셋 중 하나라도 다르면 그 이메일이 등록되어 있는지 남이 알아낼 수 있다(로그인 화면이 공개 주소에 있다).
 * 진짜 이유는 reason에 담아 접속기록에만 남긴다. 서버 관리자는 거기서 구분한다.
 */
@Getter
public class LoginRejectedException extends ApiException {

    private final LoginEvent reason;

    /** maxFailures는 잠그는 기준 횟수(설정값). 지금 몇 번 틀렸는지와 달리 누구에게나 같아서 알려 줘도 된다. */
    public LoginRejectedException(LoginEvent reason, int maxFailures) {
        super(HttpStatus.UNAUTHORIZED, "LOGIN_FAILED",
                "이메일 또는 비밀번호가 맞지 않습니다. " + maxFailures + "번 틀리면 계정이 잠깁니다.");
        this.reason = reason;
    }
}
