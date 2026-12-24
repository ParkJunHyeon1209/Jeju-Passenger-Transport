package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.support.ApiTest;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/**
 * SET로 오는 부품을 낱개로 환산(DB v4.2, 2026-12-22 팀 협의). 재고는 항상 낱개로 센다.
 * 휠너트 1SET = 10개(가상 SET 부품)로 "2SET 입고 → 재고 +20, SET 단가 30,000원 → 개당 3,000원"과
 * "SET인지 모르면 단위 확인 필요 → 관리팀이 고른 뒤 승인"을 확인한다.
 * 판독은 시뮬레이션 결과(입고)를 바꿔 실제 판독 해석 → 코드 결정 → 승인 → 재고 흐름 그대로 본다(CommonConsumableOutTest와 같은 방식).
 * 완료 조건 한 줄 = 확인 한 줄: DB에 남은 값과 관리팀 API 응답을 함께 본다.
 */
class SetUnitConversionTest extends ApiTest {

    /** 휠너트 SET 2·전구 낱개 5·단위 없는 휠너트 1·SET로 관리하지 않는 엔진세척제 "세트" 2 */
    private static final String IN_DOC = "{\"문서종류\":\"거래명세서\",\"거래처\":\"제주새한상사\",\"일자\":null,"
            + "\"차량번호\":null,\"판독상태\":\"성공\",\"품목\":["
            + "{\"원문품명\":\"휠너트\",\"품번\":null,\"단위\":\"SET\",\"수량\":2,\"단가\":30000},"
            + "{\"원문품명\":\"전구 24V\",\"품번\":null,\"단위\":\"개\",\"수량\":5,\"단가\":1500},"
            + "{\"원문품명\":\"휠너트\",\"품번\":null,\"단위\":\"\",\"수량\":1,\"단가\":30000},"
            + "{\"원문품명\":\"엔진세척제\",\"품번\":null,\"단위\":\"세트\",\"수량\":2,\"단가\":18000}]}";

    /** V14 지시문 문장. 코드의 기본값(SettingKey)과 글자 하나까지 같아야 한다 */
    private static final String UNIT_SENTENCE = "수량 바로 뒤나 단위 칸에 적힌 단위(예: SET, 세트, BOX, 개, EA, 통, 드럼, L, KG)는 "
            + "품목의 단위에 적힌 그대로 쓰고, 적혀 있지 않으면 빈 문자열로 둡니다. 단위를 짐작해서 채우지 않습니다. ";

    @AfterEach
    void restoreSimulation() {
        setting(SettingKey.SIMULATION_RESULT_IN, SettingKey.SIMULATION_RESULT_IN.defaultValue());
    }

    // ───── seed ─────

    @Test
    void seed에_SET당_개수가_들어간다_값이_없는_부품은_비어_있다() {
        Map<String, Integer> expected = Map.of("ENG-D1-015", 7, "ENG-D1-016", 6, "BDY-ALL-006", 10, "ELC-ALL-003", 5);
        expected.forEach((code, n) -> assertThat(count(
                "SELECT units_per_set FROM parts WHERE code = '%s'".formatted(code))).as(code).isEqualTo(n));
        // 그대로여야 하는 것: 이 4개 말고는 비어 있다(브레이크 패드도 세트 근거가 없어 SET당 개수 없음, DB v4.2 안내)
        assertThat(jdbc.sql("SELECT code || '=' || units_per_set FROM parts WHERE units_per_set IS NOT NULL")
                .query(String.class).list()).containsExactlyInAnyOrder("ENG-D1-015=7", "ENG-D1-016=6", "BDY-ALL-006=10",
                "ELC-ALL-003=5");
    }

    // ───── 판독 → 환산 → 단위 확인 필요 ─────

    @Test
    void SET로_적힌_줄은_수량에_SET당_개수를_곱하고_단가는_개당으로_바꾼다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerIn();
        JsonNode doc = read(admin, "/api/documents/" + id);

