package com.jeju.inventory.master;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.support.ApiTest;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.TestPropertySource;

/** 부품 추가·수정에서 묶음 단위(SET당 개수, 통·드럼 용량) 정하기. 부품을 새로 만들므로 DB를 따로 쓴다. */
@TestPropertySource(properties = "test.own-database=part_packaging")
class PartPackagingTest extends ApiTest {

    @AfterEach
    void restoreSimulation() {
        setting(SettingKey.SIMULATION_RESULT_IN.defaultValue());
    }

    @Test
    void 통_드럼_SET을_정해_추가하면_저장되고_서류_수량이_환산된다() throws Exception {
        MockHttpSession admin = admin();
        JsonNode oil = create(admin, "OIL-ALL-901", "시험오일", "L", packaging("드럼", 200), 200);
        assertThat(oil.get("containerUnit").asText()).isEqualTo("드럼");
        assertThat(oil.get("containerCapacity").decimalValue()).isEqualByComparingTo("200");
        assertThat(oil.get("unitsPerSet").isNull()).isTrue();
        JsonNode nut = create(admin, "BDY-ALL-901", "시험너트", "EA", packaging("SET", 10), 200);
        assertThat(nut.get("unitsPerSet").asInt()).isEqualTo(10);
        assertThat(nut.get("containerCapacity").isNull()).isTrue();
        addNumber(admin, oil, "PKG-OIL-1");
        addNumber(admin, nut, "PKG-NUT-1");

        JsonNode doc = registerIn(admin, line("PKG-OIL-1", "드럼", 2, 1_000_000), line("PKG-NUT-1", "SET", 3, 30_000));
        assertThat(doc.get("items").get(0).get("quantity").decimalValue()).isEqualByComparingTo("400");
        assertThat(doc.get("items").get(0).get("unitPrice").decimalValue()).isEqualByComparingTo("5000");
        assertThat(doc.get("items").get(1).get("quantity").decimalValue()).isEqualByComparingTo("30");

        // 서류가 있어도 용량은 고칠 수 있고, 이미 읽은 서류의 수량은 그대로다
        update(admin, oil, Map.of("unit", "L", "packaging", packaging("드럼", 180)), 200);
        JsonNode again = read(admin, "/api/documents/" + doc.get("id").asLong());
        assertThat(again.get("items").get(0).get("quantity").decimalValue()).isEqualByComparingTo("400");
        // 재고를 세는 단위는 바꿀 수 없다
        assertThat(update(admin, oil, Map.of("unit", "KG", "packaging", packaging("드럼", 180)), 409).get("code").asText())
                .isEqualTo("STOCK_UNIT_LOCKED");
    }

    @Test
    void 수정하면_이력이_남고_보내지_않으면_그대로_둔다() throws Exception {
        MockHttpSession admin = admin();
        JsonNode part = create(admin, "OIL-ALL-902", "시험그리스", "EA", null, 200);
        // 기록이 없는 부품은 EA에서 KG로 바꿀 수 있다
        JsonNode changed = update(admin, part, Map.of("unit", "KG", "packaging", packaging("통", 0.8)), 200);
        assertThat(changed.get("unit").asText()).isEqualTo("KG");
        assertThat(changed.get("containerCapacity").decimalValue()).isEqualByComparingTo("0.8");
        assertThat(logs(part)).containsExactly("- → 1통 = 0.8KG");

        assertThat(update(admin, part, Map.of("name", "시험그리스2"), 200).get("containerUnit").asText()).isEqualTo("통");
        // 같은 값을 다시 보내면 이력이 늘지 않는다
        update(admin, part, Map.of("unit", "KG", "packaging", packaging("통", 0.80)), 200);
        assertThat(logs(part)).hasSize(1);

        JsonNode none = update(admin, part, Map.of("packaging", packaging(null, null)), 200);
        assertThat(none.get("containerCapacity").isNull()).isTrue();
        assertThat(none.get("containerUnit").isNull()).isTrue();
        assertThat(logs(part)).containsExactly("- → 1통 = 0.8KG", "1통 = 0.8KG → -");
    }

    @Test
    void 재고나_단가가_있는_부품은_재고_단위를_바꿀_수_없다() throws Exception {
        MockHttpSession admin = admin();
        long id = jdbc.sql("SELECT id FROM parts WHERE code = 'BDY-ALL-006'").query(Long.class).single(); // 휠너트 EA
        JsonNode nut = json.createObjectNode().put("id", id);
        assertThat(update(admin, nut, Map.of("unit", "L", "packaging", packaging("통", 20)), 409).get("code").asText())
                .isEqualTo("STOCK_UNIT_LOCKED");
        assertThat(update(admin, nut, Map.of("unit", "EA", "packaging", packaging("SET", 12)), 200)
                .get("unitsPerSet").asInt()).isEqualTo(12);
    }

