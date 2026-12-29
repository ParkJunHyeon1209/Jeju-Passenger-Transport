package com.jeju.inventory.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.auth.LoginPasswordEncoder;
import com.jeju.inventory.auth.LoginService;
import com.jeju.inventory.auth.LoginStep;
import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import com.jeju.inventory.support.TestDatabaseConfig;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

/** 서버 도우미의 관리자 로그인 되살리기: 한 명뿐인 서버 관리자가 잠겨도 임시 비밀번호로 다시 들어온다. */
@SpringBootTest
@ActiveProfiles("test")
@Import(TestDatabaseConfig.class)
@Transactional
class AdminRecoveryTest {

    /** 서버 도우미(server-helper.ps1의 New-RecoveryHash)가 실제로 만든 값. 두 쪽의 계산 방법이 어긋나면 여기서 걸린다 */
    private static final String TEMP = "abcd-2345-wxyz";
    private static final String HASH = "{pbkdf2}VGqJ9/HFuhltGgnxZ/2dcds0coY5FU090Vdbv7StSIMU/rIvM51G2MDvB9+eTOpN";
    private static final Instant NOW = Instant.parse("2026-12-30T03:00:00Z");

    @Autowired
    UserRepository users;
    @Autowired
    LoginService login;
    @Autowired
    SettingService settings;
    @Autowired
    JdbcClient jdbc;

    private final UserRepository fakeUsers = mock(UserRepository.class);
    private final LoginService fakeLogin = mock(LoginService.class);

    @Test
    void 잠긴_서버_관리자가_임시_비밀번호로_들어와_새_비밀번호를_정한다() {
        User admin = serverAdmin();
        login.initializeDevPassword(admin, "forgotten-pass-1");
        admin.lock(Instant.now());
        users.saveAndFlush(admin);

        new AdminRecoveryInitializer(props(HASH, Instant.now().plusSeconds(1).toString()), users, login,
                Clock.systemUTC()).run(null);
        users.flush();

        LoginService.Result result = login.login(admin.getEmail(), TEMP);
        assertThat(result.next()).isEqualTo(LoginStep.PASSWORD_CHANGE);
        assertThat(admin.isLocked()).isFalse();
        // 기록은 남고, 비밀번호는 원문도 바꾼 값도 남지 않는다
        String detail = jdbc.sql("SELECT detail::text FROM audit_logs WHERE action = 'USER_PASSWORD_CHANGE' "
                + "AND target_id = ? ORDER BY id DESC LIMIT 1").param(admin.getId()).query(String.class).single();
        assertThat(detail).contains("서버 도우미로 로그인 되살리기").contains("true")
                .doesNotContain(TEMP).doesNotContain("pbkdf2");

        login.changeTemporaryPassword(admin.getId(), "brand-new-pass-7");
        assertThat(login.login(admin.getEmail(), "brand-new-pass-7").next()).isEqualTo(LoginStep.DONE);
        assertThat(admin.getPasswordHash()).startsWith("$2a$12$");
    }

    @Test
    void 두_시간이_지난_요청은_서버를_다시_켜도_쓰지_않는다() {
        runFake(HASH, NOW.minus(Duration.ofHours(2)).minusSeconds(1).toString(), admin());
        verify(fakeLogin, never()).recoverServerAdmin(any(), any());
    }

    @Test
    void 되살린_뒤_본인이_비밀번호를_정했으면_그대로_둔다() {
        User admin = admin();
        admin.changePassword("$2a$12$mine", NOW.minusSeconds(60));
        runFake(HASH, NOW.minusSeconds(600).toString(), admin);
        verify(fakeLogin, never()).recoverServerAdmin(any(), any());
    }

    @Test
    void 같은_요청으로_서버가_두_번_켜져도_한_번만_한다() {
        User admin = admin();
        admin.giveTemporaryPassword(HASH, NOW.plusSeconds(3600));
        runFake(HASH, NOW.minusSeconds(600).toString(), admin);
        verify(fakeLogin, never()).recoverServerAdmin(any(), any());
    }

    @Test
    void 값이_없거나_잘못되면_아무것도_하지_않고_서버는_켜진다() {
        runFake("", NOW.toString(), admin());
        runFake("plain-password-1", NOW.toString(), admin());
        runFake(HASH, "어제", admin());
        runFake(HASH, NOW.toString());
        verify(fakeLogin, never()).recoverServerAdmin(any(), any());
    }

    @Test
    void 방금_한_요청이면_되살린다() {
        User admin = admin();
        runFake(HASH, NOW.minusSeconds(600).toString(), admin);
        verify(fakeLogin).recoverServerAdmin(eq(admin), eq(HASH));
    }

    @Test
    void 예전에_저장한_비밀번호도_그대로_맞는다() {
        LoginPasswordEncoder encoder = new LoginPasswordEncoder();
        String old = new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder(12).encode("bus-garage-77");
        assertThat(encoder.matches("bus-garage-77", old)).isTrue();
        assertThat(encoder.matches("bus-garage-78", old)).isFalse();
        assertThat(encoder.matches("abcd-2345-wxyy", HASH)).isFalse();
    }

    @Test
    void AI_주소와_모델은_서버에_정해_둔_값을_먼저_쓴다() {
        com.jeju.inventory.setting.SettingRepository repository =
                mock(com.jeju.inventory.setting.SettingRepository.class);
        when(repository.findById(any())).thenReturn(java.util.Optional.empty());
        SettingService withServer = settingService(repository, new AppProperties.Ai("k", " https://ai.example/v1 ", "m1"));
        assertThat(withServer.get(SettingKey.AI_BASE_URL)).isEqualTo("https://ai.example/v1");
        assertThat(withServer.get(SettingKey.AI_MODEL)).isEqualTo("m1");
        SettingService without = settingService(repository, new AppProperties.Ai("k", "", ""));
        assertThat(without.get(SettingKey.AI_BASE_URL)).isEmpty();
        assertThat(without.get(SettingKey.AI_MODEL)).isEqualTo(SettingKey.AI_MODEL.defaultValue());
    }

    private static SettingService settingService(com.jeju.inventory.setting.SettingRepository repository,
                                                 AppProperties.Ai ai) {
        return new SettingService(repository, mock(AuditService.class), null, Clock.systemUTC(),
                new AppProperties(null, null, null, null, ai, null, null, null, null));
    }

    /** 시험 DB에 이미 서버 관리자가 있으면 그 사람으로, 없으면 새로 만들어 본다(서버 관리자는 늘 한 명) */
    private User serverAdmin() {
        List<User> found = users.findByRole(Role.SERVER_ADMIN);
        return found.isEmpty() ? users.save(new User("관리자", "recovery@example.com", Role.SERVER_ADMIN, null))
                : found.get(0);
    }

    private static User admin() {
        return new User("관리자", "boss@example.com", Role.SERVER_ADMIN, null);
    }

    private void runFake(String hash, String requestedAt, User... admins) {
        when(fakeUsers.findByRole(Role.SERVER_ADMIN)).thenReturn(List.of(admins));
        new AdminRecoveryInitializer(props(hash, requestedAt), fakeUsers, fakeLogin,
                Clock.fixed(NOW, ZoneOffset.UTC)).run(null);
    }

    private static AppProperties props(String hash, String requestedAt) {
        return new AppProperties(null, null, null, null, null, null, null, null,
                new AppProperties.AdminRecovery(hash, requestedAt));
    }
}
