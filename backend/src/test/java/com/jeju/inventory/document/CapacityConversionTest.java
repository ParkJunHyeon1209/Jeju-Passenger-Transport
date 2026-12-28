package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.support.ApiTest;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.exception.FlywayValidateException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.TestPropertySource;

/**
 * 오일류 용량 환산(DB v4.3, 2026-12-27 단위 규칙 확정). 재고는 총 L·KG로 센다.
 * 수량·단가는 실제 통합관리대장(부동액 1드럼 663,636원, 요소수 2000·880원, 요소수 1·528,000원)과 정비일지(엔진오일 17L)에 적힌 값이다.
 * 직전단가가 다른 시험의 입고에 흔들리지 않게 DB를 따로 쓴다.
 */
@TestPropertySource(properties = "test.own-database=capacity_conversion")
class CapacityConversionTest extends ApiTest {

    private static final String DIESEL = "79아3172";

    @Autowired
    DataSource dataSource;

    @AfterEach
    void restoreSimulation() {
        setting(SettingKey.SIMULATION_RESULT_IN, SettingKey.SIMULATION_RESULT_IN.defaultValue());
        setting(SettingKey.SIMULATION_RESULT_OUT, SettingKey.SIMULATION_RESULT_OUT.defaultValue());
    }

    // ───── 초기 데이터 ─────

    @Test
    void 오일류_9개는_L과_KG로_세고_드럼_통_재고와_단가를_바꿔_넣는다() {
        assertThat(jdbc.sql("""
                SELECT code || ' ' || unit || ' ' || container_unit || ' ' || trim_scale(container_capacity) || ' '
                       || trim_scale(opening_stock) || ' ' || trim_scale(safety_stock) || ' '
                       || COALESCE(trim_scale(last_price)::text, '-')
                FROM parts WHERE container_capacity IS NOT NULL""").query(String.class).list())
                .containsExactlyInAnyOrder("OIL-IC-001 L 드럼 200 200 600 5272.73", "OIL-ALL-004 L 드럼 200 200 600 3318.18",
                        "OIL-EV-001 L 통 20 20 20 -", "OIL-EV-002 L 통 20 20 20 -", "OIL-IC-002 L 통 20 20 20 -",
                        "OIL-ALL-001 L 통 20 20 20 -", "OIL-ALL-002 L 통 0.8 6.4 5.6 8250",
                        "BDY-ALL-002 KG 통 56 56 56 -", "EXH-IC-001 L L 2000 1 1 880");
        // 그대로여야 하는 것: 그리스는 통으로 들어오고 통으로 나가 일반 부품이다
        assertThat(count("SELECT COUNT(*) FROM parts WHERE code = 'OIL-ALL-003' AND unit = '통' AND opening_stock = 2"))
                .isEqualTo(1);
        // 구매 거래처의 마지막 단가도 L당
        assertThat(count("""
                SELECT COUNT(*) FROM part_vendors v JOIN parts p ON p.id = v.part_id
                WHERE (p.code = 'OIL-ALL-004' AND v.last_unit_price = 3318.18)
                   OR (p.code = 'EXH-IC-001' AND v.last_unit_price = 880)""")).isEqualTo(2);
    }

    // ───── 입고 ─────

    @Test
    void 입고_단위가_없으면_부품의_사_오는_단위로_본다() throws Exception {
        MockHttpSession admin = admin();
        BigDecimal antifreeze = onHand(admin, "OIL-ALL-004");
        BigDecimal urea = onHand(admin, "EXH-IC-001");
        long id = registerIn(line("부동액", "", "1", "663636"), line("요소수", "", "2000", "880"));
        JsonNode doc = read(admin, "/api/documents/" + id);

        JsonNode drum = item(doc, 1); // 1드럼 → 200L
        assertNumber(drum.get("quantity"), "200");
        assertNumber(drum.get("unitPrice"), "3318.18");
        assertNumber(drum.get("unitFactor"), "200");
        assertThat(drum.get("stockUnit").asText()).isEqualTo("L");
        assertNumber(drum.get("amount"), "663636"); // 줄 금액은 서류 그대로
        assertNumber(item(doc, 2).get("quantity"), "2000"); // 2000 × 2000이 아니다
        assertNumber(item(doc, 2).get("amount"), "1760000");
        assertThat(doc.get("canApprove").asBoolean()).isTrue();

        approve(admin, doc);
        assertThat(onHand(admin, "OIL-ALL-004").subtract(antifreeze)).isEqualByComparingTo("200");
        assertThat(onHand(admin, "EXH-IC-001").subtract(urea)).isEqualByComparingTo("2000");
    }

