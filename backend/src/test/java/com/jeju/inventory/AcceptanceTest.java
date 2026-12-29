package com.jeju.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jeju.inventory.document.DocumentRegistrationService;
import com.jeju.inventory.reading.ReadingJobRunner;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.support.MutableClock;
import com.jeju.inventory.support.TestDatabaseConfig;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * PRD 6장 흐름을 실제 API로 끝까지 돌려 보는 시험. 판독은 시뮬레이션(설정값의 예시 결과)으로 한다.
 * 각 시험은 자기 문서를 새로 만들고, 재고·이력은 "전후 차이"로 본다(시험 순서에 기대지 않음).
 * 정비원 배정: A=입고·출고 흐름, B=판독 전 확인·자동 넘김, C=사용 부품 없음 마감, D=출고 등록 다 했음 마감, F=재판독.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(TestDatabaseConfig.class)
class AcceptanceTest {

    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper json;
    @Autowired
    JdbcClient jdbc;
    @Autowired
    ReadingJobRunner readingJobRunner;
    @Autowired
    DocumentRegistrationService registrationService;
    @Autowired
    MutableClock clock;

    @AfterEach
    void resetClock() {
        clock.reset();
    }

    // ───────────── 입고 ─────────────

    @Test
    void 입고_판독부터_승인_승인취소까지() throws Exception {
        MockHttpSession mech = login("mech.a@example.com");
        MockHttpSession admin = login("admin.a@example.com");

        long id = register(mech, "IN");
        readingJobRunner.runPendingNow();

        // 정비원 화면: 판독 결과 4줄, 표준코드 결정 방식이 PRD 예시와 같다
        JsonNode mine = body(mvc.perform(get("/api/documents/mine/" + id).session(mech)));
        assertThat(mine.get("readStatus").asText()).isEqualTo("DONE");
        assertThat(mine.get("vendorName").asText()).isEqualTo("새한상사");
        assertThat(count("SELECT COUNT(*) FROM vendors WHERE name = '새한상사' AND id = " + mine.get("vendorId").asLong()))
                .isEqualTo(1);
        assertThat(methods(mine)).containsExactly("REGISTERED_MATCH", "REGISTERED_MATCH", "CANDIDATE_REQUIRED",
                "NO_RECOMMENDATION");

        ok(post("/api/documents/mine/" + id + "/confirm"), mech);

        // 관리팀 상세: 막는 줄 2개(후보 선택 필요, 미등록 표기) → 승인 불가
        JsonNode detail = adminDetail(admin, id);
        assertThat(detail.get("status").asText()).isEqualTo("REVIEW_PENDING");
        assertThat(detail.get("canApprove").asBoolean()).isFalse();
        assertThat(detail.get("blockingLineCount").asInt()).isEqualTo(2);
        assertThat(item(detail, 1).at("/part/code").asText()).isEqualTo("BRK-D2-002"); // 새한상사 고정 별칭(챔버 FR 에어로시티)
        assertThat(item(detail, 1).get("referenceSource").asText()).isEqualTo("INITIAL");
        assertThat(codes(item(detail, 3).get("candidates")))
                .containsExactly("FLT-D1-002", "FLT-D2-002", "FLT-D3-002", "FLT-E1-001", "FLT-E2-002", "FLT-E3-001"); // v4 에어필터는 디젤 3·전기 3

        JsonNode blocked = body(mvc.perform(post("/api/documents/" + id + "/approve").session(admin).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(versionBody(detail))), 409);
        assertThat(blocked.get("code").asText()).isEqualTo("APPROVAL_BLOCKED");

        // 후보 고르기(기억하기) → 이 거래처 고정 별칭이 생긴다
        int aliasesBefore = count("SELECT COUNT(*) FROM aliases");
        long airFilter = partId("FLT-D1-002");
        detail = send(put("/api/documents/" + id + "/items/" + item(detail, 3).get("id").asLong() + "/part"),
                admin, Map.of("version", detail.get("version").asLong(), "partId", airFilter, "remember", true));
        assertThat(item(detail, 3).get("mappingMethod").asText()).isEqualTo("MANAGER_SELECTED");
        assertThat(count("SELECT COUNT(*) FROM aliases")).isEqualTo(aliasesBefore + 1);
        // 사유 칸(reason)은 사람이 입력한 사유 전용. 어떤 작업이었는지·어느 문서에서 배웠는지는 상세에
        String docNo = detail.get("docNo").asText();
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'ITEM_UPDATE'
                  AND field = 'part' AND after_value = 'FLT-D1-002' AND reason IS NULL
                  AND detail->>'작업' = '표준코드 지정'""".formatted(id))).isEqualTo(1);
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE action = 'ALIAS_CREATE' AND target_label = '에어 필타'
                  AND reason IS NULL AND detail->>'작업' = '표준코드 지정' AND detail->>'출처문서' = '%s'
                  AND detail->>'고정거래처' = '새한상사'""".formatted(docNo))).isEqualTo(1);
        assertThat(count("""
                SELECT COUNT(*) FROM aliases a JOIN vendors v ON v.id = a.fixed_vendor_id
                WHERE a.alias_text = '에어 필타' AND a.fixed_part_id = %d AND v.name = '새한상사'
                  AND a.source = 'OPERATION'""".formatted(airFilter))).isEqualTo(1);

        // 오래된 version으로 고치면 거절(다른 사람이 먼저 고침)
        JsonNode stale = body(mvc.perform(put("/api/documents/" + id + "/items/"
                        + item(detail, 4).get("id").asLong() + "/not-part").session(admin).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("version", 0, "notPart", true)))), 409);
        assertThat(stale.get("code").asText()).isEqualTo("STALE_VERSION");

        detail = send(put("/api/documents/" + id + "/items/" + item(detail, 4).get("id").asLong()
                + "/not-part"), admin, Map.of("version", detail.get("version").asLong(), "notPart", true));
        assertThat(detail.get("canApprove").asBoolean()).isTrue();

        // 승인 → 재고 반영(stock_view)
        long padE2 = partId("BRK-D2-002"); // 1줄(챔버)
        BigDecimal padBefore = confirmedIn(padE2);
        BigDecimal airBefore = confirmedIn(airFilter);
        BigDecimal otherBefore = confirmedIn(partId("FLT-D2-002"));
        detail = send(post("/api/documents/" + id + "/approve"), admin,
                Map.of("version", detail.get("version").asLong()));
        assertThat(detail.get("status").asText()).isEqualTo("CONFIRMED");
        assertThat(confirmedIn(padE2)).isEqualByComparingTo(padBefore.add(new BigDecimal("4")));
        assertThat(confirmedIn(airFilter)).isEqualByComparingTo(airBefore.add(new BigDecimal("3")));
        assertThat(confirmedIn(partId("FLT-D2-002"))).isEqualByComparingTo(otherBefore); // 고르지 않은 후보는 그대로
        assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'DOC_APPROVE'"
                .formatted(id))).isEqualTo(1);
        // 승인 줄에 그때 기준값을 남긴다(기준이 바뀌어도 예전 줄은 그때 기준대로)
        String approveDetail = jdbc.sql("SELECT detail::text FROM audit_logs WHERE document_id = :id AND action = 'DOC_APPROVE'")
                .param("id", id).query(String.class).single();
        assertThat(approveDetail).containsPattern("단가오차기준_퍼센트\"\\s*:\\s*\"?11\\b");

        // 승인 취소: 사유 없으면 거절, 있으면 검토 대기로 돌아가고 재고도 돌아간다
        JsonNode noReason = body(mvc.perform(post("/api/documents/" + id + "/unapprove").session(admin)
                .with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("version", detail.get("version").asLong())))), 400);
        assertThat(noReason.get("code").asText()).isEqualTo("REASON_REQUIRED");
        detail = send(post("/api/documents/" + id + "/unapprove"), admin,
                Map.of("version", detail.get("version").asLong(), "reason", "수량 다시 확인"));
        assertThat(detail.get("status").asText()).isEqualTo("REVIEW_PENDING");
        assertThat(confirmedIn(padE2)).isEqualByComparingTo(padBefore);
        assertThat(jdbc.sql("SELECT reason FROM audit_logs WHERE document_id = :id AND action = 'DOC_UNAPPROVE'")
                .param("id", id).query(String.class).single()).isEqualTo("수량 다시 확인");

        // 같은 거래처 두 번째 명세서: 기억한 별칭으로 "에어 필타"가 바로 연결된다
        long second = register(mech, "IN");
        readingJobRunner.runPendingNow();
        JsonNode again = body(mvc.perform(get("/api/documents/mine/" + second).session(mech)));
        assertThat(methods(again).get(2)).isEqualTo("REGISTERED_MATCH");
        ok(post("/api/documents/mine/" + second + "/cancel"), mech, Map.of("reason", "같은 명세서 두 번 등록"));
    }

    // ───────────── 출고 ─────────────

    @Test
    void 출고_차량_조건으로_코드를_고르고_AI_추천을_승인한다() throws Exception {
        MockHttpSession mech = login("mech.a@example.com");
        MockHttpSession admin = login("admin.a@example.com");

        // 예시의 "브레끼 라이닝"은 등록된 이름과 아주 비슷해 서버가 바로 고친다(2026-12-29).
        // AI 추천은 등록된 이름과 비슷하지 않은 품명으로 본다
        String key = SettingKey.SIMULATION_RESULT_OUT.key();
        String sample = jdbc.sql("SELECT value FROM settings WHERE key = :k").param("k", key)
                .query(String.class).single();
        assertThat(sample).contains("브레끼 라이닝");
        jdbc.sql("UPDATE settings SET value = :v WHERE key = :k").param("k", key)
                .param("v", sample.replace("브레끼 라이닝", "라이닝 브레끼")).update();
        long id;
        try {
            id = register(mech, "OUT");
            readingJobRunner.runPendingNow();
        } finally {
            jdbc.sql("UPDATE settings SET value = :v WHERE key = :k").param("k", key).param("v", sample).update();
        }
        ok(post("/api/documents/mine/" + id + "/confirm"), mech);

        JsonNode detail = adminDetail(admin, id);
        assertThat(detail.at("/vehicle/plateNo").asText()).isEqualTo("79아3172");
        assertThat(detail.at("/vehicle/typeCode").asText()).isEqualTo("D1");
        assertThat(methods(detail)).containsExactly("REGISTERED_MATCH", "REGISTERED_WITH_VEHICLE", "AI_RECOMMENDED",
                "REGISTERED_WITH_VEHICLE");
        assertThat(item(detail, 2).at("/part/code").asText()).isEqualTo("FLT-D1-001");
        assertThat(item(detail, 4).at("/part/code").asText()).isEqualTo("ELC-D1-006");
        List<String> recs = new ArrayList<>();
        item(detail, 3).get("recommendations").forEach(r -> recs.add(r.get("name").asText()));
        assertThat(recs).containsExactly("브레이크 라이닝", "브레이크 챔버", "브레이크 패드"); // 디젤(D1)은 패드 대신 라이닝(DB v4)

        // 추천 승인 → 차량 조건으로 코드가 정해지고 별칭을 배운다
        detail = send(post("/api/documents/" + id + "/items/" + item(detail, 3).get("id").asLong()
                        + "/recommendation"), admin,
                Map.of("version", detail.get("version").asLong(), "kindName", "브레이크 라이닝"));
        assertThat(item(detail, 3).get("mappingMethod").asText()).isEqualTo("AI_APPROVED");
        assertThat(item(detail, 3).at("/part/code").asText()).isEqualTo("BRK-D1-001");
        assertThat(count("SELECT COUNT(*) FROM aliases WHERE alias_text = '라이닝 브레끼' AND active")).isEqualTo(1);
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'ITEM_UPDATE'
                  AND after_value = 'BRK-D1-001' AND reason IS NULL AND detail->>'작업' = 'AI 추천 승인'"""
                .formatted(id))).isEqualTo(1);
        assertThat(detail.get("canApprove").asBoolean()).isTrue();

        long pad = partId("BRK-D1-001");
        BigDecimal outBefore = jdbc.sql("SELECT confirmed_out FROM stock_view WHERE part_id = :id")
                .param("id", pad).query(BigDecimal.class).single();
        detail = send(post("/api/documents/" + id + "/approve"), admin,
                Map.of("version", detail.get("version").asLong()));
        assertThat(detail.get("status").asText()).isEqualTo("CONFIRMED");
        assertThat(jdbc.sql("SELECT confirmed_out FROM stock_view WHERE part_id = :id").param("id", pad)
                .query(BigDecimal.class).single()).isEqualByComparingTo(outBefore.add(BigDecimal.ONE));
    }

    // ───────────── 정비원 확인 ─────────────

    @Test
    void 판독이_끝나기_전에는_정비원이_확인할_수_없다() throws Exception {
        MockHttpSession mech = login("mech.b@example.com");
        long id = register(mech, "IN");
        JsonNode error = body(mvc.perform(post("/api/documents/mine/" + id + "/confirm").session(mech).with(csrf())), 409);
        assertThat(error.get("code").asText()).isEqualTo("READ_NOT_FINISHED");
        readingJobRunner.runPendingNow();
        ok(post("/api/documents/mine/" + id + "/cancel"), mech, Map.of("reason", "시험"));
    }

    @Test
    void 정비원_확인_기한이_지나면_검토_대기로_자동으로_넘어가고_이력이_남는다() throws Exception {
        MockHttpSession mech = login("mech.b@example.com");
        long id = register(mech, "IN");
        readingJobRunner.runPendingNow();

        registrationService.autoForwardOverdue();
        assertThat(docStatus(id)).isEqualTo("MECHANIC_PENDING"); // 기한 전에는 그대로

        // 기한은 판독이 끝난 뒤 3분(설정값). 시험이 도는 동안에도 실제 시간이 흘러서 30초 여유를 둔다
        clock.advance(Duration.ofSeconds(150));
        registrationService.autoForwardOverdue();
        assertThat(docStatus(id)).isEqualTo("MECHANIC_PENDING");
        clock.advance(Duration.ofSeconds(31));
        registrationService.autoForwardOverdue();
        assertThat(docStatus(id)).isEqualTo("REVIEW_PENDING");
        assertThat(jdbc.sql("SELECT auto_forwarded FROM documents WHERE id = :id").param("id", id)
                .query(Boolean.class).single()).isTrue();
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'DOC_AUTO_FORWARD'
                  AND user_id IS NULL""".formatted(id))).isEqualTo(1);

        JsonNode detail = adminDetail(login("admin.a@example.com"), id);
        List<String> docChecks = new ArrayList<>();
        detail.get("checks").forEach(c -> docChecks.add(c.get("code").asText()));
        assertThat(docChecks).contains("MECHANIC_UNCONFIRMED");
    }

    // ───────────── 근무조 마감 ─────────────

    @Test
    void 사용_부품_없음은_출고가_없을_때만() throws Exception {
        clock.advanceTo(LocalTime.of(13, 30)); // 주간 근무조가 마감할 수 있는 시간
        MockHttpSession mech = login("mech.c@example.com");
        JsonNode current = body(mvc.perform(get("/api/shift/mine").session(mech))).get(0);
        assertThat(current.get("canNoUsage").asBoolean()).isTrue();
        JsonNode closed = send(post("/api/shift/mine"), mech,
                Map.of("shiftDate", current.get("shiftDate").asText(), "result", "NO_USAGE"));
        assertThat(closed.at("/closing/result").asText()).isEqualTo("NO_USAGE");
        assertThat(count("SELECT COUNT(*) FROM shift_closings sc JOIN users u ON u.id = sc.user_id "
                + "WHERE u.email = 'mech.c@example.com' AND sc.result = 'NO_USAGE'")).isEqualTo(1);
        // 첫 마감도 수정이력에 남는다: 누가, 무엇으로(전 없음 → 사용 부품 없음), 근거(출고 0건, 그때 마감 기한)
        assertThat(shiftAudit("mech.c@example.com", "SHIFT_CLOSE")).isEqualTo(1);
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs a JOIN users u ON u.id = a.user_id
                WHERE u.email = 'mech.c@example.com' AND a.action = 'SHIFT_CLOSE' AND a.before_value IS NULL
                  AND a.after_value = 'NO_USAGE' AND a.detail->>'출고건수' = '0'
                  AND a.detail->>'마감기한' IS NOT NULL""")).isEqualTo(1);

        // 같은 결과를 다시 눌러도 줄이 늘지 않는다(바뀐 것이 없으므로)
        send(post("/api/shift/mine"), mech,
                Map.of("shiftDate", current.get("shiftDate").asText(), "result", "NO_USAGE"));
        assertThat(shiftAudit("mech.c@example.com", "SHIFT_CLOSE")).isEqualTo(1);
        assertThat(shiftAudit("mech.c@example.com", "SHIFT_CLOSE_CHANGE")).isZero();
    }

    @Test
    void 출고_등록_다_했음은_정비원_확인_대기가_있어도_된다() throws Exception {
        clock.advanceTo(LocalTime.of(23, 30)); // 야간 근무조가 마감할 수 있는 시간
        MockHttpSession mech = login("mech.d@example.com");
        String shiftDate = body(mvc.perform(get("/api/shift/mine").session(mech))).get(0)
                .get("shiftDate").asText();
        // 출고가 하나도 없으면 "출고 등록 다 했음"은 안 된다
        assertThat(fail(post("/api/shift/mine"), mech, Map.of("shiftDate", shiftDate, "result", "REGISTERED_ALL"),
                409).get("code").asText()).isEqualTo("NO_OUT_DOCUMENT");

        register(mech, "OUT");
        readingJobRunner.runPendingNow();
        assertThat(fail(post("/api/shift/mine"), mech, Map.of("shiftDate", shiftDate, "result", "NO_USAGE"),
                409).get("code").asText()).isEqualTo("OUT_DOCUMENT_EXISTS");
        assertThat(shiftAudit("mech.d@example.com", "SHIFT_CLOSE")).isZero(); // 거절된 시도는 마감이 아님

        // 확인하지 않은 출고가 있어도 마감할 수 있다(PRD v0.16, R-38)
        JsonNode closed = send(post("/api/shift/mine"), mech,
                Map.of("shiftDate", shiftDate, "result", "REGISTERED_ALL"));
        assertThat(closed.get("pendingMechanicCount").asInt()).isEqualTo(1);
        assertThat(closed.at("/closing/outCount").asInt()).isEqualTo(1);
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs a JOIN users u ON u.id = a.user_id
                WHERE u.email = 'mech.d@example.com' AND a.action = 'SHIFT_CLOSE'
                  AND a.after_value = 'REGISTERED_ALL' AND a.detail->>'출고건수' = '1'""")).isEqualTo(1);
    }

    @Test
    void 재판독하면_지운_품목이_이력에_남고_사유_칸은_비어_있다() throws Exception {
        MockHttpSession mech = login("mech.f@example.com");
        MockHttpSession admin = login("admin.a@example.com");
        long id = register(mech, "IN");
        readingJobRunner.runPendingNow();
        ok(post("/api/documents/mine/" + id + "/confirm"), mech);

        JsonNode detail = adminDetail(admin, id);
        send(post("/api/documents/" + id + "/reread"), admin, Map.of("version", detail.get("version").asLong()));
        readingJobRunner.runPendingNow();

        assertThat(adminDetail(admin, id).get("items")).hasSize(4);
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'ITEM_DELETE'
                  AND reason IS NULL AND detail->>'작업' = '다시 읽기'""".formatted(id))).isEqualTo(4);
        assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'DOC_REREAD'"
                .formatted(id))).isEqualTo(1);
        // 시스템이 붙이던 작업 이름은 어떤 줄의 사유 칸에도 없다
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE reason IN ('다시 읽기', '구분 변경', '차량번호 변경',
                  '거래처 변경', '부품종류 지정', '표준코드 지정', 'AI 추천 승인')""")).isZero();
    }

    // ───────────── 권한·그대로여야 하는 것 ─────────────

    @Test
    void 권한_로그인_없음_정비원과_관리팀_구분() throws Exception {
        mvc.perform(get("/api/documents/mine")).andExpect(status().isUnauthorized());
        MockHttpSession mech = login("mech.e@example.com");
        mvc.perform(get("/api/documents").session(mech)).andExpect(status().isForbidden());
        MockHttpSession admin = login("admin.b@example.com");
        mvc.perform(get("/api/documents/mine").session(admin)).andExpect(status().isForbidden());
        // 서버 상태 점검은 서버 관리자(admin.a)만
        mvc.perform(get("/api/system/health").session(admin)).andExpect(status().isForbidden());
        JsonNode health = body(mvc.perform(get("/api/system/health").session(login("admin.a@example.com"))));
        assertThat(health.get("database").asBoolean()).isTrue();
        assertThat(health.get("aiApiKeySet").asBoolean()).isFalse();
    }

    @Test
    void 없는_주소는_서버_오류가_아니라_404() throws Exception {
        JsonNode error = body(mvc.perform(get("/api/no-such-thing").session(login("admin.b@example.com"))), 404);
        assertThat(error.get("code").asText()).isEqualTo("NOT_FOUND");
    }

    @Test
    void 등록되지_않은_이메일은_로그인할_수_없다() throws Exception {
        JsonNode error = body(mvc.perform(post("/api/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"nobody@example.com\",\"password\":\"test-only-pass-1\"}")), 401);
        assertThat(error.get("code").asText()).isEqualTo("LOGIN_FAILED");
    }

    @Test
    void 정비원은_다른_정비원의_문서를_볼_수_없다() throws Exception {
        long id = register(login("mech.e@example.com"), "IN");
        mvc.perform(get("/api/documents/mine/" + id).session(login("mech.f@example.com")))
                .andExpect(status().isForbidden());
        readingJobRunner.runPendingNow();
    }

    @Test
    void 초기_데이터_DB_v4_개수() {
        assertThat(count("SELECT COUNT(*) FROM vehicles")).isGreaterThanOrEqualTo(90);
        assertThat(count("SELECT COUNT(*) FROM parts")).isGreaterThanOrEqualTo(193);
        assertThat(count("SELECT COUNT(*) FROM part_kinds")).isEqualTo(92);
        // DB v4.3 별칭 302개는 모두 초기 등록. 시험 중 배운 별칭은 더해질 수 있다
        assertThat(count("SELECT COUNT(*) FROM aliases WHERE source = 'INITIAL'")).isEqualTo(302);
        assertThat(count("SELECT COUNT(*) FROM aliases")).isGreaterThanOrEqualTo(302);
        assertThat(count("SELECT COUNT(*) FROM vendors")).isGreaterThanOrEqualTo(49);
        // 바꿀 말이 빈 34번(L/R 지우기)까지 들어가야 34개
        assertThat(count("SELECT COUNT(*) FROM synonyms")).isEqualTo(34);
    }

    // ───────────── 도우미 ─────────────

    MockHttpSession login(String email) throws Exception {
        MockHttpSession session = new MockHttpSession();
        mvc.perform(post("/api/auth/login").session(session).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("email", email, "password", "test-only-pass-1")))).andExpect(status().isOk());
        return session;
    }

    long register(MockHttpSession mech, String direction) throws Exception {
        MockMultipartFile photo = new MockMultipartFile("photo", "doc.jpg", "image/jpeg",
                new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 1, 2, 3});
        JsonNode created = body(mvc.perform(multipart("/api/documents/mine").file(photo).param("direction", direction)
                .session(mech).with(csrf())));
        return created.get("id").asLong();
    }

    JsonNode adminDetail(MockHttpSession admin, long id) throws Exception {
        return body(mvc.perform(get("/api/documents/" + id).session(admin)));
    }

    JsonNode send(MockHttpServletRequestBuilder request, MockHttpSession session, Object payload) throws Exception {
        return body(mvc.perform(request.session(session).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(payload))));
    }

    void ok(MockHttpServletRequestBuilder request, MockHttpSession session) throws Exception {
        mvc.perform(request.session(session).with(csrf())).andExpect(status().isOk());
    }

    void ok(MockHttpServletRequestBuilder request, MockHttpSession session, Object payload) throws Exception {
        send(request, session, payload);
    }

    JsonNode fail(MockHttpServletRequestBuilder request, MockHttpSession session, Object payload, int expected)
            throws Exception {
        return body(mvc.perform(request.session(session).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(payload))), expected);
    }

    JsonNode body(org.springframework.test.web.servlet.ResultActions result) throws Exception {
        return body(result, 200);
    }

    JsonNode body(org.springframework.test.web.servlet.ResultActions result, int expected) throws Exception {
        MvcResult r = result.andReturn();
        String text = r.getResponse().getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
        assertThat(r.getResponse().getStatus()).as(text).isEqualTo(expected);
        return json.readTree(text);
    }

    String versionBody(JsonNode detail) throws Exception {
        return json.writeValueAsString(Map.of("version", detail.get("version").asLong()));
    }

    static JsonNode item(JsonNode doc, int lineNo) {
        for (JsonNode i : doc.get("items")) {
            if (i.get("lineNo").asInt() == lineNo) {
                return i;
            }
        }
        throw new AssertionError("줄 " + lineNo + " 없음");
    }

    static List<String> methods(JsonNode doc) {
        List<String> list = new ArrayList<>();
        doc.get("items").forEach(i -> list.add(i.get("mappingMethod").asText()));
        return list;
    }

    static List<String> codes(JsonNode candidates) {
        List<String> list = new ArrayList<>();
        candidates.forEach(c -> list.add(c.get("code").asText()));
        return list;
    }

    int shiftAudit(String email, String action) {
        return count("SELECT COUNT(*) FROM audit_logs a JOIN users u ON u.id = a.user_id WHERE u.email = '%s' AND a.action = '%s'"
                .formatted(email, action));
    }

    int count(String sql) {
        return jdbc.sql(sql).query(Integer.class).single();
    }

    long partId(String code) {
        return jdbc.sql("SELECT id FROM parts WHERE code = :c").param("c", code).query(Long.class).single();
    }

    BigDecimal confirmedIn(long partId) {
        return jdbc.sql("SELECT confirmed_in FROM stock_view WHERE part_id = :id").param("id", partId)
                .query(BigDecimal.class).single();
    }

    String docStatus(long id) {
        return jdbc.sql("SELECT status FROM documents WHERE id = :id").param("id", id).query(String.class).single();
    }
}
