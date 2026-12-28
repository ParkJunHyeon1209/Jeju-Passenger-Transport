package com.jeju.inventory.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.common.RetentionJob;
import com.jeju.inventory.seed.DevPasswordInitializer;
import com.jeju.inventory.support.ApiTest;
import com.jeju.inventory.user.Role;
import com.jeju.inventory.user.User;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/** 접속기록·자동 로그아웃·로그인 끊기(BE-11)와 역할별 권한(BE-2). */
class SessionAndRoleTest extends ApiTest {

    /** 로그인 전에도 부를 수 있는 주소. */
    private static final Set<String> PUBLIC = Set.of("POST /api/auth/login", "POST /api/auth/password/first",
            "GET /api/auth/me", "GET /api/auth/login-options", "GET /api/meta/codes");
    /** 정비원이 쓸 수 있는 주소. 여기에 없으면 모두 막혀야 한다. */
    private static final Set<String> MECHANIC = Set.of("POST /api/auth/logout", "POST /api/auth/password/change",
            "GET /api/stock/alerts", "GET /api/stock/alerts/{partId}", "GET /api/photos/{id}",
            "POST /api/documents/mine", "GET /api/documents/mine",
            "GET /api/documents/mine/rejected", "GET /api/documents/mine/{id}", "POST /api/documents/mine/{id}/confirm",
            "POST /api/documents/mine/{id}/cancel", "POST /api/documents/mine/{id}/direction",
            "POST /api/documents/mine/{id}/reread",
            "POST /api/documents/mine/{id}/reshoot", "POST /api/documents/mine/{id}/withdraw", "GET /api/shift/mine",
            "POST /api/shift/mine");

    @Autowired
    @Qualifier("requestMappingHandlerMapping")
    RequestMappingHandlerMapping mappings;
    @Autowired
    RetentionJob retentionJob;
    @Autowired
    LoginService loginService;
    @Autowired
    DevPasswordInitializer devPasswordInitializer;
    @Value("${app.auth.dev-password}")
    String devPassword;

    @Test
    void 서버의_모든_주소가_정해_둔_역할에게만_열린다() throws Exception {
        MockHttpSession mech = mechanic();
        MockHttpSession admin = admin();
        List<String> endpoints = endpoints();
        assertThat(endpoints).hasSizeGreaterThan(70).containsAll(PUBLIC).containsAll(MECHANIC);
        for (String endpoint : endpoints) {
            int anonymous = statusOf(endpoint, new MockHttpSession());
            int mechanic = endpoint.endsWith("/logout") ? 200 : statusOf(endpoint, mech);
            if (PUBLIC.contains(endpoint)) {
                // 앞 단계를 안 거쳤거나 입력이 비어 거절될 수는 있어도, 관리팀 전용으로 막힌 것은 아니다
                assertThat(mechanic).as(endpoint).isNotEqualTo(403);
            } else {
                assertThat(anonymous).as("로그인 없이 " + endpoint).isEqualTo(401);
                if (MECHANIC.contains(endpoint)) {
                    assertThat(mechanic).as("정비원 " + endpoint).isNotEqualTo(403);
                } else {
                    assertThat(mechanic).as("정비원 " + endpoint).isEqualTo(403);
                }
            }
        }
        for (String mine : List.of("/api/documents/mine", "/api/shift/mine")) {
            read(admin, mine, 403); // 관리팀은 정비원 화면 주소를 쓰지 않는다
        }
    }

    @Test
    void 개발_설정에서도_비밀번호가_있어야_들어온다() throws Exception {
        assertThat(read(new MockHttpSession(), "/api/auth/login-options").get("devLoginEnabled").asBoolean()).isTrue();
        for (String email : List.of("mech.a@example.com", "admin.a@example.com")) {
            assertThat(call(post("/api/auth/login"), new MockHttpSession(), Map.of("email", email), 400)
                    .get("code").asText()).isEqualTo("INVALID_INPUT");
            assertThat(call(post("/api/auth/login"), new MockHttpSession(),
                    Map.of("email", email, "password", "wrong-one-1"), 401).get("code").asText())
                    .isEqualTo("LOGIN_FAILED");
            assertThat(call(post("/api/auth/login"), new MockHttpSession(),
                    Map.of("email", email, "password", devPassword), 200).get("next").asText()).isEqualTo("DONE");
        }
    }

