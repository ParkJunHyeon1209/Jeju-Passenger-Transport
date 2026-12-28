package com.jeju.inventory.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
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
import java.util.HashMap;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * BE-1 완료 조건을 운영과 같은 설정(개발용 로그인 꺼짐)으로 확인한다.
 * 다른 시험과 DB를 같이 쓰므로, 시험마다 자기 사용자를 새로 만들어 쓴다.
 */
@SpringBootTest(properties = "app.auth.dev-login-enabled=false")
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(TestDatabaseConfig.class)
class LoginTest {

    private static final String PASSWORD = "bus-garage-77";
    private static final String NOT_REGISTERED_COUNT =
            "SELECT COUNT(*) FROM login_history WHERE event = 'NOT_REGISTERED' AND user_id IS NULL";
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
    void 등록할_때_정한_비밀번호만으로_정비원도_관리팀도_바로_들어온다() throws Exception {
        MockHttpSession server = loginAs(ready(Role.SERVER_ADMIN));
        for (Role role : List.of(Role.MECHANIC, Role.ADMIN)) {
            String email = "login-test-new-" + SEQ.incrementAndGet() + "@example.com";
            JsonNode created = call(server, "/api/users", body(email, role, PASSWORD), 200);
            assertThat(created.get("passwordSet").asBoolean()).isTrue();
            assertThat(created.get("passwordTemporary").asBoolean()).isFalse();

            MockHttpSession session = new MockHttpSession();
            String before = session.getId();
            JsonNode done = call(session, "login", Map.of("email", email, "password", PASSWORD), 200);
            assertThat(done.get("next").asText()).isEqualTo("DONE");
            assertThat(done.at("/user/role").asText()).isEqualTo(role.name());
            assertThat(session.getId()).isNotEqualTo(before); // 로그인 전 세션 번호를 그대로 쓰지 않는다
            mvc.perform(get(role == Role.ADMIN ? "/api/users" : "/api/documents/mine").session(session))
                    .andExpect(status().isOk());
        }
    }

    @Test
    void 비밀번호_없이는_등록할_수_없다() throws Exception {
        MockHttpSession server = loginAs(ready(Role.SERVER_ADMIN));
        String email = "login-test-none-" + SEQ.incrementAndGet() + "@example.com";
        assertThat(call(server, "/api/users", Map.of("name", "새 사람", "email", email, "role", "MECHANIC",
                "shiftType", "DAY"), 400)
                .get("code").asText()).isEqualTo("PASSWORD_WEAK");
        assertThat(users.findByEmail(email)).isEmpty();
    }

    @Test
    void 첫_서버_관리자는_배포할_때_받은_임시_비밀번호를_바꿔야_들어온다() throws Exception {
        User first = user(Role.SERVER_ADMIN);
        giveTemp(first, "start-here-1");
        MockHttpSession session = new MockHttpSession();
        JsonNode start = call(session, "login", Map.of("email", first.getEmail(), "password", "start-here-1"), 200);
        assertThat(start.get("next").asText()).isEqualTo("PASSWORD_CHANGE");
        assertThat(start.get("user").isNull()).isTrue();
        // 비밀번호를 바꾸기 전에는 아무 기능도 쓸 수 없다
        mvc.perform(get("/api/users").session(session)).andExpect(status().isUnauthorized());
        assertThat(call(session, "password/first", Map.of("newPassword", "start-here-1"), 400).get("code").asText())
                .isEqualTo("PASSWORD_SAME");
        assertThat(call(session, "password/first", Map.of("newPassword", PASSWORD), 200).get("next").asText())
                .isEqualTo("DONE");
        mvc.perform(get("/api/users").session(session)).andExpect(status().isOk());
        assertThat(login(first, "start-here-1", 401).get("code").asText()).isEqualTo("LOGIN_FAILED");
    }

    @Test
    void 중간_단계는_10분이_지나면_처음부터_다시_해야_한다() throws Exception {
        User first = user(Role.ADMIN);
        giveTemp(first, "start-here-1");
        MockHttpSession session = new MockHttpSession();
        call(session, "login", Map.of("email", first.getEmail(), "password", "start-here-1"), 200);
        clock.advance(Duration.ofMinutes(11));
        assertThat(call(session, "password/first", Map.of("newPassword", PASSWORD), 401).get("code").asText())
                .isEqualTo("LOGIN_STEP_EXPIRED");
    }

