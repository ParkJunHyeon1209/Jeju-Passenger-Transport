package com.jeju.inventory.seed;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.support.ApiTest;
import com.jeju.inventory.user.User;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.TestPropertySource;

/** npm run db:sample 이 넣는 가상 입출고 기록. 재고 합계를 보므로 다른 시험과 섞이지 않는 DB를 따로 쓴다. */
@TestPropertySource(properties = "test.own-database=sample_documents")
class SampleDocumentLoaderTest extends ApiTest {

    @Autowired
    private SampleDocumentLoader loader;

    private LocalDate today;

    /** 이미 쓰던 개발 DB처럼, 7일 전에 문서번호를 5번까지 썼고 정비팀장 A가 3일 전을 마감해 둔 상태에서 넣는다. */
    @BeforeEach
    void load() {
        today = LocalDate.now(clock);
        if (count("SELECT COUNT(*) FROM documents") == 0) {
            jdbc.sql("INSERT INTO doc_no_counters (day, last_seq) VALUES (:day, 5)")
                    .param("day", today.minusDays(7)).update();
            jdbc.sql("""
                    INSERT INTO shift_closings (user_id, shift_date, shift_type, result, out_count, closed_at, processed_by)
                    VALUES (:id, :day, 'DAY', 'NO_USAGE', 0, now(), :id)""")
                    .param("id", mechanic("a").getId()).param("day", today.minusDays(3)).update();
            assertThat(loader.load()).isEqualTo(30);
        }
    }

    @Test
    void 주간과_야간_정비원이_맡은_역할대로_한_사람당_5건씩_들어간다() {
        Map<String, String> perUser = new TreeMap<>();
        jdbc.sql("""
                SELECT u.name, COUNT(*) FILTER (WHERE d.direction = 'IN') AS ins,
                       COUNT(*) FILTER (WHERE d.direction = 'OUT') AS outs
                FROM documents d JOIN users u ON u.id = d.registered_by GROUP BY u.name""")
                .query((rs, i) -> perUser.put(rs.getString(1), "입고 " + rs.getInt(2) + ", 출고 " + rs.getInt(3))).list();
        assertThat(perUser).isEqualTo(new TreeMap<>(Map.of(
                "정비팀장 A", "입고 2, 출고 3", "정비원 B", "입고 5, 출고 0", "정비원 C", "입고 0, 출고 5",
                "정비원 D", "입고 3, 출고 2", "정비원 E", "입고 5, 출고 0", "정비원 F", "입고 0, 출고 5")));
        assertThat(count("""
                SELECT COUNT(*) FROM documents d JOIN users u ON u.id = d.registered_by
                WHERE CAST(d.registered_at AT TIME ZONE 'Asia/Seoul' AS time) >= '14:00' AND u.shift_type = 'DAY'
                   OR CAST(d.registered_at AT TIME ZONE 'Asia/Seoul' AS time) < '14:00' AND u.shift_type = 'NIGHT'
                   OR d.shift_date <> CAST(d.registered_at AT TIME ZONE 'Asia/Seoul' AS date)""")).isZero();
    }

    @Test
    void 지난_7일_기록이고_30건_모두_승인까지_끝나_있다() {
        assertThat(count("SELECT COUNT(*) FROM documents WHERE status = 'CONFIRMED'")).isEqualTo(30);
        assertThat(count("SELECT COUNT(*) FROM documents WHERE status <> 'CONFIRMED'")).isZero();
        assertThat(jdbc.sql("SELECT MIN(doc_date) FROM documents").query(LocalDate.class).single())
                .isEqualTo(today.minusDays(7));
        assertThat(jdbc.sql("SELECT MAX(doc_date) FROM documents").query(LocalDate.class).single())
                .isEqualTo(today.minusDays(1));
        assertThat(count("SELECT COUNT(*) FROM documents WHERE approved_at > now() OR approved_at <= registered_at"
                + " OR mechanic_confirmed_at > mechanic_deadline_at")).isZero();
    }

    @Test
    void 재고와_결산_화면에_정해_둔_값이_나온다() throws Exception {
        MockHttpSession admin = login(account("admin.a"));
        Map<String, Integer> states = new TreeMap<>();
        Map<String, String> onHand = new TreeMap<>();
        for (JsonNode row : read(admin, "/api/stock")) {
            states.merge(row.get("status").asText(), 1, Integer::sum);
            onHand.put(row.get("code").asText(), row.get("onHand").decimalValue().stripTrailingZeros().toPlainString());
        }
        assertThat(states).isEqualTo(new TreeMap<>(Map.of("NORMAL", 162, "SHORTAGE", 30, "NEGATIVE", 1)));
        // DB v4.3 기초재고 + 가상 입출고(엔진오일·부동액은 L로 셈: 200 + 4드럼 800 - 17L × 3, 200 + 2드럼 400 - 10). BRK-E1-001은 기초재고 0에서 1개 출고라 음수 재고 예시
        assertThat(onHand).containsEntry("BRK-E1-001", "-1").containsEntry("OIL-IC-001", "949").containsEntry("OIL-ALL-004", "590")
                .containsEntry("FLT-D1-001", "28").containsEntry("BRK-D2-002", "5").containsEntry("OIL-ALL-003", "5")
                .containsEntry("FLT-D3-002", "9");

        JsonNode settlement = read(admin, "/api/report/settlement?from=" + today.minusDays(7) + "&to=" + today);
        assertThat(settlement.get("totalInAmount").asInt()).isEqualTo(8_560_727);
        assertThat(settlement.get("totalInAmountWithVat").asInt()).isEqualTo(9_416_796);
        assertThat(settlement.get("unconfirmedCount").asInt()).isZero();
    }

