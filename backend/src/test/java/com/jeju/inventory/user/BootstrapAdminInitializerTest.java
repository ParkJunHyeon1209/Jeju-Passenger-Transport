package com.jeju.inventory.user;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.jeju.inventory.auth.LoginService;
import com.jeju.inventory.common.AppProperties;
import java.time.Instant;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/** 첫 관리팀 계정: 배포하는 사람이 정한 임시 비밀번호를 주되, 본인이 바꾼 뒤에는 건드리지 않는다. */
class BootstrapAdminInitializerTest {

    private final UserRepository users = mock(UserRepository.class);
    private final LoginService loginService = mock(LoginService.class);

    @Test
    void 관리팀이_없으면_만들고_임시_비밀번호를_준다() {
        when(users.save(any())).thenAnswer(call -> call.getArgument(0));
        run("first-login-1");
        verify(loginService).initializeTemporaryPassword(any(), org.mockito.ArgumentMatchers.eq("first-login-1"));
    }

    @Test
    void 본인이_비밀번호를_정했으면_서버를_다시_켜도_그대로다() {
        User admin = new User("관리자", "boss@example.com", Role.SERVER_ADMIN, null);
        admin.changePassword("hash", Instant.now());
        when(users.existsByRoleIn(any())).thenReturn(true);
        when(users.findByEmail("boss@example.com")).thenReturn(Optional.of(admin));
        run("first-login-1");
        verify(users, never()).save(any());
        verify(loginService, never()).initializeTemporaryPassword(any(), any());
    }

    private void run(String password) {
        AppProperties properties = new AppProperties(null,
                new AppProperties.BootstrapAdmin("Boss@example.com", "관리자", password), null, null, null, null, null, null, null);
        new BootstrapAdminInitializer(properties, users, loginService).run(null);
    }
}