    @Test
    void 입고_L과_KG는_그대로_통과_드럼은_용기당_용량을_곱한다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerIn(line("엔진오일", "드럼", "2", "1054545"), line("엔진오일", "L", "400", "5273"),
                line("에어컨 가스", "KG", "10", "25000"), line("에어컨 가스", "통", "1", "1400000"),
                line("파워오일", "L", "20", "8250"), line("파워유", "통", "10", "6600"));
        JsonNode doc = read(admin, "/api/documents/" + id);
        assertNumber(item(doc, 1).get("quantity"), "400");
        assertNumber(item(doc, 1).get("unitPrice"), "5272.725");
        assertNumber(item(doc, 1).get("amount"), "2109090"); // 2 × 1,054,545. 1원도 어긋나지 않는다
        assertNumber(item(doc, 2).get("quantity"), "400");
        assertNumber(item(doc, 3).get("quantity"), "10");
        assertNumber(item(doc, 4).get("quantity"), "56");
        assertNumber(item(doc, 5).get("quantity"), "20"); // 파워오일 20L는 20통이 아니다
        assertNumber(item(doc, 6).get("quantity"), "8"); // 0.8L 병 10개
        assertNumber(item(doc, 6).get("amount"), "66000");
        assertThat(doc.toString()).doesNotContain("UNIT_CHECK_REQUIRED");

