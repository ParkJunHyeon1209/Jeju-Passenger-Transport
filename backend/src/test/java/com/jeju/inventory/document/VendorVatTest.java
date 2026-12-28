package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.support.ApiTest;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/**
 * 거래처마다 다른 부가세 포함 여부(DB v4.2 거래처 탭 "단가 입력 방식", 2026-12-23).
 * 전구 24V(직전단가 1,500원, 공급가) 5개를 1,650원에 들여온 서류로 확인한다.
 * 부가세 포함 거래처(조양상사)면 1,650원은 1,500원 + 부가세라 단가 오차가 아니고 결산 공급가는 7,500원,
 * 공급가액 거래처(새한상사)면 10% 비싼 값이라 단가 오차이고 결산 공급가는 8,250원이다.
 * 판독은 시뮬레이션 결과(입고)를 바꿔 실제 흐름 그대로 본다(CommonConsumableOutTest와 같은 방식).
 */
class VendorVatTest extends ApiTest {

    @BeforeEach
    void tightTolerance() {
        // 기준이 11%면 10% 차이는 어차피 단가 오차가 아니다. 5%로 낮춰 부가세 차이가 판단에 드러나게 한다
        setting(SettingKey.PRICE_TOLERANCE_PERCENT, "5");
        bulbPrice(1500); // 전구는 산 기록이 없어 초기 데이터의 직전단가가 빈칸이다. 비교할 값을 여기서 넣는다
    }

    @AfterEach
    void restore() {
        setting(SettingKey.PRICE_TOLERANCE_PERCENT, SettingKey.PRICE_TOLERANCE_PERCENT.defaultValue());
        setting(SettingKey.SIMULATION_RESULT_IN, SettingKey.SIMULATION_RESULT_IN.defaultValue());
        bulbPrice(null);
    }

    @Test
    void seed에_거래처의_부가세_포함_여부가_들어간다_빈칸은_모름() {
        assertThat(vat("조양상사")).isEqualTo("true");
        assertThat(vat("새한상사")).isEqualTo("false");
        assertThat(vat("삼화부속")).isNull();
        assertThat(count("SELECT COUNT(*) FROM vendors WHERE vat_included")).isEqualTo(17);
        assertThat(count("SELECT COUNT(*) FROM vendors WHERE NOT vat_included")).isEqualTo(28);
    }

    @Test
    void 부가세_포함_거래처의_거래명세서는_부가세_포함으로_계산하고_직전단가도_같은_기준으로_비교한다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerIn("거래명세서", "조양상사");
        JsonNode doc = read(admin, "/api/documents/" + id);

        assertThat(doc.get("vatIncluded").asBoolean()).isTrue();
        assertThat(doc.get("totalAmount").decimalValue()).isEqualByComparingTo("7500"); // 8,250 - 750(부가세)
        JsonNode bulb = doc.get("items").get(0);
        assertThat(bulb.at("/part/code").asText()).isEqualTo("ELC-ALL-003");
        // 직전단가 1,500원(공급가)에 부가세를 더한 1,650원과 비교 → 차이 0%, 단가 오차 아님
        assertThat(bulb.get("referencePrice").decimalValue()).isEqualByComparingTo("1650");
        assertThat(bulb.get("priceDiffPercent").decimalValue()).isEqualByComparingTo("0");
        assertThat(bulb.get("checks").toString()).doesNotContain("PRICE_DEVIATION");

        // 승인하면 결산에도 부가세를 한 번 더 더하지 않는다(공급가 7,500 · 포함 8,250)
        doc = call(post("/api/documents/" + id + "/approve"), admin, Map.of("version", doc.get("version").asLong()),
                200);
        JsonNode row = settlementRow(admin, doc, id);
        assertThat(row.get("vatIncluded").asBoolean()).isTrue();
        assertThat(row.get("amount").decimalValue()).isEqualByComparingTo("7500");
        assertThat(row.get("amountWithVat").decimalValue()).isEqualByComparingTo("8250");

