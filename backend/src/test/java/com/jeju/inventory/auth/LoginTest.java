package com.jeju.inventory.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jeju.inventory.support.MutableClock;
import com.jeju.inventory.support.TestDatabaseConfig;
import com.jeju.inventory.user.Role;
import com.jeju.inventory.user.User;
import com.jeju.inventory.user.UserRepository;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

/**
 * BE-1 완료 조건을 운영과 같은 설정(개발용 로그인 꺼짐)으로 확인한다.
 * 다른 시험과 DB를 같이 쓰므로, 시험마다 자기 사용자를 새로 만들어 쓴다.
 */
@SpringBootTest(properties = {"app.auth.dev-login-enabled=false",
        "app.auth.secret-key=test-only-key-0123456789-0123456789"})
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(TestDatabaseConfig.class)
class LoginTest {

    private static final String PASSWORD = "bus-garage-77";
    private static final AtomicInteger SEQ = new AtomicInteger();

    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper json;
    @Autowired
    JdbcClient jdbc;
    @Autowired
    UserRepository users;
    @Autowired
    LoginService loginService;
    @Autowired
    MutableClock clock;

    @AfterEach
    void resetClock() {
        clock.reset();
        // 서버 관리자는 한 명이어야 하므로 시험에서 만든 사람은 되돌린다
        jdbc.sql("UPDATE users SET role = 'ADMIN' WHERE role = 'SERVER_ADMIN' AND email LIKE 'login-test-%'").update();
    }

    // ───────────── 들어가지는 길 ─────────────

    @Test
    void 정비원은_임시_비밀번호를_바꾼_뒤_비밀번호만으로_들어온다() throws Exception {
        Admin admin = admin(Role.SERVER_ADMIN);
        User mech = user(Role.MECHANIC);
        String temp = issueTemp(admin, mech);

        MockHttpSession session = new MockHttpSession();
        JsonNode first = call(session, "login", Map.of("email", mech.getEmail(), "password", temp), 200);
        assertThat(first.get("next").asText()).isEqualTo("PASSWORD_CHANGE");
        assertThat(first.get("user").isNull()).isTrue();
        // 비밀번호를 바꾸기 전에는 아무 기능도 쓸 수 없다
        mvc.perform(get("/api/documents/mine").session(session)).andExpect(status().isUnauthorized());

        assertThat(call(session, "password/first", Map.of("newPassword", temp), 400).get("code").asText())
                .isEqualTo("PASSWORD_SAME");
        JsonNode done = call(session, "password/first", Map.of("newPassword", PASSWORD), 200);
        assertThat(done.get("next").asText()).isEqualTo("DONE");
        assertThat(done.at("/user/role").asText()).isEqualTo("MECHANIC");
        mvc.perform(get("/api/documents/mine").session(session)).andExpect(status().isOk());

        // 다음부터는 새 비밀번호 하나로 들어오고, 임시 비밀번호는 쓸 수 없다
        assertThat(login(mech, PASSWORD, 200).get("next").asText()).isEqualTo("DONE");
        assertThat(login(mech, temp, 401).get("code").asText()).isEqualTo("LOGIN_FAILED");
        assertThat(audits(mech, "USER_TEMP_PASSWORD")).isEqualTo(1);
        assertThat(audits(mech, "USER_PASSWORD_CHANGE")).isEqualTo(1);
    }

