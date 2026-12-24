package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.support.ApiTest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/**
 * 출고 방식 "용기 소진"(DB v4.3, 2026-12-24 결정). 부동액·엔진오일처럼 덜어 쓰는 부품은 차마다 쓴 양(L·KG)을 기록만 하고,
 * 통·드럼을 다 썼다고 적은 줄만 재고에서 뺀다. 차량번호는 두 경우 모두 있어야 한다.
 * 판독은 시뮬레이션 결과를 바꿔 실제 판독 해석 → 코드 결정 → 승인 → 재고·결산 흐름 그대로 본다(SetUnitConversionTest와 같은 방식).
 */
class ContainerStockTest extends ApiTest {

    private static final String ANTIFREEZE = "OIL-ALL-004";
    private static final String MOTOR_OIL = "OIL-EV-001";
    private static final String DIESEL_BUS = "79아3172";
    private static final String ELECTRIC_BUS = "79아3100";

    @AfterEach
    void restoreSimulation() {
        setting(SettingKey.SIMULATION_RESULT_IN, SettingKey.SIMULATION_RESULT_IN.defaultValue());
        setting(SettingKey.SIMULATION_RESULT_OUT, SettingKey.SIMULATION_RESULT_OUT.defaultValue());
    }

    // ───── seed ─────

    @Test
    void seed에_출고_방식과_공용소모품이_들어간다() {
        assertThat(jdbc.sql("SELECT code || ' ' || unit FROM parts WHERE out_method = 'CONTAINER'")
                .query(String.class).list()).containsExactlyInAnyOrder("OIL-IC-001 드럼", "OIL-ALL-004 드럼",
                "OIL-IC-002 통", "OIL-ALL-001 통", "EXH-IC-001 통",
                "OIL-EV-001 통", "OIL-EV-002 통", "BDY-ALL-002 통"); // 엑셀의 "재고 제외" 3개도 통으로 센다
        assertThat(jdbc.sql("SELECT code FROM parts WHERE shared_consumable").query(String.class).list())
                .containsExactlyInAnyOrder("BDY-ALL-004", "BDY-ALL-005"); // 엔진세척제·가스켓 본드
    }

    // ───── 쓴 양은 기록만, 통은 재고에서 뺀다 ─────

    @Test
    void 쓴_양을_적은_줄은_승인해도_재고와_결산_수량이_그대로이고_차량_기록만_남는다() throws Exception {
        MockHttpSession admin = admin();
        BigDecimal stock = onHand(admin, ANTIFREEZE);
        BigDecimal settled = settlementPart(admin, ANTIFREEZE).get("out").decimalValue();
        BigDecimal end = settlementPart(admin, ANTIFREEZE).get("end").decimalValue();

        long id = registerOut(DIESEL_BUS, item("부동액", "L", 10));
        JsonNode line = read(admin, "/api/documents/" + id).at("/items/0");
        assertThat(line.at("/part/code").asText()).isEqualTo(ANTIFREEZE);
        assertThat(line.get("unit").asText()).isEqualTo("AMOUNT");
        assertThat(line.get("stockApplied").asBoolean()).isFalse(); // 화면이 대장을 계산할 때 뺄 줄
        JsonNode doc = approve(admin, id);
        assertThat(doc.get("status").asText()).isEqualTo("CONFIRMED");

        assertThat(onHand(admin, ANTIFREEZE)).isEqualByComparingTo(stock);
        assertThat(settlementPart(admin, ANTIFREEZE).get("out").decimalValue()).isEqualByComparingTo(settled);
        assertThat(settlementPart(admin, ANTIFREEZE).get("end").decimalValue()).isEqualByComparingTo(end);
        assertThat(history(admin, ANTIFREEZE)).doesNotContain(doc.get("docNo").asText());

        // 어느 차에 얼마나 썼는지는 남는다
        assertThat(doc.at("/vehicle/plateNo").asText()).isEqualTo(DIESEL_BUS);
        assertThat(count("""
                SELECT COUNT(*) FROM document_items WHERE document_id = %d AND quantity = 10 AND raw_unit = 'L'
                  AND unit_kind = 'AMOUNT' AND out_method = 'CONTAINER' AND NOT stock_applied""".formatted(id)))
                .isEqualTo(1);
    }