        // 1줄 휠너트 2SET 30,000원 → 20개 3,000원. 적힌 단위는 그대로 남는다
        JsonNode set = item(doc, 1);
        assertThat(set.at("/part/code").asText()).isEqualTo("BDY-ALL-006");
        assertThat(set.get("quantity").decimalValue()).isEqualByComparingTo("20");
        assertThat(set.get("unitPrice").decimalValue()).isEqualByComparingTo("3000");
        assertThat(set.get("rawUnit").asText()).isEqualTo("SET");
        assertThat(set.get("unit").asText()).isEqualTo("SET");
        assertThat(set.get("unitsPerSet").asInt()).isEqualTo(10);
        // 단가도 개당으로 비교한다: 직전단가 3,000원과 같아 단가 오차가 아니다(환산하지 않으면 30,000원이라 오차)
        assertThat(set.get("checks").toString()).doesNotContain("PRICE_DEVIATION").doesNotContain("UNIT_CHECK_REQUIRED");
        assertThat(set.get("amount").decimalValue()).isEqualByComparingTo("60000"); // 줄 금액은 그대로

        // 2줄 전구 "개" → 낱개, 숫자 그대로
        JsonNode ea = item(doc, 2);
        assertThat(ea.get("unit").asText()).isEqualTo("EA");
        assertThat(ea.get("quantity").decimalValue()).isEqualByComparingTo("5");
        assertThat(ea.get("unitPrice").decimalValue()).isEqualByComparingTo("1500");