    @Test
    void 관리팀은_비밀번호_뒤에_인증_앱_번호까지_맞아야_들어온다() throws Exception {
        Admin admin = admin();
        clock.advance(Duration.ofMinutes(5));
        MockHttpSession session = new MockHttpSession();
        assertThat(call(session, "login", credentials(admin.user), 200).get("next").asText()).isEqualTo("OTP");
        mvc.perform(get("/api/users").session(session)).andExpect(status().isUnauthorized());
        // 비밀번호만 맞힌 상태로 인증 앱을 새로 등록해 건너뛸 수 없다
        assertThat(call(session, "otp/setup", Map.of(), 401).get("code").asText()).isEqualTo("LOGIN_STEP_EXPIRED");

        String code = otp(admin);
        String before = session.getId();
        assertThat(call(session, "otp/verify", Map.of("code", code), 200).get("next").asText()).isEqualTo("DONE");
        assertThat(session.getId()).isNotEqualTo(before); // 로그인 전 세션 번호를 그대로 쓰지 않는다
        mvc.perform(get("/api/users").session(session)).andExpect(status().isOk());

        // 같은 번호를 다시 쓸 수 없다(어깨 너머로 본 번호)
        MockHttpSession again = new MockHttpSession();
        call(again, "login", credentials(admin.user), 200);
        assertThat(call(again, "otp/verify", Map.of("code", code), 401).get("code").asText()).isEqualTo("OTP_INVALID");
    }

    @Test
    void 중간_단계는_10분이_지나면_처음부터_다시_해야_한다() throws Exception {
        Admin admin = admin();
        MockHttpSession session = new MockHttpSession();
        call(session, "login", credentials(admin.user), 200);
        clock.advance(Duration.ofMinutes(11));
        assertThat(call(session, "otp/verify", Map.of("code", otp(admin)), 401).get("code").asText())
                .isEqualTo("LOGIN_STEP_EXPIRED");
    }

    // ───────────── 잠금 ─────────────