    @Test
    void 개발용_비밀번호는_비밀번호가_없는_가상_계정에만_들어간다() throws Exception {
        User added = user(Role.MECHANIC); // 화면에서 새로 등록한 사람
        User changed = users.findByEmail("mech.c@example.com").orElseThrow();
        String before = changed.getPasswordHash();
        loginService.initializeDevPassword(changed, "my-own-tool-9");
        users.save(changed);
        User empty = users.findByEmail("mech.b@example.com").orElseThrow();
        jdbc.sql("UPDATE users SET password_hash = NULL WHERE id = :id").param("id", empty.getId()).update();

        devPasswordInitializer.run(null);

        assertThat(call(post("/api/auth/login"), new MockHttpSession(),
                Map.of("email", empty.getEmail(), "password", devPassword), 200).get("next").asText()).isEqualTo("DONE");
        assertThat(call(post("/api/auth/login"), new MockHttpSession(),
                Map.of("email", changed.getEmail(), "password", "my-own-tool-9"), 200).get("next").asText())
                .isEqualTo("DONE");
        assertThat(call(post("/api/auth/login"), new MockHttpSession(),
                Map.of("email", added.getEmail(), "password", devPassword), 401).get("code").asText())
                .isEqualTo("LOGIN_FAILED");
        // 가상 계정은 다른 시험도 쓰므로 되돌린다
        jdbc.sql("UPDATE users SET password_hash = :hash WHERE id = :id").param("hash", before)
                .param("id", changed.getId()).update();
    }

    @Test
    void 사용_중지하면_이미_들어와_있던_로그인도_바로_끝난다() throws Exception {
        User mech = user(Role.MECHANIC);
        MockHttpSession session = login(mech);
        read(session, "/api/stock/alerts");
        call(put("/api/users/" + mech.getId() + "/active"), serverAdmin(), Map.of("active", false), 200);
        assertThat(read(session, "/api/stock/alerts", 401).get("code").asText()).isEqualTo("SESSION_ENDED");
    }