    @Test
    void 서버_관리자가_비밀번호를_새로_정하면_잠금이_풀리고_예전_로그인은_끝난다() throws Exception {
        User admin = ready(Role.SERVER_ADMIN);
        MockHttpSession server = loginAs(admin);
        User mech = ready(Role.MECHANIC);
        MockHttpSession phone = loginAs(mech);
        for (int i = 1; i <= 5; i++) {
            login(mech, "wrong-" + i, i < 5 ? 401 : 423);
        }
        // 비밀번호 칸을 비우면 다른 것만 바뀐다
        update(server, mech.getId(), body(mech.getEmail(), Role.MECHANIC, ""), 200);
        assertThat(login(mech, PASSWORD, 423).get("code").asText()).isEqualTo("ACCOUNT_LOCKED");
        assertThat(update(server, mech.getId(), body(mech.getEmail(), Role.MECHANIC, "short1"), 400).get("code")
                .asText()).isEqualTo("PASSWORD_WEAK");

        update(server, mech.getId(), body(mech.getEmail(), Role.MECHANIC, "new-depot-88"), 200);
        mvc.perform(get("/api/documents/mine").session(phone)).andExpect(status().isUnauthorized());
        assertThat(login(mech, "new-depot-88", 200).get("next").asText()).isEqualTo("DONE");
        assertThat(login(mech, PASSWORD, 401).get("code").asText()).isEqualTo("LOGIN_FAILED");
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE action = 'USER_PASSWORD_CHANGE' AND target_id = %d
                  AND user_id = %d AND detail->>'잠금_해제' = 'true'""".formatted(mech.getId(), admin.getId())))
                .isEqualTo(1);
        // 켜 둔 화면을 남이 만져도 자기 비밀번호는 여기서 바뀌지 않는다
        assertThat(update(server, admin.getId(), body(admin.getEmail(), Role.SERVER_ADMIN, "new-depot-88"), 400)
                .get("code").asText()).isEqualTo("SELF_NOT_ALLOWED");
    }

    // ───────────── 삭제 ─────────────

    @Test
    void 기록이_없는_사용자만_지우고_기록이_있으면_사용_중지로_안내한다() throws Exception {
        User admin = ready(Role.SERVER_ADMIN);
        MockHttpSession server = loginAs(admin);
        User typo = user(Role.MECHANIC);
        remove(server, typo.getId(), 200);
        assertThat(users.findById(typo.getId())).isEmpty();
        assertThat(audits(typo, "USER_DELETE")).isEqualTo(1);
        remove(server, typo.getId(), 404);

        User used = ready(Role.MECHANIC);
        loginAs(used); // 접속기록이 남는다
        assertThat(remove(server, used.getId(), 409)).contains("USER_HAS_RECORDS");
        assertThat(users.findById(used.getId())).isPresent();
        assertThat(audits(used, "USER_DELETE")).isZero();

        assertThat(remove(server, admin.getId(), 400)).contains("SELF_DELETE");
        remove(loginAs(ready(Role.ADMIN)), used.getId(), 403);
    }

    // ───────────── 잠금 ─────────────

    @Test
    void 다섯_번_틀리면_잠기고_시간이_지나도_서버_관리자가_풀어야_들어온다() throws Exception {
        User admin = ready(Role.SERVER_ADMIN);
        User mech = ready(Role.MECHANIC);
        for (int i = 1; i <= 4; i++) {
            assertThat(login(mech, "wrong-" + i, 401).get("code").asText()).isEqualTo("LOGIN_FAILED");
        }
        assertThat(login(mech, "wrong-5", 423).get("code").asText()).isEqualTo("ACCOUNT_LOCKED");
        // 그때 기준 값이 줄에 남고, 시스템이 한 일로 남는다
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE action = 'USER_LOCK' AND target_id = %d AND user_id IS NULL
                  AND detail->>'틀린_횟수' = '5' AND detail->>'기준_횟수' = '5'""".formatted(mech.getId()))).isEqualTo(1);

        clock.advance(Duration.ofDays(30));
        assertThat(login(mech, PASSWORD, 423).get("code").asText()).isEqualTo("ACCOUNT_LOCKED");

        MockHttpSession adminSession = loginAs(admin);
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

    // ───────────── 들어가지지 않아야 하는 것 ─────────────

    @Test
    void 무엇이_틀렸든_응답은_똑같고_접속기록에만_이유가_남는다() throws Exception {
        User admin = ready(Role.SERVER_ADMIN);
        User stopped = ready(Role.MECHANIC);
        mvc.perform(put("/api/users/" + stopped.getId() + "/active").session(loginAs(admin)).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"active\":false}")).andExpect(status().isOk());
        User noPassword = user(Role.MECHANIC);
        User mech = ready(Role.MECHANIC);
        int ghosts = count(NOT_REGISTERED_COUNT);

        JsonNode wrong = login(mech, "wrong-1", 401);
        assertThat(wrong.get("code").asText()).isEqualTo("LOGIN_FAILED");
        assertThat(wrong.get("message").asText()).isEqualTo("이메일 또는 비밀번호가 맞지 않습니다. 5번 틀리면 계정이 잠깁니다.");
        // 번호·코드·문구가 모두 같아야 등록된 이메일인지 알 수 없다. 두 번째 틀려도 횟수가 나오지 않는다
        assertThat(login(mech, "wrong-2", 401)).isEqualTo(wrong);
        assertThat(login(stopped, PASSWORD, 401)).isEqualTo(wrong);
        assertThat(login(noPassword, PASSWORD, 401)).isEqualTo(wrong);
        assertThat(call(new MockHttpSession(), "login",
                Map.of("email", "nobody@example.com", "password", PASSWORD), 401)).isEqualTo(wrong);

        assertThat(events(mech)).containsExactly("PASSWORD_WRONG", "PASSWORD_WRONG");
        assertThat(events(stopped)).containsExactly("INACTIVE");
        assertThat(events(noPassword)).containsExactly("PASSWORD_NOT_READY");
        assertThat(count(NOT_REGISTERED_COUNT)).isEqualTo(ghosts + 1);
    }

    @Test
    void 빈칸이거나_형식이_틀리면_등록된_이메일이든_아니든_400() throws Exception {
        User mech = ready(Role.MECHANIC);
        for (String email : List.of(mech.getEmail(), "nobody@example.com")) {
            JsonNode blank = call(new MockHttpSession(), "login", Map.of("email", email, "password", ""), 400);
            assertThat(blank.get("code").asText()).isEqualTo("INVALID_INPUT");
            assertThat(blank.get("message").asText()).isEqualTo("비밀번호를 넣어 주세요.");
        }
        for (String email : List.of("", " ", "123")) {
            JsonNode invalid = call(new MockHttpSession(), "login", Map.of("email", email, "password", PASSWORD), 400);
            assertThat(invalid.get("code").asText()).isEqualTo("INVALID_INPUT");
            assertThat(invalid.get("message").asText()).as(email).isEqualTo("이메일 형식이 올바르지 않습니다.");
        }
    }

    @Test
    void 로그인한_본인이_비밀번호를_바꾸다_틀리면_몇_번_틀렸는지_알려_준다() throws Exception {
        MockHttpSession session = loginAs(ready(Role.MECHANIC));
        assertThat(call(session, "password/change",
                Map.of("currentPassword", "wrong-one-1", "newPassword", "another-tool-8"), 401).get("message").asText())
                .isEqualTo("지금 비밀번호가 맞지 않습니다. 1번 틀렸고, 5번 틀리면 잠깁니다.");
    }

    @Test
    void 운영_설정에서는_이메일만으로_들어올_수_없다() throws Exception {
        // 로그인 화면에도 개발용 로그인이라고 알리지 않는다
        String options = mvc.perform(get("/api/auth/login-options")).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(json.readTree(options).get("devLoginEnabled").asBoolean()).isFalse();
        User mech = ready(Role.MECHANIC);
        call(new MockHttpSession(), "login", Map.of("email", mech.getEmail()), 400);
        call(new MockHttpSession(), "login", Map.of("email", mech.getEmail(), "password", " "), 400);
    }

    @Test
    void 임시_비밀번호는_72시간이_지나면_쓸_수_없다() throws Exception {
        User mech = user(Role.MECHANIC);
        giveTemp(mech, "start-here-1");
        clock.advance(Duration.ofHours(73));
        assertThat(login(mech, "start-here-1", 401).get("code").asText()).isEqualTo("TEMP_PASSWORD_EXPIRED");
    }

    @Test
    void 쉽게_맞힐_수_있는_비밀번호는_정할_수_없다() throws Exception {
        User mech = user(Role.MECHANIC);
        giveTemp(mech, "start-here-1");
        MockHttpSession session = new MockHttpSession();
        call(session, "login", Map.of("email", mech.getEmail(), "password", "start-here-1"), 200);
        String id = mech.getEmail().substring(0, mech.getEmail().indexOf('@'));
        for (String weak : List.of("short1", "19700829", "aaaaaaaaaa", id + "-1", "가".repeat(25))) {
            assertThat(call(session, "password/first", Map.of("newPassword", weak), 400).get("code").asText())
                    .as(weak).isEqualTo("PASSWORD_WEAK");
        }
        call(session, "password/first", Map.of("newPassword", PASSWORD), 200);
    }

    @Test
    void 정비원은_잠금을_풀_수_없다() throws Exception {
        User mech = ready(Role.MECHANIC);
        MockHttpSession session = new MockHttpSession();
        call(session, "login", credentials(mech), 200);
        call(session, "unlock/" + mech.getId(), Map.of(), 403);
    }

    @Test
    void 비밀번호_원문은_DB와_목록_응답_어디에도_남지_않는다() throws Exception {
        MockHttpSession server = loginAs(ready(Role.SERVER_ADMIN)); // 사용자 목록 전체를 보는 사람
        String email = "login-test-secret-" + SEQ.incrementAndGet() + "@example.com";
        long id = call(server, "/api/users", body(email, Role.MECHANIC, "first-secret-1"), 200).get("id").asLong();
        update(server, id, body(email, Role.MECHANIC, "second-secret-2"), 200);
        String usersText = String.join("\n", jdbc.sql("SELECT u::text FROM users u").query(String.class).list());
        String auditText = String.join("\n", jdbc.sql("SELECT a::text FROM audit_logs a").query(String.class).list());
        MvcResult list = mvc.perform(get("/api/users").session(server)).andReturn();
        String listText = list.getResponse().getContentAsString(StandardCharsets.UTF_8);
        String hash = jdbc.sql("SELECT password_hash FROM users WHERE id = :id").param("id", id)
                .query(String.class).single();

        for (String secret : List.of("first-secret-1", "second-secret-2", PASSWORD)) {
            assertThat(usersText).doesNotContain(secret);
            assertThat(auditText).doesNotContain(secret);
            assertThat(listText).doesNotContain(secret);
        }
        assertThat(hash).startsWith("$2a$12$");
        assertThat(listText).doesNotContain(hash).contains("passwordTemporary");
    }

    // ───────────── 도우미 ─────────────

    private User user(Role role) {
        return users.save(new User("로그인 시험", "login-test-" + SEQ.incrementAndGet() + "@example.com", role, null));
    }

    /** 비밀번호를 이미 정한 사용자. */
    private User ready(Role role) {
        User user = user(role);
        loginService.setInitialPassword(user, PASSWORD);
        return users.save(user);
    }

    private MockHttpSession loginAs(User user) throws Exception {
        MockHttpSession session = new MockHttpSession();
        assertThat(call(session, "login", credentials(user), 200).get("next").asText()).isEqualTo("DONE");
        return session;
    }

    private static Map<String, Object> body(String email, Role role, String password) {
        Map<String, Object> body = new HashMap<>(Map.of("name", "새 이름", "email", email, "role", role.name()));
        body.put("password", password);
        if (role == Role.MECHANIC) {
            body.put("shiftType", "DAY"); // 정비원은 근무조가 있어야 등록·수정된다
        }
        return body;
    }

    private JsonNode update(MockHttpSession session, long id, Object body, int expected) throws Exception {
        return json.readTree(send(put("/api/users/" + id).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(body)), session, expected));
    }

    private String remove(MockHttpSession session, long id, int expected) throws Exception {
        return send(delete("/api/users/" + id), session, expected);
    }

    private String send(MockHttpServletRequestBuilder request, MockHttpSession session, int expected)
            throws Exception {
        MvcResult result = mvc.perform(request.session(session).with(csrf())).andReturn();
        String text = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(result.getResponse().getStatus()).as(text).isEqualTo(expected);
        return text;
    }

    private void giveTemp(User user, String password) {
        loginService.initializeTemporaryPassword(user, password);
        users.save(user);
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

    /** 그 사람의 접속기록 종류를 남은 순서대로. */
    private List<String> events(User user) {
        return jdbc.sql("SELECT event FROM login_history WHERE user_id = :id ORDER BY id").param("id", user.getId())
                .query(String.class).list();
    }

    private int count(String sql) {
        return jdbc.sql(sql).query(Integer.class).single();
    }
}