        // 이 서류가 직전단가가 되어도 공급가(1,500원)로 쓰인다: 다음 공급가액 거래처 1,500원 서류는 차이 0%
        long next = registerIn("거래명세서", "새한상사", 1500);
        JsonNode nextBulb = read(admin, "/api/documents/" + next).get("items").get(0);
        assertThat(nextBulb.get("referencePrice").decimalValue()).isEqualByComparingTo("1500");
        assertThat(nextBulb.get("checks").toString()).doesNotContain("PRICE_DEVIATION");
    }

    @Test
    void 공급가액_거래처의_거래명세서는_지금처럼_부가세_별도로_계산한다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerIn("거래명세서", "새한상사");
        JsonNode doc = read(admin, "/api/documents/" + id);

        assertThat(doc.get("vatIncluded").asBoolean()).isFalse();
        assertThat(doc.get("totalAmount").decimalValue()).isEqualByComparingTo("8250");
        JsonNode bulb = doc.get("items").get(0);
        // 1,650원은 직전단가 1,500원보다 10% 비싸다 → 기준 5%를 넘어 단가 오차
        assertThat(bulb.get("referencePrice").decimalValue()).isEqualByComparingTo("1500");
        assertThat(bulb.get("checks").toString()).contains("PRICE_DEVIATION");
    }

    @Test
    void 부가세_포함_여부를_모르는_거래처는_서류_이름으로_판단한다() throws Exception {
        MockHttpSession admin = admin();
        assertThat(read(admin, "/api/documents/" + registerIn("거래명세서", "삼화부속")).get("vatIncluded").asBoolean())
                .isFalse();
        assertThat(read(admin, "/api/documents/" + registerIn("영수증", "삼화부속")).get("vatIncluded").asBoolean())
                .isTrue();
        // 공급가액 거래처라도 영수증은 부가세 포함(영수증에는 부가세 포함 금액이 적힌다)
        assertThat(read(admin, "/api/documents/" + registerIn("영수증", "새한상사")).get("vatIncluded").asBoolean())
                .isTrue();
    }

    @Test
    void 관리팀이_거래처의_부가세_포함_여부를_바꾸면_수정이력이_남고_바로_새_기준을_따른다() throws Exception {
        MockHttpSession admin = admin();
        long vendorId = count("SELECT id FROM vendors WHERE name = '삼화부속'");
        try {
            JsonNode view = call(put("/api/master/vendors/" + vendorId + "/vat-included"), admin,
                    Map.of("vatIncluded", true), 200);
            assertThat(view.get("vatIncluded").asBoolean()).isTrue();
            assertThat(count("""
                    SELECT COUNT(*) FROM audit_logs WHERE target_type = 'VENDOR' AND target_id = %d
                      AND field = 'vatIncluded' AND before_value IS NULL AND after_value = 'true'""".formatted(vendorId)))
                    .isEqualTo(1);
            assertThat(read(admin, "/api/documents/" + registerIn("거래명세서", "삼화부속")).get("vatIncluded")
                    .asBoolean()).isTrue();

            // 거래처 목록에도 보인다(모름은 null)
            Map<String, JsonNode> vendors = new HashMap<>();
            read(admin, "/api/master/vendors").forEach(v -> vendors.put(v.get("name").asText(), v));
            assertThat(vendors.get("삼화부속").get("vatIncluded").asBoolean()).isTrue();
            assertThat(vendors.get("새한상사").get("vatIncluded").asBoolean()).isFalse();
            assertThat(vendors.get("한국밧데리").get("vatIncluded").isNull()).isTrue();
        } finally {
            jdbc.sql("UPDATE vendors SET vat_included = NULL WHERE id = :id").param("id", vendorId).update();
        }
    }

    /** 전구 24V 5개, 1,650원짜리 입고를 정비원이 올리고 확인까지 해서 관리팀 검토 대기로 보낸다 */
    private long registerIn(String docType, String vendor) throws Exception {
        return registerIn(docType, vendor, 1650);
    }

    private long registerIn(String docType, String vendor, int unitPrice) throws Exception {
        setting(SettingKey.SIMULATION_RESULT_IN, json.writeValueAsString(Map.of("문서종류", docType, "거래처", vendor,
                "판독상태", "성공", "품목", java.util.List.of(Map.of("원문품명", "전구 24V", "단위", "개", "수량", 5,
                        "단가", unitPrice)))));
        MockHttpSession mech = mechanic();
        long id = register(mech, "IN");
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        return id;
    }

    private JsonNode settlementRow(MockHttpSession admin, JsonNode doc, long id) throws Exception {
        String day = doc.get("docDate").isNull() ? java.time.LocalDate.now(clock).toString()
                : doc.get("docDate").asText();
        for (JsonNode d : read(admin, "/api/report/settlement?from=" + day + "&to=" + day).get("documents")) {
            if (d.get("id").asLong() == id) {
                return d;
            }
        }
        throw new AssertionError("결산에 문서 " + id + " 없음");
    }

    private String vat(String vendor) {
        return jdbc.sql("SELECT CAST(vat_included AS text) FROM vendors WHERE name = :n").param("n", vendor)
                .query(String.class).optional().orElse(null);
    }

    private void bulbPrice(Integer price) {
        jdbc.sql("UPDATE parts SET last_price = CAST(:p AS numeric) WHERE code = 'ELC-ALL-003'").param("p", price).update();
    }

    private void setting(SettingKey key, String value) {
        jdbc.sql("UPDATE settings SET value = :v WHERE key = :k").param("v", value).param("k", key.key()).update();
    }
}