        approve(admin, doc);
        String day = LocalDate.now(clock).toString();
        JsonNode settlement = read(admin, "/api/report/settlement?from=" + day + "&to=" + day);
        for (JsonNode d : settlement.get("documents")) {
            if (d.get("id").asLong() == id) {
                assertNumber(d.get("amountWithVat"), "6099290"); // 부가세 포함 거래처: 2,109,090 + 2,109,200 + 250,000 + 1,400,000 + 165,000 + 66,000
                return;
            }
        }
        throw new AssertionError("결산에 문서 없음");
    }

    @Test
    void 단위가_없고_단가가_크게_다르면_막고_수량과_단가를_고치면_풀린다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerIn(line("요소수", "", "1", "528000")); // 실제로는 600L × 880원
        JsonNode doc = read(admin, "/api/documents/" + id);
        assertThat(item(doc, 1).get("checks").toString()).contains("UNIT_CHECK_REQUIRED");
        assertThat(doc.get("canApprove").asBoolean()).isFalse();
        // 목록에서도 승인할 수 없는 문서로 보인다
        for (JsonNode d : read(admin, "/api/documents")) {
            if (d.get("id").asLong() == id) {
                assertThat(d.get("canApprove").asBoolean()).isFalse();
            }
        }

        doc = call(put("/api/documents/" + id + "/items/" + item(doc, 1).get("id").asLong() + "/values"),
                admin, Map.of("version", doc.get("version").asLong(), "quantity", 600, "unitPrice", 880), 200);
        assertNumber(item(doc, 1).get("quantity"), "600");
        assertThat(item(doc, 1).get("unit").asText()).isEqualTo("L");
        assertNumber(item(doc, 1).get("amount"), "528000");
        assertThat(doc.get("canApprove").asBoolean()).isTrue();
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND field = 'unit' AND before_value IS NULL
                  AND after_value = 'L' AND detail ->> '작업' = '수량 직접 입력'""".formatted(id))).isEqualTo(1);
    }

    @Test
    void 모르는_단위의_입고는_막고_통을_고르면_용량을_곱한다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerIn(line("부동액", "개", "1", "663636"), line("에어컨 가스", "L", "3", "25000"));
        JsonNode doc = read(admin, "/api/documents/" + id);
        assertNumber(item(doc, 1).get("quantity"), "1");
        assertThat(item(doc, 1).get("unitChoices").toString()).isEqualTo("[\"L\",\"CONTAINER\"]");
        assertThat(item(doc, 1).get("checks").toString()).contains("UNIT_CHECK_REQUIRED");
        assertThat(item(doc, 2).get("checks").toString()).contains("UNIT_CHECK_REQUIRED"); // KG로 세는 부품에 L

        doc = chooseUnit(admin, doc, 1, "CONTAINER", 200);
        assertNumber(item(doc, 1).get("quantity"), "200");
        assertNumber(item(doc, 1).get("amount"), "663636");
        assertThat(item(doc, 1).get("checks").toString()).doesNotContain("UNIT_CHECK_REQUIRED");
        assertThat(chooseUnit(admin, doc, 1, "SET", 400).get("code").asText()).isEqualTo("UNIT_NOT_ALLOWED");
    }

    // ───── 출고 ─────

    @Test
    void 출고_L은_그대로_빼고_양을_모르는_줄은_막는다() throws Exception {
        MockHttpSession admin = admin();
        BigDecimal before = onHand(admin, "OIL-IC-001");
        long liters = registerOut(line("엔진오일", "L", "17", null));
        JsonNode doc = read(admin, "/api/documents/" + liters);
        assertThat(doc.get("canApprove").asBoolean()).isTrue();
        approve(admin, doc);
        assertThat(before.subtract(onHand(admin, "OIL-IC-001"))).isEqualByComparingTo("17");

        for (String unit : List.of("", "통", "개")) {
            doc = read(admin, "/api/documents/" + registerOut(line("엔진오일", unit, "1", null)));
            assertThat(item(doc, 1).get("checks").toString()).as("단위 '%s'", unit).contains("UNIT_CHECK_REQUIRED");
            assertNumber(item(doc, 1).get("quantity"), "1");
            assertThat(doc.get("canApprove").asBoolean()).isFalse();
        }
    }

    @Test
    void 출고_1통은_관리팀이_통으로_확정하거나_쓴_양을_넣어야_승인된다() throws Exception {
        MockHttpSession admin = admin();
        JsonNode doc = read(admin, "/api/documents/" + registerOut(line("엔진오일", "통", "1", null)));
        long id = doc.get("id").asLong();
        doc = chooseUnit(admin, doc, 1, "CONTAINER", 200);
        assertNumber(item(doc, 1).get("quantity"), "200");
        assertThat(doc.get("canApprove").asBoolean()).isTrue();
        // 단위 글자는 통 그대로여도 관리팀이 정한 기록이 남는다
        assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND field = 'unit' AND after_value = 'CONTAINER'"
                .formatted(id))).isEqualTo(1);

        doc = read(admin, "/api/documents/" + registerOut(line("엔진오일", "통", "1", null)));
        doc = call(put("/api/documents/" + doc.get("id").asLong() + "/items/" + item(doc, 1).get("id").asLong() + "/values"),
                admin, Map.of("version", doc.get("version").asLong(), "quantity", 17), 200);
        assertNumber(item(doc, 1).get("quantity"), "17");
        assertThat(item(doc, 1).get("unit").asText()).isEqualTo("L");
        assertThat(doc.get("canApprove").asBoolean()).isTrue();
    }

    @Test
    void 입고를_출고로_바꾸면_곱했던_용량을_되돌리고_단위를_확인하게_한다() throws Exception {
        MockHttpSession admin = admin();
        JsonNode doc = read(admin, "/api/documents/" + registerIn(line("부동액", "", "1", "663636")));
        doc = call(put("/api/documents/" + doc.get("id").asLong() + "/direction"), admin,
                Map.of("version", doc.get("version").asLong(), "direction", "OUT"), 200);
        assertNumber(item(doc, 1).get("quantity"), "1");
        assertThat(item(doc, 1).get("checks").toString()).contains("UNIT_CHECK_REQUIRED");
    }

    // ───── 부품 수정 ─────

    @Test
    void 용량으로_환산하는_부품의_단위는_바꿀_수_없다() throws Exception {
        MockHttpSession admin = admin();
        long id = count("SELECT id FROM parts WHERE code = 'OIL-ALL-004'");
        assertThat(call(put("/api/master/parts/" + id), admin, Map.of("unit", "드럼"), 400).get("code").asText())
                .isEqualTo("UNIT_LOCKED");
    }

    // ───── V17: 이미 쓰던 DB ─────

    /** 드럼·통으로 세던 DB를 V17로 올려도 재고가 같은 양으로 남는지. 빈 스키마에 V16까지 만들고 예전 모양의 기록을 넣는다 */
    @Test
    void 이미_쓰던_DB의_재고와_기록도_L로_바뀐다() {
        Flyway to16 = Flyway.configure().dataSource(dataSource).schemas("old_db").target("16").load();
        to16.migrate();
        jdbc.sql("""
                INSERT INTO old_db.part_kinds (id, name, part_group)
                OVERRIDING SYSTEM VALUE VALUES (1, '부동액', '오일'), (2, '휠너트', '기타');
                INSERT INTO old_db.parts (id, code, name, part_kind_id, scope, unit, safety_stock, opening_stock, last_price, units_per_set)
                OVERRIDING SYSTEM VALUE
                VALUES (1, 'OIL-ALL-004', '부동액', 1, 'ALL', '드럼', 3, 1, 663636, NULL),
                       (2, 'BDY-ALL-006', '휠너트', 2, 'ALL', 'EA', 1, 5, 3000, 10);
                INSERT INTO old_db.users (id, email, name, role)
                OVERRIDING SYSTEM VALUE VALUES (1, 'a@example.com', '가', 'ADMIN');
                INSERT INTO old_db.photos (id, storage_key, content_type, size_bytes, uploaded_by, uploaded_at)
                OVERRIDING SYSTEM VALUE
                VALUES (1, 'k1', 'image/png', 1, 1, now()), (2, 'k2', 'image/png', 1, 1, now()), (3, 'k3', 'image/png', 1, 1, now());
                INSERT INTO old_db.documents (id, doc_no, direction, status, read_status, photo_id, registered_by, registered_at, mechanic_deadline_at)
                OVERRIDING SYSTEM VALUE
                VALUES (1, 'D1', 'IN', 'CONFIRMED', 'DONE', 1, 1, now(), now()),
                       (2, 'D2', 'OUT', 'CONFIRMED', 'DONE', 2, 1, now(), now()),
                       (3, 'D3', 'IN', 'REVIEW_PENDING', 'DONE', 3, 1, now(), now());
                INSERT INTO old_db.document_items (id, document_id, line_no, raw_name, part_id, mapping_method, quantity, unit_price, raw_unit, unit_kind, units_per_set)
                OVERRIDING SYSTEM VALUE
                VALUES (1, 1, 1, '부동액', 1, 'REGISTERED_MATCH', 2, 663636, NULL, NULL, NULL),
                       (2, 2, 1, '부동액', 1, 'REGISTERED_MATCH', 10, NULL, 'L', NULL, NULL),
                       (3, 2, 2, '부동액', 1, 'REGISTERED_MATCH', 1, NULL, '통', NULL, NULL),
                       (4, 1, 2, '휠너트', 2, 'REGISTERED_MATCH', 20, 3000, 'SET', 'SET', 10),
                       (5, 3, 1, '부동액', 1, 'REGISTERED_MATCH', 1, 663636, NULL, NULL, NULL),
                       (6, 2, 3, '부동액', 1, 'REGISTERED_MATCH', 10, NULL, NULL, NULL, NULL);
                """).update();
        Flyway.configure().dataSource(dataSource).schemas("old_db").load().migrate();

        // 1드럼 + 2드럼 - 10L - 1통 - 단위 없는 10(쓴 양이라 10L) = 200 + 400 - 10 - 200 - 10 = 380L
        assertThat(jdbc.sql("SELECT on_hand FROM old_db.stock_view WHERE part_id = 1").query(BigDecimal.class).single())
                .isEqualByComparingTo("380");
        assertThat(jdbc.sql("SELECT on_hand FROM old_db.stock_view WHERE part_id = 2").query(BigDecimal.class).single())
                .isEqualByComparingTo("25"); // 다른 부품은 그대로
        assertThat(jdbc.sql("""
                SELECT id || ':' || trim_scale(quantity) || ':' || COALESCE(trim_scale(unit_price)::text, '-') || ':'
                       || trim_scale(unit_factor) || ':' || COALESCE(unit_kind, '-') FROM old_db.document_items ORDER BY id""")
                .query(String.class).list()).containsExactly("1:400:3318.18:200:-", "2:10:-:1:L",
                "3:200:-:200:CONTAINER", "4:20:3000:10:SET", "5:200:3318.18:200:-", "6:10:-:1:-");
        // 단위 없이 승인한 출고(6번)는 관리팀이 단위를 고른 적이 없다. 여기서 V17이 실패해 서버가 켜지지 않았다(#159)
        assertThat(count("SELECT COUNT(*) FROM old_db.document_items WHERE id = 6 AND NOT unit_confirmed")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM old_db.parts WHERE id = 1 AND unit = 'L' AND safety_stock = 600"))
                .isEqualTo(1);
    }

    /** 고치기 전 V17을 적용한 DB(staging)는 지문만 새 값으로 맞춰 그대로 켜지고, 다른 파일이 바뀐 것은 전처럼 막는다(#159) */
    @Test
    void 고치기_전_V17을_적용한_DB도_켜진다() {
        Flyway flyway = Flyway.configure().dataSource(dataSource).schemas("applied_db").load();
        flyway.migrate();
        String checksum = "SELECT checksum FROM applied_db.flyway_schema_history WHERE version = '17'";
        int fixed = jdbc.sql(checksum).query(Integer.class).single();
        jdbc.sql("""
                INSERT INTO applied_db.part_kinds (id, name, part_group) OVERRIDING SYSTEM VALUE VALUES (1, '부동액', '오일');
                INSERT INTO applied_db.parts (id, code, name, part_kind_id, scope, unit, safety_stock, opening_stock)
                OVERRIDING SYSTEM VALUE VALUES (1, 'OIL-ALL-004', '부동액', 1, 'ALL', 'L', 600, 200);
                UPDATE applied_db.flyway_schema_history SET checksum = -68785413 WHERE version = '17';
                """).update();

        Flyway.configure().dataSource(dataSource).schemas("applied_db").load().migrate();
        assertThat(jdbc.sql(checksum).query(Integer.class).single()).isEqualTo(fixed);
        assertThat(jdbc.sql("SELECT on_hand FROM applied_db.stock_view WHERE part_id = 1").query(BigDecimal.class).single())
                .isEqualByComparingTo("200"); // V17이 한 번 더 돌면 달라진다

        jdbc.sql("UPDATE applied_db.flyway_schema_history SET checksum = 1 WHERE version = '16'").update();
        assertThatThrownBy(() -> Flyway.configure().dataSource(dataSource).schemas("applied_db").load().migrate())
                .isInstanceOf(FlywayValidateException.class);
    }

    // ───── 도우미 ─────

    private static String line(String name, String unit, String quantity, String price) {
        return "{\"원문품명\":\"%s\",\"품번\":null,\"단위\":\"%s\",\"수량\":%s,\"단가\":%s}".formatted(name, unit, quantity, price);
    }

    private long registerIn(String... lines) throws Exception {
        setting(SettingKey.SIMULATION_RESULT_IN, "{\"문서종류\":\"거래명세서\",\"거래처\":\"대산종합상사\",\"일자\":\""
                + LocalDate.now(clock) + "\",\"차량번호\":null,\"판독상태\":\"성공\",\"품목\":[" + String.join(",", lines) + "]}");
        return registerAndConfirm("IN");
    }

    private long registerOut(String... lines) throws Exception {
        setting(SettingKey.SIMULATION_RESULT_OUT, "{\"문서종류\":\"정비일지\",\"거래처\":null,\"일자\":\"" + LocalDate.now(clock)
                + "\",\"차량번호\":\"" + DIESEL + "\",\"판독상태\":\"성공\",\"품목\":[" + String.join(",", lines) + "]}");
        return registerAndConfirm("OUT");
    }

    private long registerAndConfirm(String direction) throws Exception {
        MockHttpSession mech = mechanic();
        long id = register(mech, direction);
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        return id;
    }

    private void approve(MockHttpSession admin, JsonNode doc) throws Exception {
        call(post("/api/documents/" + doc.get("id").asLong() + "/approve"), admin,
                Map.of("version", doc.get("version").asLong()), 200);
    }

    private JsonNode chooseUnit(MockHttpSession admin, JsonNode doc, int lineNo, String unit, int status) throws Exception {
        return call(put("/api/documents/" + doc.get("id").asLong() + "/items/" + item(doc, lineNo).get("id").asLong()
                + "/unit"), admin, Map.of("version", doc.get("version").asLong(), "unit", unit), status);
    }

    private BigDecimal onHand(MockHttpSession admin, String code) throws Exception {
        for (JsonNode row : read(admin, "/api/stock")) {
            if (row.get("code").asText().equals(code)) {
                return row.get("onHand").decimalValue();
            }
        }
        throw new AssertionError(code + " 없음");
    }

    private static JsonNode item(JsonNode doc, int lineNo) {
        for (JsonNode i : doc.get("items")) {
            if (i.get("lineNo").asInt() == lineNo) {
                return i;
            }
        }
        throw new AssertionError("줄 " + lineNo + " 없음");
    }

    private static void assertNumber(JsonNode actual, String expected) {
        assertThat(actual.decimalValue()).isEqualByComparingTo(expected);
    }

    private void setting(SettingKey key, String value) {
        jdbc.sql("UPDATE settings SET value = :v WHERE key = :k").param("v", value).param("k", key.key()).update();
    }
}