    @Test
    void 비밀번호를_바꾸면_다른_기기의_로그인만_끝난다() throws Exception {
        User mech = user(Role.MECHANIC);
        loginService.initializeTemporaryPassword(mech, "start-here-1");
        users.save(mech);
        MockHttpSession first = new MockHttpSession();
        call(post("/api/auth/login"), first, Map.of("email", mech.getEmail(), "password", "start-here-1"), 200);
        call(post("/api/auth/password/first"), first, Map.of("newPassword", "garage-tool-7"), 200);
        MockHttpSession phone = new MockHttpSession();
        call(post("/api/auth/login"), phone, Map.of("email", mech.getEmail(), "password", "garage-tool-7"), 200);

        assertThat(call(post("/api/auth/password/change"), phone,
                Map.of("currentPassword", "wrong-one-1", "newPassword", "another-tool-8"), 401).get("code").asText())
                .isEqualTo("LOGIN_FAILED");
        call(post("/api/auth/password/change"), phone,
                Map.of("currentPassword", "garage-tool-7", "newPassword", "another-tool-8"), 200);
        read(phone, "/api/stock/alerts");
        assertThat(read(first, "/api/stock/alerts", 401).get("code").asText()).isEqualTo("SESSION_ENDED");
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE target_type = 'USER' AND target_id = %d
                  AND action = 'USER_PASSWORD_CHANGE' AND detail->>'작업' = '본인이 바꾸기'""".formatted(mech.getId())))
                .isEqualTo(1);
    }

    @Test
    void 정한_시간_동안_쓰지_않으면_로그아웃되고_자동_새로고침은_쓴_것으로_치지_않는다() throws Exception {
        MockHttpSession active = admin();
        MockHttpSession idle = admin();
        read(active, "/api/report/dashboard");
        read(idle, "/api/report/dashboard");
        for (int i = 0; i < 3; i++) {
            clock.advance(Duration.ofMinutes(9));
            read(active, "/api/report/dashboard");
            assertThat(mvc.perform(get("/api/report/dashboard").session(idle).header("X-Auto-Refresh", "1"))
                    .andReturn().getResponse().getStatus()).isEqualTo(200);
        }
        clock.advance(Duration.ofMinutes(4)); // 31분째
        read(active, "/api/report/dashboard");
        assertThat(read(idle, "/api/report/dashboard", 401).get("code").asText()).isEqualTo("SESSION_IDLE");
        // 정비원은 근무 내내(12시간) 유지된다
        MockHttpSession mech = mechanic();
        read(mech, "/api/stock/alerts");
        clock.advance(Duration.ofHours(8));
        read(mech, "/api/stock/alerts");
    }

    @Test
    void 들어오고_나가고_틀린_것이_접속기록에_남고_입력값은_남지_않는다() throws Exception {
        User mech = user(Role.MECHANIC);
        loginService.initializeTemporaryPassword(mech, "start-here-1");
        users.save(mech);
        MockHttpSession session = new MockHttpSession();
        call(post("/api/auth/login"), session, Map.of("email", mech.getEmail(), "password", "my-typo-99"), 401);
        call(post("/api/auth/login"), session, Map.of("email", "ghost@example.com", "password", "x"), 401);
        session = login(mech);
        call(post("/api/auth/logout"), session, Map.of(), 200);

        var rows = read(serverAdmin(), "/api/auth/history");
        List<String> mine = new ArrayList<>();
        rows.forEach(r -> {
            if (r.get("userId").asLong() == mech.getId()) {
                mine.add(r.get("event").asText());
            }
        });
        assertThat(mine).containsExactly("LOGOUT", "LOGIN", "PASSWORD_WRONG"); // 최근 것부터
        assertThat(rows.get(0).get("ip").asText()).isEqualTo("127.0.0.1");
        assertThat(rows.toString()).contains("NOT_REGISTERED").doesNotContain("my-typo-99").doesNotContain("ghost@");
    }

    @Test
    void 일년이_지난_접속기록과_판독로그_원문만_지운다() throws Exception {
        long doc = register(mechanic(), "IN");
        retentionJob.clean();
        assertThat(count("SELECT COUNT(*) FROM reading_jobs WHERE document_id = %d AND ai_raw IS NOT NULL"
                .formatted(doc))).isPositive();
        int logs = count("SELECT COUNT(*) FROM audit_logs");
        clock.advance(Duration.ofDays(400)); // 다른 시험이 며칠 뒤 시각으로 남긴 줄까지 기한이 지나게
        assertThat(retentionJob.clean().loginHistory()).isPositive();
        assertThat(count("SELECT COUNT(*) FROM reading_jobs WHERE document_id = %d AND ai_raw IS NOT NULL"
                .formatted(doc))).isZero();
        assertThat(count("SELECT COUNT(*) FROM documents WHERE id = " + doc)).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM audit_logs")).isEqualTo(logs);
        assertThat(count("SELECT COUNT(*) FROM login_history")).isZero();
    }

    @Test
    void 내_정보에_지금_설정된_자동_로그아웃_시간을_알려_준다() throws Exception {
        MockHttpSession admin = admin();
        MockHttpSession server = serverAdmin();
        assertThat(read(admin, "/api/auth/me").get("idleMinutes").asInt()).isEqualTo(30);
        assertThat(read(mechanic(), "/api/auth/me").get("idleMinutes").asInt()).isEqualTo(720);
        try {
            call(put("/api/settings/login.idle_minutes_admin"), server, Map.of("value", "10"), 200);
            // 이미 들어와 있던 로그인에도 바로 적용되고, 알려 주는 시간과 실제로 끝나는 시간이 같다
            assertThat(read(admin, "/api/auth/me").get("idleMinutes").asInt()).isEqualTo(10);
            clock.advance(Duration.ofMinutes(9));
            assertThat(mvc.perform(get("/api/auth/me").session(admin).header("X-Auto-Refresh", "1"))
                    .andReturn().getResponse().getStatus()).isEqualTo(200);
            clock.advance(Duration.ofMinutes(1));
            assertThat(read(admin, "/api/auth/me", 401).get("code").asText()).isEqualTo("SESSION_IDLE");
        } finally {
            call(put("/api/settings/login.idle_minutes_admin"), serverAdmin(), Map.of("value", "30"), 200);
        }
    }

    @Test
    void 접속기록_보관_기간은_일년보다_짧게_둘_수_없다() throws Exception {
        MockHttpSession admin = serverAdmin();
        call(put("/api/settings/login.history_days"), admin, Map.of("value", "364"), 400);
        call(put("/api/settings/login.history_days"), admin, Map.of("value", "365"), 200);
    }

    /** 근무조 없는 정비원은 마감할 수 없고 마감 현황에도 없다. 화면에서만 막고 있었다(기능 시험 문제-4) */
    @Test
    void 정비원은_근무조가_있어야_등록하고_고칠_수_있다() throws Exception {
        MockHttpSession server = serverAdmin();
        String email = "no-shift@example.com";
        assertThat(call(post("/api/users"), server, Map.of("name", "가", "email", email, "role", "MECHANIC",
                "password", "test-only-pass-1"), 400).get("code").asText()).isEqualTo("SHIFT_REQUIRED");
        assertThat(users.findByEmail(email)).isEmpty();

        User mech = user(Role.MECHANIC);
        call(put("/api/users/" + mech.getId()), server, Map.of("name", "가", "email", mech.getEmail(), "role",
                "MECHANIC"), 400);
        assertThat(users.findById(mech.getId()).orElseThrow().getShiftType()).isNotNull();
        // 관리팀은 근무조가 없어도 된다
        User manager = user(Role.ADMIN);
        call(put("/api/users/" + manager.getId()), server, Map.of("name", "나", "email", manager.getEmail(), "role",
                "ADMIN"), 200);
    }

    @Test
    void 자기_역할은_스스로_내릴_수_없다() throws Exception {
        User admin = users.findByEmail("admin.a@example.com").orElseThrow();
        MockHttpSession session = login(admin);
        assertThat(call(put("/api/users/" + admin.getId()), session, Map.of("name", admin.getName(), "email",
                admin.getEmail(), "role", "MECHANIC", "shiftType", "DAY"), 400).get("code")
                .asText()).isEqualTo("SELF_ROLE");
    }

    @Test
    void 서버_관리자는_한_명이고_새로_정하면_앞사람은_관리팀이_된다() throws Exception {
        User original = users.findByEmail("admin.a@example.com").orElseThrow();
        User next = user(Role.ADMIN);
        login(next); // 비밀번호를 정한 사람에게만 넘길 수 있다
        try {
            MockHttpSession before = login(original);
            read(before, "/api/system/health");
            // 서버 관리자가 다른 관리팀에게 직접 넘긴다
            assertThat(designate(before, next).get("role").asText()).isEqualTo("SERVER_ADMIN");
            assertThat(serverAdmins()).containsExactly(next.getId());
            assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE field = 'role' AND before_value = 'SERVER_ADMIN'"
                    + " AND after_value = 'ADMIN' AND target_id = " + original.getId())).isPositive();

            // 넘긴 사람은 바로 로그아웃되고, 다시 들어오면 관리팀이다
            read(before, "/api/users", 401);
            read(login(original), "/api/system/health", 403);
            read(login(original), "/api/users");
            read(login(next), "/api/system/health");

            // 아직 들어올 수 없는 사람에게는 넘기지 못한다. 넘기면 설정을 다룰 사람이 없어진다
            assertThat(call(post("/api/users"), login(next), Map.of("name", "새 서버 관리자", "email",
                    "new-server-admin@example.com", "role", "SERVER_ADMIN"), 400).get("code").asText())
                    .isEqualTo("SERVER_ADMIN_NOT_READY");
            User noPassword = user(Role.ADMIN);
            assertThat(call(put("/api/users/" + noPassword.getId()), login(next), Map.of("name", noPassword.getName(),
                    "email", noPassword.getEmail(), "role", "SERVER_ADMIN"), 400).get("code").asText())
                    .isEqualTo("SERVER_ADMIN_NOT_READY");
            assertThat(serverAdmins()).containsExactly(next.getId());
        } finally {
            if (!serverAdmins().contains(original.getId())) {
                designate(login(next), original);
            }
            // 다른 시험은 admin.a가 서버 관리자라고 본다
        }
        assertThat(serverAdmins()).containsExactly(original.getId());
    }

    @Test
    void 같은_주소의_화면만_iframe으로_감쌀_수_있다() throws Exception {
        // 나란히 보기 오른쪽 화면(같은 앱 iframe)이 배포 서버에서 비어 보이지 않게. DENY면 막히고, 헤더가 없으면 다른 사이트도 감쌀 수 있다
        for (MockHttpSession session : List.of(new MockHttpSession(), admin())) {
            String frameOptions = mvc.perform(get("/api/auth/me").session(session)).andReturn()
                    .getResponse().getHeader("X-Frame-Options");
            assertThat(frameOptions).isEqualTo("SAMEORIGIN");
        }
    }

    @Test
    void 서버_관리자는_관리팀_기능을_쓰고_정비원_화면_주소는_쓰지_않는다() throws Exception {
        MockHttpSession session = serverAdmin();
        for (String url : List.of("/api/users", "/api/documents", "/api/stock", "/api/report/dashboard")) {
            read(session, url);
        }
        read(session, "/api/documents/mine", 403);
    }

    @Test
    void 설정과_계정_지원은_서버_관리자만_쓰고_관리팀은_정비원_목록만_본다() throws Exception {
        User mech = user(Role.MECHANIC);
        User other = user(Role.ADMIN);
        MockHttpSession admin = admin();
        for (String url : List.of("/api/settings", "/api/auth/history", "/api/system/health")) {
            read(admin, url, 403);
            read(serverAdmin(), url);
        }
        call(put("/api/settings/price.tolerance_percent"), admin, Map.of("value", "30"), 403);
        call(post("/api/users"), admin, Map.of("name", "가", "email", "x@example.com", "role", "MECHANIC"), 403);
        call(put("/api/users/" + mech.getId()), admin, Map.of("name", "가", "email", mech.getEmail(), "role",
                "MECHANIC"), 403);
        call(put("/api/users/" + mech.getId() + "/active"), admin, Map.of("active", false), 403);
        call(delete("/api/users/" + mech.getId()), admin, Map.of(), 403);

        read(admin, "/api/users").forEach(u -> assertThat(u.get("role").asText()).isEqualTo("MECHANIC"));
        assertThat(read(serverAdmin(), "/api/users").findValuesAsText("role")).contains("ADMIN", "SERVER_ADMIN");

        long serverAdminId = users.findByEmail("admin.a@example.com").orElseThrow().getId();
        for (long target : List.of(mech.getId(), other.getId(), serverAdminId)) {
            call(post("/api/auth/unlock/" + target), admin, Map.of(), 403);
        }
    }

    private JsonNode designate(MockHttpSession session, User target) throws Exception {
        return call(put("/api/users/" + target.getId()), session, Map.of("name", target.getName(), "email",
                target.getEmail(), "role", "SERVER_ADMIN"), 200);
    }

    private List<Long> serverAdmins() {
        return jdbc.sql("SELECT id FROM users WHERE role = 'SERVER_ADMIN' ORDER BY id").query(Long.class).list();
    }

    private List<String> endpoints() {
        List<String> result = new ArrayList<>();
        mappings.getHandlerMethods().forEach((info, handler) -> {
            for (RequestMethod method : info.getMethodsCondition().getMethods()) {
                for (String path : info.getPatternValues()) {
                    if (path.startsWith("/api")) {
                        result.add(method + " " + path);
                    }
                }
            }
        });
        return result;
    }

    private int statusOf(String endpoint, MockHttpSession session) throws Exception {
        String[] parts = endpoint.split(" ");
        String path = parts[1].replaceAll("\\{[^}]+}", "999999");
        return mvc.perform(MockMvcRequestBuilders.request(HttpMethod.valueOf(parts[0]), path).session(session)
                .with(csrf())).andReturn().getResponse().getStatus();
    }
}