    @Test
    void L로_사_오는_요소수는_그대로_저장할_수_있다() throws Exception {
        MockHttpSession admin = admin();
        long id = jdbc.sql("SELECT id FROM parts WHERE code = 'EXH-IC-001'").query(Long.class).single();
        JsonNode urea = json.createObjectNode().put("id", id);
        assertThat(update(admin, urea, Map.of("unit", "L", "packaging", packaging("L", 2000)), 200)
                .get("containerUnit").asText()).isEqualTo("L");
    }

    @Test
    void 잘못된_묶음_단위는_이유를_알려_준다() throws Exception {
        MockHttpSession admin = admin();
        assertThat(rejected(admin, "EA", packaging("상자", 10))).isEqualTo("INVALID_PACKAGING");
        assertThat(rejected(admin, "L", packaging("L", 10))).isEqualTo("INVALID_PACKAGING");
        assertThat(rejected(admin, "EA", packaging("SET", 1))).isEqualTo("INVALID_PACKAGING_SIZE");
        assertThat(rejected(admin, "EA", packaging("SET", 2.5))).isEqualTo("INVALID_PACKAGING_SIZE");
        assertThat(rejected(admin, "EA", packaging("SET", null))).isEqualTo("INVALID_PACKAGING_SIZE");
        assertThat(rejected(admin, "L", packaging("통", 0))).isEqualTo("INVALID_PACKAGING_SIZE");
        assertThat(rejected(admin, "L", packaging("통", 0.805))).isEqualTo("INVALID_PACKAGING_SIZE");
        assertThat(rejected(admin, "L", packaging("드럼", 1_000_000))).isEqualTo("INVALID_PACKAGING_SIZE");
        assertThat(rejected(admin, "EA", packaging("드럼", 200))).isEqualTo("INVALID_STOCK_UNIT");
        assertThat(rejected(admin, "L", packaging("SET", 10))).isEqualTo("INVALID_STOCK_UNIT");
        assertThat(count("SELECT COUNT(*) FROM parts WHERE code = 'OIL-ALL-909'")).isZero();
    }

    // ───── 도우미 ─────

    private static Map<String, Object> packaging(String unit, Number size) {
        Map<String, Object> p = new HashMap<>();
        p.put("unit", unit);
        p.put("size", size);
        return p;
    }

    private JsonNode create(MockHttpSession admin, String code, String name, String unit, Map<String, Object> packaging,
                            int status) throws Exception {
        Map<String, Object> body = new HashMap<>(Map.of("code", code, "name", name, "unit", unit, "scope", "ALL",
                "partKindId", jdbc.sql("SELECT MIN(k.id) FROM part_kinds k JOIN part_groups g ON g.name = k.part_group WHERE g.code = ?")
                        .param(code.substring(0, 3)).query(Long.class).single()));
        body.put("packaging", packaging);
        return call(post("/api/master/parts"), admin, body, status);
    }

    private String rejected(MockHttpSession admin, String unit, Map<String, Object> packaging) throws Exception {
        return create(admin, "OIL-ALL-909", "잘못된 부품", unit, packaging, 400).get("code").asText();
    }

    private JsonNode update(MockHttpSession admin, JsonNode part, Map<String, Object> body, int status) throws Exception {
        return call(put("/api/master/parts/" + part.get("id").asLong()), admin, body, status);
    }

    private void addNumber(MockHttpSession admin, JsonNode part, String partNo) throws Exception {
        call(post("/api/master/part-numbers"), admin, Map.of("partId", part.get("id").asLong(), "partNo", partNo), 200);
    }

    private List<String> logs(JsonNode part) {
        return jdbc.sql("""
                SELECT COALESCE(before_value, '-') || ' → ' || COALESCE(after_value, '-') FROM audit_logs
                WHERE target_type = 'PART' AND target_id = :id AND field = 'packaging' ORDER BY id""")
                .param("id", part.get("id").asLong()).query(String.class).list();
    }

    private static String line(String partNo, String unit, int quantity, int price) {
        return "{\"원문품명\":\"시험품\",\"품번\":\"%s\",\"단위\":\"%s\",\"수량\":%d,\"단가\":%d}"
                .formatted(partNo, unit, quantity, price);
    }

    private JsonNode registerIn(MockHttpSession admin, String... lines) throws Exception {
        setting("{\"문서종류\":\"거래명세서\",\"거래처\":\"대산종합상사\",\"일자\":\"" + LocalDate.now(clock)
                + "\",\"차량번호\":null,\"판독상태\":\"성공\",\"품목\":[" + String.join(",", lines) + "]}");
        MockHttpSession mech = mechanic();
        long id = register(mech, "IN");
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        return read(admin, "/api/documents/" + id);
    }

    private void setting(String value) {
        jdbc.sql("UPDATE settings SET value = :v WHERE key = :k").param("v", value)
                .param("k", SettingKey.SIMULATION_RESULT_IN.key()).update();
    }
}