        // DB에도 같은 값이 남는다
        assertThat(count("""
                SELECT COUNT(*) FROM document_items WHERE document_id = %d AND (
                    (line_no = 1 AND quantity = 20 AND unit_price = 3000 AND raw_unit = 'SET' AND unit_kind = 'SET'
                     AND units_per_set = 10)
                 OR (line_no = 2 AND quantity = 5 AND unit_price = 1500 AND raw_unit = '개' AND unit_kind = 'EA'
                     AND units_per_set = 5))""".formatted(id))).isEqualTo(2);
    }

    @Test
    void SET인지_모르는_줄은_단위_확인_필요로_승인을_막고_관리팀이_고르면_환산된다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerIn();
        JsonNode doc = read(admin, "/api/documents/" + id);

        JsonNode unknown = item(doc, 3);
        assertThat(unknown.get("unit").isNull()).isTrue();
        assertThat(unknown.get("unitsPerSet").asInt()).isEqualTo(10);
        assertThat(unknown.get("quantity").decimalValue()).isEqualByComparingTo("1");
        assertThat(unknown.get("checks").toString()).contains("UNIT_CHECK_REQUIRED").contains("단위 확인 필요");
        assertThat(doc.get("canApprove").asBoolean()).isFalse();

        // 관리팀이 SET를 고른다 → 1SET = 10개, 30,000원 → 3,000원
        doc = call(put("/api/documents/" + id + "/items/" + unknown.get("id").asLong() + "/unit"), admin,
                Map.of("version", doc.get("version").asLong(), "unit", "SET"), 200);
        JsonNode chosen = item(doc, 3);
        assertThat(chosen.get("unit").asText()).isEqualTo("SET");
        assertThat(chosen.get("quantity").decimalValue()).isEqualByComparingTo("10");
        assertThat(chosen.get("unitPrice").decimalValue()).isEqualByComparingTo("3000");
        assertThat(chosen.get("checks").toString()).doesNotContain("UNIT_CHECK_REQUIRED");
        assertThat(doc.get("canApprove").asBoolean()).isTrue();

        // 수정이력: 무엇을 골랐는지와 그때의 SET당 개수·환산 전후 숫자(규칙이 바뀌어도 그때 값으로 보이게)
        Map<String, Object> log = jdbc.sql("""
                SELECT before_value, after_value, detail ->> 'SET당개수' AS n, detail ->> '수량_전' AS q0,
                       detail ->> '수량_후' AS q1, detail ->> '단가_전' AS p0, detail ->> '단가_후' AS p1
                FROM audit_logs WHERE document_id = :id AND action = 'ITEM_UPDATE' AND field = 'unit'""")
                .param("id", id).query().singleRow();
        assertThat(log.get("before_value")).isNull();
        assertThat(log.get("after_value")).isEqualTo("SET");
        assertThat(log.get("n")).isEqualTo("10");
        assertThat(new BigDecimal((String) log.get("q0"))).isEqualByComparingTo("1");
        assertThat(new BigDecimal((String) log.get("q1"))).isEqualByComparingTo("10");
        assertThat(new BigDecimal((String) log.get("p0"))).isEqualByComparingTo("30000");
        assertThat(new BigDecimal((String) log.get("p1"))).isEqualByComparingTo("3000");

        // 다시 낱개로 고르면 적힌 숫자로 돌아온다
        doc = call(put("/api/documents/" + id + "/items/" + chosen.get("id").asLong() + "/unit"), admin,
                Map.of("version", doc.get("version").asLong(), "unit", "EA"), 200);
        assertThat(item(doc, 3).get("quantity").decimalValue()).isEqualByComparingTo("1");
        assertThat(item(doc, 3).get("unitPrice").decimalValue()).isEqualByComparingTo("30000");
    }

    @Test
    void 승인하면_재고에_낱개로_들어간다() throws Exception {
        MockHttpSession admin = admin();
        BigDecimal before = confirmedIn(admin, "BDY-ALL-006");
        long id = registerIn();
        JsonNode doc = read(admin, "/api/documents/" + id);
        doc = call(put("/api/documents/" + id + "/items/" + item(doc, 3).get("id").asLong() + "/unit"), admin,
                Map.of("version", doc.get("version").asLong(), "unit", "SET"), 200);

        doc = call(post("/api/documents/" + id + "/approve"), admin, Map.of("version", doc.get("version").asLong()),
                200);
        assertThat(doc.get("status").asText()).isEqualTo("CONFIRMED");
        // 휠너트 2SET(20개) + 관리팀이 SET로 고른 1SET(10개) = 30개
        assertThat(confirmedIn(admin, "BDY-ALL-006").subtract(before)).isEqualByComparingTo("30");
    }

    @Test
    void SET로_관리하지_않는_부품은_세트로_적혀도_숫자_그대로이고_단위를_고를_수_없다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerIn();
        JsonNode doc = read(admin, "/api/documents/" + id);

        // 4줄 엔진세척제 "세트" 2 → SET당 개수가 없는 부품이라 2 그대로, 단위 확인 필요도 아니다
        JsonNode grease = item(doc, 4);
        assertThat(grease.get("rawUnit").asText()).isEqualTo("세트");
        assertThat(grease.get("unitsPerSet").isNull()).isTrue();
        assertThat(grease.get("quantity").decimalValue()).isEqualByComparingTo("2");
        assertThat(grease.get("unitPrice").decimalValue()).isEqualByComparingTo("18000");
        assertThat(grease.get("checks").toString()).doesNotContain("UNIT_CHECK_REQUIRED");

        JsonNode refused = call(put("/api/documents/" + id + "/items/" + grease.get("id").asLong() + "/unit"), admin,
                Map.of("version", doc.get("version").asLong(), "unit", "SET"), 400);
        assertThat(refused.get("code").asText()).isEqualTo("NOT_SET_PART");
    }

    @Test
    void SET_줄의_표준코드를_SET로_관리하지_않는_부품으로_바꾸면_적힌_숫자로_돌아온다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerIn();
        JsonNode doc = read(admin, "/api/documents/" + id);
        long greasePart = item(doc, 4).at("/part/id").asLong();

        doc = call(put("/api/documents/" + id + "/items/" + item(doc, 1).get("id").asLong() + "/part"), admin,
                Map.of("version", doc.get("version").asLong(), "partId", greasePart, "remember", false), 200);
        JsonNode changed = item(doc, 1);
        assertThat(changed.get("quantity").decimalValue()).isEqualByComparingTo("2");
        assertThat(changed.get("unitPrice").decimalValue()).isEqualByComparingTo("30000");
        assertThat(changed.get("unitsPerSet").isNull()).isTrue();
        assertThat(changed.get("unit").asText()).isEqualTo("SET"); // 적힌 단위는 SET 그대로

        // 표준코드 바꾸기 이력에 환산 전후 숫자가 함께 남는다
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND field = 'part'
                  AND before_value = 'BDY-ALL-006' AND (detail ->> '수량_전')::numeric = 20
                  AND (detail ->> '수량_후')::numeric = 2""".formatted(id))).isEqualTo(1);
    }

    // ───── 나누어떨어지지 않는 SET 금액 ─────

    /** 대메달 1SET(7개) 330,000원. 개당 47,142.857…원이라 저장한 단가(47,142.86)를 그대로 곱하면 330,000.02원이 된다 */
    @Test
    void 나누어떨어지지_않는_SET도_줄_금액_합계_결산_엑셀이_적힌_금액과_같다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerMedal("새한상사"); // 부가세 별도
        JsonNode doc = read(admin, "/api/documents/" + id);
        JsonNode medal = item(doc, 1);
        assertThat(medal.at("/part/code").asText()).isEqualTo("ENG-D1-015");
        assertThat(medal.get("quantity").decimalValue()).isEqualByComparingTo("7");
        assertThat(medal.get("unitPrice").decimalValue()).isEqualByComparingTo("47142.86");
        assertThat(medal.get("amount").decimalValue()).isEqualByComparingTo("330000");
        assertThat(doc.get("totalAmount").decimalValue()).isEqualByComparingTo("330000");

        doc = call(post("/api/documents/" + id + "/approve"), admin, Map.of("version", doc.get("version").asLong()),
                200);
        JsonNode row = settlementRow(admin, id);
        assertThat(row.get("amount").decimalValue()).isEqualByComparingTo("330000");
        assertThat(row.get("amountWithVat").decimalValue()).isEqualByComparingTo("363000");

        String day = today();
        byte[] file = download(admin, "/api/report/settlement/excel?from=" + day + "&to=" + day);
        try (Workbook book = WorkbookFactory.create(new ByteArrayInputStream(file))) {
            List<Double> amounts = new ArrayList<>();
            for (Row r : book.getSheet("품목")) {
                if (r.getCell(0) != null && r.getCell(0).toString().equals(doc.get("docNo").asText())) {
                    amounts.add(r.getCell(9).getNumericCellValue()); // 금액(서류 그대로)
                }
            }
            assertThat(amounts).containsExactly(330000.0);
        }
    }

    @Test
    void 부가세_포함_거래처의_SET도_부가세를_뺀_금액에_소수가_남지_않는다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerMedal("조양상사"); // 부가세 포함
        JsonNode doc = read(admin, "/api/documents/" + id);
        assertThat(doc.get("vatIncluded").asBoolean()).isTrue();
        assertThat(doc.get("totalAmount").decimalValue()).isEqualByComparingTo("300000"); // 330,000 - 30,000(부가세)

        call(post("/api/documents/" + id + "/approve"), admin, Map.of("version", doc.get("version").asLong()), 200);
        JsonNode row = settlementRow(admin, id);
        assertThat(row.get("amount").decimalValue()).isEqualByComparingTo("300000");
        assertThat(row.get("amountWithVat").decimalValue()).isEqualByComparingTo("330000");
    }

    @Test
    void 나누어떨어지지_않는_SET를_낱개로_되돌리면_적힌_단가_그대로_돌아온다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerMedal("새한상사");
        JsonNode doc = read(admin, "/api/documents/" + id);
        doc = call(put("/api/documents/" + id + "/items/" + item(doc, 1).get("id").asLong() + "/unit"), admin,
                Map.of("version", doc.get("version").asLong(), "unit", "EA"), 200);
        assertThat(item(doc, 1).get("quantity").decimalValue()).isEqualByComparingTo("1");
        assertThat(item(doc, 1).get("unitPrice").decimalValue()).isEqualByComparingTo("330000");
        assertThat(item(doc, 1).get("amount").decimalValue()).isEqualByComparingTo("330000");
    }

    // ───── 정비원 화면 ─────

    /** 정비원은 화면의 수량을 서류와 비교해 확인하거나 취소한다. 20개만 보이면 "2SET"을 잘못 읽은 줄 안다 */
    @Test
    void 정비원_서류에도_적힌_단위와_SET당_개수와_줄_금액이_내려간다() throws Exception {
        MockHttpSession mech = mechanic(); // 정비원은 본인 서류만 볼 수 있다
        JsonNode doc = read(mech, "/api/documents/mine/" + registerIn(mech, IN_DOC));

        JsonNode set = item(doc, 1); // 휠너트 2SET 30,000원
        assertThat(set.get("quantity").decimalValue()).isEqualByComparingTo("20");
        assertThat(set.get("rawUnit").asText()).isEqualTo("SET");
        assertThat(set.get("unit").asText()).isEqualTo("SET");
        assertThat(set.get("unitsPerSet").asInt()).isEqualTo(10);
        assertThat(set.get("amount").decimalValue()).isEqualByComparingTo("60000");

        JsonNode unknown = item(doc, 3); // 단위 없는 휠너트: SET인지 모름
        assertThat(unknown.get("unit").isNull()).isTrue();
        assertThat(unknown.get("unitsPerSet").asInt()).isEqualTo(10);

        JsonNode grease = item(doc, 4); // SET로 관리하지 않는 부품: 적힌 "세트"만 그대로
        assertThat(grease.get("rawUnit").asText()).isEqualTo("세트");
        assertThat(grease.get("unitsPerSet").isNull()).isTrue();
        assertThat(grease.get("amount").decimalValue()).isEqualByComparingTo("36000");

        JsonNode medal = item(read(mech, "/api/documents/mine/" + registerIn(mech, medalDoc("새한상사"))), 1);
        assertThat(medal.get("amount").decimalValue()).isEqualByComparingTo("330000"); // 330,000.02원이 아니다
    }

    // ───── V14 ─────

    @Test
    void 개발_DB에_저장된_예전_판독_지시문에도_V14와_V16이_코드와_같은_단위_문장을_넣는다() throws Exception {
        String v14 = migration("V14__set_unit_conversion.sql");
        String v16 = migration("V16__out_method_and_shared_consumable.sql");
        String update = v14.substring(v14.indexOf("UPDATE settings")) + "\n"
                + v16.substring(v16.indexOf("UPDATE settings"));
        for (SettingKey key : List.of(SettingKey.AI_OCR_READ_PROMPT, SettingKey.AI_READ_PROMPT)) {
            String now = key.defaultValue();
            assertThat(now).as(key.key()).contains(UNIT_SENTENCE).contains("\"품번\":\"\",\"단위\":\"\",\"수량\":0,");
            String before = now.replace(UNIT_SENTENCE, "").replace("\"단위\":\"\",", "");
            try {
                setting(key, before);
                jdbc.sql(update).update();
                assertThat(stored(key)).as(key.key()).isEqualTo(now);
                jdbc.sql(update).update();
                assertThat(stored(key)).as(key.key()).isEqualTo(now); // 두 번 들어가지 않는다

                // 관리자가 고쳐 기준 문장이 없는 지시문은 그대로 둔다
                setting(key, "관리자가 직접 쓴 지시문");
                jdbc.sql(update).update();
                assertThat(stored(key)).isEqualTo("관리자가 직접 쓴 지시문");
            } finally {
                setting(key, now);
            }
        }
    }

    /** 정비원이 입고로 올리고 확인까지 해서 관리팀 검토 대기로 보낸다 */
    private long registerIn() throws Exception {
        return registerIn(mechanic(), IN_DOC);
    }

    /** 커민스 대메달 1SET 330,000원 한 줄짜리 거래명세서 */
    private long registerMedal(String vendor) throws Exception {
        return registerIn(mechanic(), medalDoc(vendor));
    }

    private String medalDoc(String vendor) {
        return "{\"문서종류\":\"거래명세서\",\"거래처\":\"" + vendor + "\",\"일자\":\"" + today()
                + "\",\"차량번호\":null,\"판독상태\":\"성공\",\"품목\":[{\"원문품명\":\"커민스 대메달\",\"품번\":\"3945917\","
                + "\"단위\":\"SET\",\"수량\":1,\"단가\":330000}]}";
    }

    private String today() {
        return LocalDate.now(clock).toString();
    }

    private JsonNode settlementRow(MockHttpSession admin, long id) throws Exception {
        for (JsonNode d : read(admin, "/api/report/settlement?from=" + today() + "&to=" + today()).get("documents")) {
            if (d.get("id").asLong() == id) {
                return d;
            }
        }
        throw new AssertionError("결산에 문서 " + id + " 없음");
    }

    private long registerIn(MockHttpSession mech, String reading) throws Exception {
        setting(SettingKey.SIMULATION_RESULT_IN, reading);
        long id = register(mech, "IN");
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        return id;
    }

    private BigDecimal confirmedIn(MockHttpSession admin, String code) throws Exception {
        for (JsonNode row : read(admin, "/api/stock")) {
            if (row.get("code").asText().equals(code)) {
                return row.get("confirmedIn").decimalValue();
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

    private String stored(SettingKey key) {
        return jdbc.sql("SELECT value FROM settings WHERE key = :key").param("key", key.key())
                .query(String.class).single();
    }

    private String migration(String file) throws IOException {
        return new String(getClass().getResourceAsStream("/db/migration/" + file).readAllBytes(),
                StandardCharsets.UTF_8);
    }

    private void setting(SettingKey key, String value) {
        jdbc.sql("UPDATE settings SET value = :v WHERE key = :k").param("v", value).param("k", key.key()).update();
    }
}