    @Test
    void 첫_화면에_처리할_일이_남지_않는다() throws Exception {
        JsonNode dashboard = read(login(account("admin.a")), "/api/report/dashboard");
        for (String left : List.of("reviewPending", "mechanicPending", "openRejected", "unclosedShifts")) {
            assertThat(dashboard.get(left).asInt()).as(left).isZero();
        }
    }

    @Test
    void 근무조_마감이_모두_들어가고_먼저_한_마감은_그대로다() {
        assertThat(closings("b", "NO_USAGE")).isEqualTo(7);
        assertThat(closings("e", "NO_USAGE")).isEqualTo(7);
        assertThat(closings("c", "REGISTERED_ALL")).isEqualTo(5);
        assertThat(closings("f", "REGISTERED_ALL")).isEqualTo(5);
        assertThat(count("SELECT COUNT(*) FROM shift_closings")).isEqualTo(42); // 6명 × 7일
        assertThat(count("SELECT COUNT(*) FROM shift_closings WHERE closed_at::date = now()::date AND user_id = "
                + mechanic("a").getId() + " AND result = 'NO_USAGE'")).isEqualTo(1); // 먼저 해 둔 3일 전 마감
    }

    @Test
    void 안내_그림은_등록한_정비원과_관리팀만_연다() throws Exception {
        long photo = jdbc.sql("SELECT photo_id FROM documents WHERE registered_by = :id LIMIT 1")
                .param("id", mechanic("c").getId()).query(Long.class).single();
        String url = "/api/photos/" + photo;
        for (String who : List.of("mech.c", "admin.a")) {
            var response = mvc.perform(get(url)
                    .session(login(account(who)))).andReturn().getResponse();
            assertThat(response.getStatus()).isEqualTo(200);
            assertThat(response.getContentType()).isEqualTo("image/png");
            assertThat(response.getContentAsByteArray()).startsWith(0x89, 'P', 'N', 'G');
        }
        read(login(account("mech.f")), url, 403);
    }

    @Test
    void 두_번_실행해도_늘지_않고_문서번호는_쓰던_번호_다음부터_매긴다() {
        assertThat(loader.load()).isZero();
        assertThat(count("SELECT COUNT(*) FROM documents")).isEqualTo(30);
        assertThat(count("SELECT COUNT(*) FROM photos")).isEqualTo(30);
        assertThat(count("SELECT COUNT(*) FROM shift_closings")).isEqualTo(42);
        assertThat(jdbc.sql("SELECT doc_no FROM documents ORDER BY registered_at LIMIT 1").query(String.class).single())
                .endsWith("-006");
    }

    @Test
    void 사람이_하지_않은_확인_승인_마감은_수정이력에_남기지_않는다() {
        assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE document_id IS NOT NULL"
                + " OR target_type = 'SHIFT_CLOSING'")).isZero();
    }

    @Test
    void 개발용_설정이_하나라도_꺼져_있으면_넣지_않는다() {
        SampleDocumentLoader.requireDevDatabase(props(true, true), true);
        assertThatThrownBy(() -> SampleDocumentLoader.requireDevDatabase(props(false, true), true))
                .hasMessageContaining("개발 DB에만");
        assertThatThrownBy(() -> SampleDocumentLoader.requireDevDatabase(props(true, false), true))
                .hasMessageContaining("개발 DB에만");
        assertThatThrownBy(() -> SampleDocumentLoader.requireDevDatabase(props(true, true), false))
                .hasMessageContaining("개발 DB에만");
    }

    private static AppProperties props(boolean devLogin, boolean seed) {
        return new AppProperties(new AppProperties.Auth(devLogin, null), null,
                new AppProperties.Seed(seed, true), null, null, null, null, null, null);
    }

    private int closings(String letter, String result) {
        return count("SELECT COUNT(*) FROM shift_closings WHERE user_id = " + mechanic(letter).getId()
                + " AND result = '" + result + "'");
    }

    private User mechanic(String letter) {
        return account("mech." + letter);
    }

    private User account(String name) {
        return users.findByEmail(name + "@example.com").orElseThrow();
    }
}