    @Test
    void 통이나_드럼이라고_적은_줄은_그_수만큼_빠지고_승인을_취소하면_돌아온다() throws Exception {
        MockHttpSession admin = admin();
        BigDecimal stock = onHand(admin, ANTIFREEZE);
        long id = registerOut(DIESEL_BUS, item("부동액", "통", 1)); // 드럼으로 세는 부품에 "통"이라고 적어도 같은 뜻
        JsonNode doc = approve(admin, id);
        assertThat(onHand(admin, ANTIFREEZE)).isEqualByComparingTo(stock.subtract(BigDecimal.ONE));
        assertThat(history(admin, ANTIFREEZE)).contains(doc.get("docNo").asText());

        call(post("/api/documents/" + id + "/unapprove"), admin,
                Map.of("version", doc.get("version").asLong(), "reason", "시험"), 200);
        assertThat(onHand(admin, ANTIFREEZE)).isEqualByComparingTo(stock);

        BigDecimal motorOil = onHand(admin, MOTOR_OIL);
        approve(admin, registerOut(ELECTRIC_BUS, item("모터오일", "L", 3)));
        assertThat(onHand(admin, MOTOR_OIL)).isEqualByComparingTo(motorOil);
        approve(admin, registerOut(ELECTRIC_BUS, item("모터오일", "드럼", 1)));
        assertThat(onHand(admin, MOTOR_OIL)).isEqualByComparingTo(motorOil.subtract(BigDecimal.ONE));
    }

    @Test
    void 일반_부품은_단위와_상관없이_지금처럼_적힌_수량만큼_빠진다() throws Exception {
        MockHttpSession admin = admin();
        BigDecimal stock = onHand(admin, "BDY-ALL-004");
        JsonNode doc = approve(admin, registerOut(DIESEL_BUS, item("엔진세척제", "", 2)));
        assertThat(doc.at("/items/0/unitChoices")).isEmpty();
        assertThat(doc.at("/items/0/stockApplied").asBoolean()).isTrue();
        assertThat(onHand(admin, "BDY-ALL-004")).isEqualByComparingTo(stock.subtract(BigDecimal.valueOf(2)));
    }

    // ───── 단위를 모르면 관리팀이 고른다 ─────

    @Test
    void 단위가_없는_줄은_승인을_막고_관리팀이_쓴_양이나_통으로_고른다() throws Exception {
        MockHttpSession admin = admin();
        BigDecimal stock = onHand(admin, ANTIFREEZE);
        long id = registerOut(DIESEL_BUS, item("부동액", "", 1));
        JsonNode doc = read(admin, "/api/documents/" + id);
        assertThat(doc.at("/items/0/checks").toString()).contains("UNIT_CHECK_REQUIRED");
        assertThat(doc.at("/items/0/unitChoices").toString()).isEqualTo("[\"CONTAINER\",\"AMOUNT\"]");
        assertThat(doc.get("canApprove").asBoolean()).isFalse();
        // 통으로 세는 부품에 SET는 고를 수 없다
        assertThat(chooseUnit(admin, doc, "SET", 400).get("code").asText()).isEqualTo("UNIT_NOT_ALLOWED");

        doc = chooseUnit(admin, doc, "AMOUNT", 200);
        assertThat(doc.at("/items/0/stockApplied").asBoolean()).isFalse();
        assertThat(doc.get("canApprove").asBoolean()).isTrue();
        doc = chooseUnit(admin, doc, "CONTAINER", 200);
        assertThat(doc.at("/items/0/stockApplied").asBoolean()).isTrue();
        assertThat(doc.at("/items/0/quantity").decimalValue()).isEqualByComparingTo("1"); // 숫자는 바뀌지 않는다
        approve(admin, id);
        assertThat(onHand(admin, ANTIFREEZE)).isEqualByComparingTo(stock.subtract(BigDecimal.ONE));

        // 수정이력에 무엇을 골랐고 그래서 재고에 반영되는지가 남는다
        assertThat(jdbc.sql("""
                SELECT after_value || ' ' || (detail ->> '재고반영') FROM audit_logs
                WHERE document_id = :id AND field = 'unit' ORDER BY id""").param("id", id).query(String.class).list())
                .containsExactly("AMOUNT false", "CONTAINER true");
    }

