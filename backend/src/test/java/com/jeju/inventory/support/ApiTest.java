package com.jeju.inventory.support;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jeju.inventory.reading.ReadingJobRunner;
import com.jeju.inventory.user.Role;
import com.jeju.inventory.user.ShiftType;
import com.jeju.inventory.user.User;
import com.jeju.inventory.user.UserRepository;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** API 시험이 함께 쓰는 준비물. 시험마다 자기 사용자를 새로 만들어 다른 시험의 문서·마감과 섞이지 않게 한다. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(TestDatabaseConfig.class)
public abstract class ApiTest {

    private static final AtomicInteger SEQ = new AtomicInteger();
    private static final String PASSWORD = "test-only-pass-1";
    /** 시험마다 로그인하므로 계산이 가벼운 값(4)으로 만든다. 실제 서버는 12를 쓴다. */
    private static final String PASSWORD_HASH = new BCryptPasswordEncoder(4).encode(PASSWORD);

    @Autowired
    protected MockMvc mvc;
    @Autowired
    protected ObjectMapper json;
    @Autowired
    protected JdbcClient jdbc;
    @Autowired
    protected ReadingJobRunner readingJobRunner;
    @Autowired
    protected MutableClock clock;
    @Autowired
    protected UserRepository users;

    @AfterEach
    void resetClock() {
        clock.reset();
    }

    protected User user(Role role) {
        return users.save(new User("시험 " + SEQ.incrementAndGet(), "api-test-" + getClass().getSimpleName().toLowerCase()
                + "-" + SEQ.get() + "@example.com", role, role == Role.MECHANIC ? ShiftType.DAY : null));
    }

    protected MockHttpSession login(User user) throws Exception {
        // 시험이 정한 비밀번호가 있어도 시험용으로 바꿔 들어온다. 같은 값이면 먼저 들어온 로그인이 끝나지 않게 그대로 둔다
        jdbc.sql("""
                UPDATE users SET password_hash = :hash, password_temporary = false
                WHERE id = :id AND password_hash IS DISTINCT FROM :hash""")
                .param("hash", PASSWORD_HASH).param("id", user.getId()).update();
        MockHttpSession session = new MockHttpSession();
        call(post("/api/auth/login"), session, Map.of("email", user.getEmail(), "password", PASSWORD), 200);
        return session;
    }

    protected MockHttpSession admin() throws Exception {
        return login(user(Role.ADMIN));
    }

    /** 가상 데이터의 서버 관리자(admin.a). 한 명뿐이라 새로 만들지 않는다. */
    protected MockHttpSession serverAdmin() throws Exception {
        return login(users.findByEmail("admin.a@example.com").orElseThrow());
    }

    protected MockHttpSession mechanic() throws Exception {
        return login(user(Role.MECHANIC));
    }

    protected JsonNode read(MockHttpSession session, String url) throws Exception {
        return read(session, url, 200);
    }

    protected JsonNode read(MockHttpSession session, String url, int expected) throws Exception {
        return result(mvc.perform(get(url).session(session)).andReturn(), expected);
    }

    protected JsonNode call(MockHttpServletRequestBuilder request, MockHttpSession session, Object body, int expected)
            throws Exception {
        return result(mvc.perform(request.session(session).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(body))).andReturn(), expected);
    }

    protected JsonNode upload(MockHttpSession session, String url, String fileName, byte[] bytes,
                              Map<String, String> params, int expected) throws Exception {
        var request = multipart(url).file(new MockMultipartFile("file", fileName, "application/octet-stream", bytes));
        params.forEach(request::param);
        return result(mvc.perform(request.session(session).with(csrf())).andReturn(), expected);
    }

    protected JsonNode photo(MockHttpSession session, String url, Map<String, String> params, int expected)
            throws Exception {
        var request = multipart(url).file(new MockMultipartFile("photo", "doc.jpg", "image/jpeg",
                new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 1, 2, 3}));
        params.forEach(request::param);
        return result(mvc.perform(request.session(session).with(csrf())).andReturn(), expected);
    }

    /** 등록하고 판독까지 끝낸 문서 번호(id). */
    protected long register(MockHttpSession mechanic, String direction) throws Exception {
        long id = photo(mechanic, "/api/documents/mine", Map.of("direction", direction), 200).get("id").asLong();
        readingJobRunner.runPendingNow();
        return id;
    }

    protected int count(String sql) {
        return jdbc.sql(sql).query(Integer.class).single();
    }

    protected byte[] download(MockHttpSession session, String url) throws Exception {
        MvcResult r = mvc.perform(get(url).session(session)).andReturn();
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        assertThat(r.getResponse().getHeader("Content-Disposition")).startsWith("attachment");
        return r.getResponse().getContentAsByteArray();
    }

    protected JsonNode result(MvcResult r, int expected) throws Exception {
        String text = r.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(r.getResponse().getStatus()).as(text).isEqualTo(expected);
        return text.isEmpty() ? json.nullNode() : json.readTree(text);
    }
}