    @Test
    void 다섯_번_틀리면_잠기고_시간이_지나도_서버_관리자가_풀어야_들어온다() throws Exception {
        Admin admin = admin(Role.SERVER_ADMIN);
        User mech = ready(Role.MECHANIC);
        for (int i = 1; i <= 4; i++) {
            assertThat(login(mech, "wrong-" + i, 401).get("code").asText()).isEqualTo("LOGIN_FAILED");
        }
        assertThat(login(mech, "wrong-5", 423).get("code").asText()).isEqualTo("ACCOUNT_LOCKED");
        // 그때 기준 값이 줄에 남고, 시스템이 한 일로 남는다
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE action = 'USER_LOCK' AND target_id = %d AND user_id IS NULL
                  AND detail->>'틀린_횟수' = '5' AND detail->>'기준_횟수' = '5'
                  AND detail->>'마지막에_틀린_것' = '비밀번호'""".formatted(mech.getId()))).isEqualTo(1);

        clock.advance(Duration.ofDays(30));
        assertThat(login(mech, PASSWORD, 423).get("code").asText()).isEqualTo("ACCOUNT_LOCKED");

        MockHttpSession adminSession = loginAdmin(admin);
        JsonNode row = call(adminSession, "/api/auth/unlock/" + mech.getId(), Map.of(), 200);
        assertThat(row.get("locked").asBoolean()).isFalse();
        assertThat(audits(mech, "USER_UNLOCK")).isEqualTo(1);
        assertThat(login(mech, PASSWORD, 200).get("next").asText()).isEqualTo("DONE");
    }

    @Test
    void 들어오면_틀린_횟수가_지워진다() throws Exception {
        User mech = ready(Role.MECHANIC);
        for (int round = 0; round < 2; round++) {
            for (int i = 1; i <= 4; i++) {
                login(mech, "wrong-" + i, 401);
            }
            login(mech, PASSWORD, 200);
        }
        assertThat(audits(mech, "USER_LOCK")).isZero();
    }

    @Test
    void 비밀번호를_알아도_인증_앱_번호를_계속_넣어_볼_수_없다() throws Exception {
        Admin admin = admin();
        // 비밀번호를 다시 맞혀도 틀린 횟수는 이어진다
        for (int i = 1; i <= 5; i++) {
            MockHttpSession session = new MockHttpSession();
            call(session, "login", credentials(admin.user), 200);
            call(session, "otp/verify", Map.of("code", "abcdef"), i < 5 ? 401 : 423);
        }
        assertThat(login(admin.user, PASSWORD, 423).get("code").asText()).isEqualTo("ACCOUNT_LOCKED");
    }

    // ───────────── 혼자 운영하는 관리자 ─────────────

    @Test
    void 잠기고_휴대폰을_잃어버린_관리자도_복구_코드로_스스로_들어온다() throws Exception {
        Admin admin = admin();
        for (int i = 1; i <= 5; i++) {
            login(admin.user, "wrong-" + i, i < 5 ? 401 : 423);
        }
        String newPassword = "new-depot-88";
        Map<String, String> body = Map.of("email", admin.user.getEmail(), "recoveryCode",
                admin.recoveryCodes.get(0).toLowerCase().replace("-", " "), "newPassword", newPassword);
        MockHttpSession session = new MockHttpSession();
        assertThat(call(session, "recovery", body, 200).get("next").asText()).isEqualTo("OTP_SETUP");
        assertThat(call(new MockHttpSession(), "recovery", body, 401).get("code").asText())
                .isEqualTo("RECOVERY_CODE_INVALID"); // 하나는 한 번만

        // 인증 앱을 다시 등록해야 끝나고, 복구 코드도 새로 받는다
        mvc.perform(get("/api/users").session(session)).andExpect(status().isUnauthorized());
        Admin renewed = registerOtp(session, admin.user);
        mvc.perform(get("/api/users").session(session)).andExpect(status().isOk());
        assertThat(renewed.recoveryCodes).hasSize(10).doesNotContainAnyElementsOf(admin.recoveryCodes);
        assertThat(call(new MockHttpSession(), "recovery", Map.of("email", admin.user.getEmail(), "recoveryCode",
                admin.recoveryCodes.get(1), "newPassword", newPassword), 401).get("code").asText())
                .isEqualTo("RECOVERY_CODE_INVALID"); // 예전 코드는 모두 못 쓴다
        assertThat(login(admin.user, PASSWORD, 401).get("code").asText()).isEqualTo("LOGIN_FAILED");
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE action = 'USER_RECOVERY' AND target_id = %d
                  AND detail->>'잠금_해제' = 'true' AND detail->>'남은_복구코드' = '9'"""
                .formatted(admin.user.getId()))).isEqualTo(1);
    }

    @Test
    void 서버_관리자가_관리팀의_인증_앱을_풀면_다음_로그인에서_다시_등록한다() throws Exception {
        Admin admin = admin(Role.SERVER_ADMIN);
        Admin other = admin();
        MockHttpSession session = loginAdmin(admin);
        call(session, "/api/auth/otp/reset/" + other.user.getId(), Map.of(), 200);
        assertThat(login(other.user, PASSWORD, 200).get("next").asText()).isEqualTo("OTP_SETUP");
        assertThat(audits(other.user, "USER_OTP_RESET")).isEqualTo(1);
        // 켜 둔 화면을 남이 만져도 자기 계정의 인증 앱이 풀리지 않는다
        assertThat(call(session, "/api/auth/otp/reset/" + admin.user.getId(), Map.of(), 400)
                .get("code").asText()).isEqualTo("SELF_NOT_ALLOWED");
    }

    // ───────────── 들어가지지 않아야 하는 것 ─────────────

    @Test
    void 등록되지_않았거나_사용_중지된_이메일은_들어올_수_없다() throws Exception {
        assertThat(call(new MockHttpSession(), "login",
                Map.of("email", "nobody@example.com", "password", PASSWORD), 401).get("code").asText())
                .isEqualTo("EMAIL_NOT_REGISTERED");
        Admin admin = admin(Role.SERVER_ADMIN);
        User mech = ready(Role.MECHANIC);
        mvc.perform(put("/api/users/" + mech.getId() + "/active").session(loginAdmin(admin)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"active\":false}")).andExpect(status().isOk());
        assertThat(login(mech, PASSWORD, 401).get("code").asText()).isEqualTo("EMAIL_NOT_REGISTERED");
    }

    @Test
    void 운영_설정에서는_이메일만으로_들어올_수_없다() throws Exception {
        // 로그인 화면에도 개발용 로그인(인증 앱 생략)이라고 알리지 않는다
        String options = mvc.perform(get("/api/auth/login-options")).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(json.readTree(options).get("devLoginEnabled").asBoolean()).isFalse();
        User mech = ready(Role.MECHANIC);
        call(new MockHttpSession(), "login", Map.of("email", mech.getEmail()), 400);
        call(new MockHttpSession(), "login", Map.of("email", mech.getEmail(), "password", " "), 400);
        User noPassword = user(Role.MECHANIC);
        assertThat(login(noPassword, PASSWORD, 401).get("code").asText()).isEqualTo("PASSWORD_NOT_SET");
    }

    @Test
    void 임시_비밀번호는_72시간이_지나면_쓸_수_없다() throws Exception {
        User mech = user(Role.MECHANIC);
        String temp = issueTemp(admin(Role.SERVER_ADMIN), mech);
        clock.advance(Duration.ofHours(73));
        assertThat(login(mech, temp, 401).get("code").asText()).isEqualTo("TEMP_PASSWORD_EXPIRED");
    }

    @Test
    void 쉽게_맞힐_수_있는_비밀번호는_정할_수_없다() throws Exception {
        User mech = user(Role.MECHANIC);
        String temp = issueTemp(admin(Role.SERVER_ADMIN), mech);
        MockHttpSession session = new MockHttpSession();
        call(session, "login", Map.of("email", mech.getEmail(), "password", temp), 200);
        String id = mech.getEmail().substring(0, mech.getEmail().indexOf('@'));
        for (String weak : List.of("short1", "19700829", "aaaaaaaaaa", id + "-1", "가".repeat(25))) {
            assertThat(call(session, "password/first", Map.of("newPassword", weak), 400).get("code").asText())
                    .as(weak).isEqualTo("PASSWORD_WEAK");
        }
        call(session, "password/first", Map.of("newPassword", PASSWORD), 200);
    }

    @Test
    void 정비원은_잠금을_풀거나_임시_비밀번호를_발급할_수_없다() throws Exception {
        User mech = ready(Role.MECHANIC);
        MockHttpSession session = new MockHttpSession();
        call(session, "login", credentials(mech), 200);
        for (String path : List.of("unlock", "password/temporary", "otp/reset")) {
            call(session, path + "/" + mech.getId(), Map.of(), 403);
        }
    }

    @Test
    void 비밀번호와_코드_원문은_DB와_목록_응답_어디에도_남지_않는다() throws Exception {
        User mech = user(Role.MECHANIC);
        Admin admin = admin(Role.SERVER_ADMIN); // 사용자 목록 전체를 보는 사람
        String temp = issueTemp(admin, mech);
        String usersText = String.join("\n", jdbc.sql("SELECT u::text FROM users u").query(String.class).list());
        String auditText = String.join("\n", jdbc.sql("SELECT a::text FROM audit_logs a").query(String.class).list());
        String codesText = String.join("\n",
                jdbc.sql("SELECT r::text FROM recovery_codes r").query(String.class).list());
        MvcResult list = mvc.perform(get("/api/users").session(loginAdmin(admin))).andReturn();
        String listText = list.getResponse().getContentAsString(StandardCharsets.UTF_8);
        String hash = jdbc.sql("SELECT password_hash FROM users WHERE id = :id").param("id", mech.getId())
                .query(String.class).single();

        for (String secret : List.of(temp, PASSWORD, admin.secret, admin.recoveryCodes.get(0),
                admin.recoveryCodes.get(0).replace("-", ""))) {
            assertThat(usersText).doesNotContain(secret);
            assertThat(auditText).doesNotContain(secret);
            assertThat(codesText).doesNotContain(secret);
            assertThat(listText).doesNotContain(secret);
        }
        assertThat(hash).startsWith("$2a$12$");
        assertThat(listText).doesNotContain(hash).contains("passwordTemporary");
    }

    // ───────────── 도우미 ─────────────

    record Admin(User user, String secret, List<String> recoveryCodes) {
    }

    private User user(Role role) {
        return users.save(new User("로그인 시험", "login-test-" + SEQ.incrementAndGet() + "@example.com", role, null));
    }

    /** 비밀번호를 이미 정한 사용자. */
    private User ready(Role role) throws Exception {
        User user = user(role);
        giveTemp(user, "start-here-1");
        MockHttpSession session = new MockHttpSession();
        call(session, "login", Map.of("email", user.getEmail(), "password", "start-here-1"), 200);
        call(session, "password/first", Map.of("newPassword", PASSWORD), 200);
        return user;
    }

    private Admin admin() throws Exception {
        return admin(Role.ADMIN);
    }

    private Admin admin(Role role) throws Exception {
        User user = ready(role);
        MockHttpSession session = new MockHttpSession();
        assertThat(call(session, "login", credentials(user), 200).get("next").asText()).isEqualTo("OTP_SETUP");
        return registerOtp(session, user);
    }

    private Admin registerOtp(MockHttpSession session, User user) throws Exception {
        JsonNode setup = call(session, "otp/setup", Map.of(), 200);
        String secret = setup.get("secret").asText();
        assertThat(setup.get("uri").asText()).startsWith("otpauth://totp/").contains("secret=" + secret);
        assertThat(call(session, "otp/confirm", Map.of("code", "abcdef"), 401).get("code").asText())
                .isEqualTo("OTP_INVALID");
        JsonNode done = call(session, "otp/confirm", Map.of("code", Totp.codeAt(secret, clock.instant())), 200);
        assertThat(done.get("next").asText()).isEqualTo("DONE");
        List<String> codes = json.convertValue(done.get("recoveryCodes"),
                json.getTypeFactory().constructCollectionType(List.class, String.class));
        return new Admin(user, secret, codes);
    }

    private MockHttpSession loginAdmin(Admin admin) throws Exception {
        clock.advance(Duration.ofMinutes(1)); // 방금 쓴 번호는 다시 쓸 수 없으므로 다음 번호로
        MockHttpSession session = new MockHttpSession();
        call(session, "login", credentials(admin.user), 200);
        call(session, "otp/verify", Map.of("code", otp(admin)), 200);
        return session;
    }

    private String issueTemp(Admin admin, User target) throws Exception {
        return call(loginAdmin(admin), "/api/auth/password/temporary/" + target.getId(), Map.of(), 200)
                .get("temporaryPassword").asText();
    }

    private void giveTemp(User user, String password) {
        loginService.initializeTemporaryPassword(user, password);
        users.save(user);
    }

    private String otp(Admin admin) {
        return Totp.codeAt(admin.secret, clock.instant());
    }

    private static Map<String, String> credentials(User user) {
        return Map.of("email", user.getEmail(), "password", PASSWORD);
    }

    private JsonNode login(User user, String password, int expected) throws Exception {
        return call(new MockHttpSession(), "login", Map.of("email", user.getEmail(), "password", password), expected);
    }

    private JsonNode call(MockHttpSession session, String path, Object body, int expected) throws Exception {
        String url = path.startsWith("/") ? path : "/api/auth/" + path;
        MvcResult result = mvc.perform(post(url).session(session).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body))).andReturn();
        String text = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(result.getResponse().getStatus()).as(url + " " + text).isEqualTo(expected);
        return json.readTree(text);
    }

    private int audits(User user, String action) {
        return count("SELECT COUNT(*) FROM audit_logs WHERE action = '%s' AND target_id = %d AND target_type = 'USER'"
                .formatted(action, user.getId()));
    }

    private int count(String sql) {
        return jdbc.sql(sql).query(Integer.class).single();
    }
}