    // ───── 용기당 용량: 입고의 L·KG를 통·드럼 수로 바꾼다 ─────

    @Test
    void 용기_소진_부품에만_용기당_용량이_있다() {
        assertThat(jdbc.sql("SELECT code FROM parts WHERE container_capacity IS NOT NULL ORDER BY code")
                .query(String.class).list()).isEqualTo(jdbc.sql(
                "SELECT code FROM parts WHERE out_method = 'CONTAINER' ORDER BY code").query(String.class).list());
        // 20은 개발용 임시 값(2026-12-24). 가스만 KG다
        assertThat(jdbc.sql("SELECT DISTINCT trim_scale(container_capacity) || capacity_unit FROM parts "
                + "WHERE container_capacity IS NOT NULL").query(String.class).list())
                .containsExactlyInAnyOrder("20L", "20KG");
    }

    @Test
    void 입고_리터를_용기당_용량으로_나눠_드럼으로_더하고_금액은_그대로다() throws Exception {
        MockHttpSession admin = admin();
        BigDecimal stock = onHand(admin, ANTIFREEZE);
        long id = registerIn("부동액", "L", 400, 3318); // 400L ÷ 20L = 20드럼, 3,318원 × 20 = 66,360원
        JsonNode line = read(admin, "/api/documents/" + id).at("/items/0");
        assertThat(line.get("quantity").decimalValue()).isEqualByComparingTo("20");
        assertThat(line.get("unitPrice").decimalValue()).isEqualByComparingTo("66360");
        assertThat(line.get("amount").decimalValue()).isEqualByComparingTo("1327200"); // 400 × 3,318
        assertThat(line.get("unit").asText()).isEqualTo("CONTAINER");
        assertThat(line.get("rawUnit").asText()).isEqualTo("L"); // 적힌 단위는 그대로
        assertThat(line.get("containerCapacity").decimalValue()).isEqualByComparingTo("20");
        assertThat(line.get("checks").toString()).doesNotContain("UNIT_CHECK_REQUIRED");

        JsonNode doc = approve(admin, id);
        assertThat(onHand(admin, ANTIFREEZE)).isEqualByComparingTo(stock.add(BigDecimal.valueOf(20)));
        call(post("/api/documents/" + id + "/unapprove"), admin,
                Map.of("version", doc.get("version").asLong(), "reason", "시험"), 200);
        assertThat(onHand(admin, ANTIFREEZE)).isEqualByComparingTo(stock);
    }

    @Test
    void 가스는_KG로_나누고_적힌_단위가_용량_단위와_다르면_바꾸지_않는다() throws Exception {
        MockHttpSession admin = admin();
        JsonNode gas = read(admin, "/api/documents/" + registerIn("에어컨 가스", "KG", 40, 1000)).at("/items/0");
        assertThat(gas.at("/part/code").asText()).isEqualTo("BDY-ALL-002");
        assertThat(gas.get("quantity").decimalValue()).isEqualByComparingTo("2");

        JsonNode wrong = read(admin, "/api/documents/" + registerIn("부동액", "KG", 40, 1000)).at("/items/0");
        assertThat(wrong.get("quantity").decimalValue()).isEqualByComparingTo("40");
        assertThat(wrong.get("checks").toString()).contains("UNIT_CHECK_REQUIRED");
    }

    @Test
    void 출고_리터는_용량만큼_적혀_있어도_드럼으로_바꾸지_않는다() throws Exception {
        MockHttpSession admin = admin();
        JsonNode line = read(admin, "/api/documents/" + registerOut(DIESEL_BUS, item("부동액", "L", 20))).at("/items/0");
        assertThat(line.get("quantity").decimalValue()).isEqualByComparingTo("20");
        assertThat(line.get("stockApplied").asBoolean()).isFalse();
        assertThat(line.path("containerCapacity").isNumber()).isFalse();
    }

