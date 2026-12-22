package com.jeju.inventory.auth;

import com.jeju.inventory.user.UserAdminController.UserResponse;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 다른 사람의 로그인을 도와주는 주소. 관리팀은 정비원만, 서버 관리자는 모두 도울 수 있다. 이름·역할 같은 사용자 정보는 /api/users에 있다. */
@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthAdminController {

    private final LoginService loginService;
    private final LoginHistoryService history;

    /** 잠긴 계정 풀기. 관리팀이 본인인지 확인한 뒤 누른다. */
    @PostMapping("/unlock/{userId}")
    public UserResponse unlock(@PathVariable Long userId, @AuthenticationPrincipal LoginUser me) {
        return UserResponse.of(loginService.unlock(userId, me));
    }

    /** 임시 비밀번호 발급. 응답에 한 번만 나오고 다시 볼 수 없다. 본인에게 직접 전달한다. */
    @PostMapping("/password/temporary/{userId}")
    public LoginService.TemporaryPassword issueTemporaryPassword(@PathVariable Long userId,
                                                                 @AuthenticationPrincipal LoginUser me) {
        return loginService.issueTemporaryPassword(userId, me);
    }

    /** 휴대폰을 잃어버린 관리팀의 인증 앱 풀기(서버 관리자만). */
    @PostMapping("/otp/reset/{userId}")
    public UserResponse resetOtp(@PathVariable Long userId, @AuthenticationPrincipal LoginUser me) {
        return UserResponse.of(loginService.resetOtp(userId, me));
    }

    /** 접속기록(최근 것부터, 서버 관리자만). */
    @GetMapping("/history")
    public List<LoginHistoryService.HistoryRow> history(@RequestParam(defaultValue = "200") int limit) {
        return history.recent(limit);
    }
}