    @Test
    void 잘못_읽은_리터를_고치면_고친_수로_드럼을_다시_세고_수정이력에_남는다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerIn("부동액", "L", 30, 3000); // 20L들이로 나누어떨어지지 않아 막힌다
        JsonNode doc = read(admin, "/api/documents/" + id);
        assertThat(doc.at("/items/0/checks").toString()).contains("UNIT_CHECK_REQUIRED");
        assertThat(doc.at("/items/0/quantity").decimalValue()).isEqualByComparingTo("30");

        doc = call(put("/api/documents/" + id + "/items/" + doc.at("/items/0/id").asLong() + "/values"), admin,
                Map.of("version", doc.get("version").asLong(), "quantity", 60, "unitPrice", 3000), 200);
        assertThat(doc.at("/items/0/quantity").decimalValue()).isEqualByComparingTo("3");
        assertThat(doc.at("/items/0/unitPrice").decimalValue()).isEqualByComparingTo("60000");
        assertThat(doc.get("canApprove").asBoolean()).isTrue();
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND field = 'unit'
                  AND before_value = 'AMOUNT' AND after_value = 'CONTAINER'
                  AND (detail ->> '용기당용량')::numeric = 20 AND (detail ->> '수량_전')::numeric = 60
                  AND (detail ->> '수량_후')::numeric = 3""".formatted(id))).isEqualTo(1);
    }

    @Test
    void 입고를_출고로_바꾸면_적힌_리터로_돌아가고_다시_입고로_바꾸면_드럼이_된다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerIn("부동액", "L", 400, 3318);
        JsonNode line = changeDirection(admin, id, "OUT").at("/items/0");
        assertThat(line.get("quantity").decimalValue()).isEqualByComparingTo("400");
        assertThat(line.get("unitPrice").decimalValue()).isEqualByComparingTo("3318");
        assertThat(line.get("unit").asText()).isEqualTo("AMOUNT");
        assertThat(line.get("stockApplied").asBoolean()).isFalse();
        line = changeDirection(admin, id, "IN").at("/items/0");
        assertThat(line.get("quantity").decimalValue()).isEqualByComparingTo("20");
        assertThat(line.get("unit").asText()).isEqualTo("CONTAINER");
    }

    @Test
    void 용량을_고치면_승인한_줄은_그대로이고_검토_대기_줄은_다시_정하면_바뀐다() throws Exception {
        MockHttpSession admin = admin();
        long approved = registerIn("부동액", "L", 400, 3318);
        approve(admin, approved);
        BigDecimal stock = onHand(admin, ANTIFREEZE);
        long pending = registerIn("부동액", "L", 400, 3318);
        long partId = count("SELECT id FROM parts WHERE code = '" + ANTIFREEZE + "'");
        try {
            // 단위 없이 숫자만 보내면 L인지 KG인지 알 수 없다
            assertThat(call(put("/api/master/parts/" + partId), admin, Map.of("containerCapacity", 200), 400)
                    .get("code").asText()).isEqualTo("INVALID_CAPACITY");
            JsonNode part = call(put("/api/master/parts/" + partId), admin,
                    Map.of("containerCapacity", 200, "capacityUnit", "L"), 200);
            assertThat(part.get("containerCapacity").decimalValue()).isEqualByComparingTo("200");
            assertThat(count("""
                    SELECT COUNT(*) FROM audit_logs WHERE target_id = %d AND field = 'containerCapacity'
                      AND before_value = '20L' AND after_value = '200L'""".formatted(partId))).isEqualTo(1);
            assertThat(onHand(admin, ANTIFREEZE)).isEqualByComparingTo(stock);

            JsonNode doc = read(admin, "/api/documents/" + pending);
            doc = call(post("/api/documents/" + pending + "/reresolve"), admin,
                    Map.of("version", doc.get("version").asLong()), 200);
            assertThat(doc.at("/items/0/quantity").decimalValue()).isEqualByComparingTo("2");
            assertThat(doc.at("/items/0/unitPrice").decimalValue()).isEqualByComparingTo("663600");
        } finally {
            jdbc.sql("UPDATE parts SET container_capacity = 20 WHERE id = :id").param("id", partId).update();
        }
    }

    @Test
    void 용량을_모르는_부품은_통_수를_확인하기_전에는_승인할_수_없다() throws Exception {
        MockHttpSession admin = admin();
        BigDecimal stock = onHand(admin, ANTIFREEZE);
        long id;
        jdbc.sql("UPDATE parts SET container_capacity = NULL, capacity_unit = NULL WHERE code = :c")
                .param("c", ANTIFREEZE).update();
        try {
            id = registerIn("부동액", "L", 200, 3318);
        } finally {
            jdbc.sql("UPDATE parts SET container_capacity = 20, capacity_unit = 'L' WHERE code = :c")
                    .param("c", ANTIFREEZE).update();
        }
        JsonNode doc = read(admin, "/api/documents/" + id);
        assertThat(doc.at("/items/0/checks").toString()).contains("UNIT_CHECK_REQUIRED");
        assertThat(doc.at("/items/0/unitChoices").toString()).isEqualTo("[\"CONTAINER\"]");
        assertThat(chooseUnit(admin, doc, "AMOUNT", 400).get("code").asText()).isEqualTo("UNIT_NOT_ALLOWED");

        // 관리팀이 1드럼인 것을 확인해 수량·단가를 고치고 통으로 고른다
        doc = call(put("/api/documents/" + id + "/items/" + doc.at("/items/0/id").asLong() + "/values"), admin,
                Map.of("version", doc.get("version").asLong(), "quantity", 1, "unitPrice", 663600), 200);
        chooseUnit(admin, doc, "CONTAINER", 200);
        approve(admin, id);
        assertThat(onHand(admin, ANTIFREEZE)).isEqualByComparingTo(stock.add(BigDecimal.ONE));
    }

    @Test
    void 입고에_드럼이나_개로_적히면_그대로_더한다() throws Exception {
        MockHttpSession admin = admin();
        BigDecimal stock = onHand(admin, ANTIFREEZE);
        approve(admin, registerIn("부동액", "드럼", 2, 663636));
        approve(admin, registerIn("부동액", "EA", 1, 663636));
        assertThat(onHand(admin, ANTIFREEZE)).isEqualByComparingTo(stock.add(BigDecimal.valueOf(3)));
    }

    // ───── 차량번호 ─────

    @Test
    void 용기_소진_부품은_쓴_양이든_통이든_차량번호가_없으면_막힌다() throws Exception {
        MockHttpSession admin = admin();
        for (String unit : List.of("L", "통")) {
            JsonNode doc = read(admin, "/api/documents/" + registerOut(null, item("부동액", unit, 1)));
            assertThat(doc.at("/items/0/checks").toString()).as(unit).contains("VEHICLE_UNKNOWN");
            assertThat(doc.get("canApprove").asBoolean()).as(unit).isFalse();
        }
    }

    // ───── 규칙이 바뀌어도 승인한 줄은 그대로 ─────

    @Test
    void 부품의_출고_방식을_바꿔도_승인한_줄은_그대로이고_검토_대기_줄은_다시_정하면_바뀐다() throws Exception {
        MockHttpSession admin = admin();
        long approved = registerOut(DIESEL_BUS, item("부동액", "L", 10));
        approve(admin, approved);
        BigDecimal stock = onHand(admin, ANTIFREEZE);
        long pending = registerOut(DIESEL_BUS, item("부동액", "L", 4));
        long partId = count("SELECT id FROM parts WHERE code = '" + ANTIFREEZE + "'");
        try {
            JsonNode part = call(put("/api/master/parts/" + partId), admin, Map.of("outMethod", "NORMAL"), 200);
            assertThat(part.get("outMethod").asText()).isEqualTo("NORMAL");
            assertThat(part.get("sharedConsumable").asBoolean()).isFalse(); // 보내지 않은 값은 그대로
            assertThat(onHand(admin, ANTIFREEZE)).isEqualByComparingTo(stock);

            JsonNode doc = read(admin, "/api/documents/" + pending);
            doc = call(post("/api/documents/" + pending + "/reresolve"), admin,
                    Map.of("version", doc.get("version").asLong()), 200);
            assertThat(doc.at("/items/0/stockApplied").asBoolean()).isTrue();
            assertThat(count("""
                    SELECT COUNT(*) FROM audit_logs WHERE target_id = %d AND field = 'outMethod'
                      AND before_value = 'CONTAINER' AND after_value = 'NORMAL'""".formatted(partId))).isEqualTo(1);
        } finally {
            jdbc.sql("UPDATE parts SET out_method = 'CONTAINER' WHERE id = :id").param("id", partId).update();
        }
    }

    // ───── 도우미 ─────

    private static String item(String name, String unit, int quantity) {
        return "{\"원문품명\":\"%s\",\"품번\":null,\"단위\":\"%s\",\"수량\":%d,\"단가\":null}"
                .formatted(name, unit, quantity);
    }

    private long registerOut(String plate, String items) throws Exception {
        setting(SettingKey.SIMULATION_RESULT_OUT, "{\"문서종류\":\"정비일지\",\"거래처\":null,\"일자\":null,\"차량번호\":"
                + (plate == null ? "null" : "\"" + plate + "\"") + ",\"판독상태\":\"성공\",\"품목\":[" + items + "]}");
        return registerAndConfirm("OUT");
    }

    private long registerIn(String name, String unit, int quantity, int price) throws Exception {
        setting(SettingKey.SIMULATION_RESULT_IN, """
                {"문서종류":"거래명세서","거래처":"새한상사","일자":null,"차량번호":null,"판독상태":"성공",
                 "품목":[{"원문품명":"%s","품번":null,"단위":"%s","수량":%d,"단가":%d}]}"""
                .formatted(name, unit, quantity, price));
        return registerAndConfirm("IN");
    }

    private long registerAndConfirm(String direction) throws Exception {
        MockHttpSession mech = mechanic();
        long id = register(mech, direction);
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        return id;
    }

    private JsonNode approve(MockHttpSession admin, long id) throws Exception {
        long version = read(admin, "/api/documents/" + id).get("version").asLong();
        return call(post("/api/documents/" + id + "/approve"), admin, Map.of("version", version), 200);
    }

    private JsonNode chooseUnit(MockHttpSession admin, JsonNode doc, String unit, int expected) throws Exception {
        return call(put("/api/documents/" + doc.get("id").asLong() + "/items/" + doc.at("/items/0/id").asLong()
                + "/unit"), admin, Map.of("version", doc.get("version").asLong(), "unit", unit), expected);
    }

    private JsonNode changeDirection(MockHttpSession admin, long id, String direction) throws Exception {
        long version = read(admin, "/api/documents/" + id).get("version").asLong();
        return call(put("/api/documents/" + id + "/direction"), admin,
                Map.of("version", version, "direction", direction), 200);
    }

    private BigDecimal onHand(MockHttpSession admin, String code) throws Exception {
        return byCode(read(admin, "/api/stock"), code).get("onHand").decimalValue();
    }

    private JsonNode settlementPart(MockHttpSession admin, String code) throws Exception {
        String day = LocalDate.now(clock).toString();
        return byCode(read(admin, "/api/report/settlement?from=" + day + "&to=" + day).get("byPart"), code);
    }

    private String history(MockHttpSession admin, String code) throws Exception {
        long partId = count("SELECT id FROM parts WHERE code = '" + code + "'");
        LocalDate day = LocalDate.now(clock);
        return read(admin, "/api/stock/" + partId + "/history?from=" + day.minusDays(1) + "&to=" + day.plusDays(1))
                .get("entries").toString();
    }

    private static JsonNode byCode(JsonNode rows, String code) {
        for (JsonNode row : rows) {
            if (row.get("code").asText().equals(code)) {
                return row;
            }
        }
        throw new AssertionError(code + " 없음");
    }

    private void setting(SettingKey key, String value) {
        jdbc.sql("UPDATE settings SET value = :v WHERE key = :k").param("v", value).param("k", key.key()).update();
    }
}
