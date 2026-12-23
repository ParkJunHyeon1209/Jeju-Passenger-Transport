package com.jeju.inventory.stock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.common.TableFiles;
import com.jeju.inventory.support.ApiTest;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/** 재고 파일 불러오기. 시험마다 새 부품 두 개(재고 10, -3)를 만든다. */
class StockImportTest extends ApiTest {

    private MockHttpSession me;
    private String codeA;
    private String codeB;
    private long a;
    private long b;

    @BeforeEach
    void newParts() throws Exception {
        me = serverAdmin();
        codeA = "TST-IA-" + System.nanoTime();
        codeB = "TST-IB-" + System.nanoTime();
        a = part(codeA, 10);
        b = part(codeB, -3);
    }

    @Test
    void 미리보기는_현재고와_다른_품목을_알려_줄_뿐_저장하지_않는다() throws Exception {
        JsonNode p = preview("표준코드,수량,사유\n" + codeA.toLowerCase() + ",\"1,012.5\",창고 실사\n" + codeB + ",-3,\n", 200);
        assertThat(p.get("changed").asInt()).isEqualTo(1);
        assertThat(p.get("same").asInt()).isEqualTo(1);
        assertThat(p.get("errors").asInt()).isZero();
        JsonNode row = p.at("/rows/0");
        assertThat(row.get("lineNo").asInt()).isEqualTo(2);
        assertThat(row.get("partId").asLong()).isEqualTo(a);
        assertThat(row.get("code").asText()).isEqualTo(codeA);
        assertThat(row.get("before").asInt()).isEqualTo(10);
        assertThat(row.get("after").asDouble()).isEqualTo(1012.5);
        assertThat(row.get("reason").asText()).isEqualTo("창고 실사");
        assertThat(p.at("/rows/1/status").asText()).isEqualTo("SAME");
        assertThat(adjustments()).isZero();
    }

    @Test
    void 잘못된_줄은_까닭과_함께_오류로_나온다() throws Exception {
        JsonNode rows = preview("표준코드,수량\n없는코드,1\n" + codeA + ",열개\n" + codeA + ",3\n" + codeB + ",-1\n,5\n", 200)
                .get("rows");
        assertThat(rows).allSatisfy(r -> assertThat(r.get("status").asText()).isEqualTo("ERROR"));
        assertThat(rows.at("/0/error").asText()).contains("등록되지 않은");
        assertThat(rows.at("/1/error").asText()).contains("숫자가 아닙니다");
        assertThat(rows.at("/2/error").asText()).contains("3번 줄과 같은");
        assertThat(rows.at("/3/error").asText()).contains("0 이상");
        assertThat(rows.at("/4/error").asText()).contains("비어 있습니다");
        assertThat(preview("표준코드,수량\n" + codeA + ",\n", 200).at("/rows/0/error").asText()).contains("비어 있습니다");
        assertThat(preview("코드,수량\n" + codeA + ",1\n", 400).get("code").asText()).isEqualTo("COLUMNS_MISSING");
    }

    @Test
    void 내보낸_재고_엑셀을_그대로_올리면_바뀌는_것이_없다() throws Exception {
        JsonNode p = upload(me, "/api/stock/import/preview", "재고.xlsx", download(me, "/api/stock/excel"), Map.of(), 200);
        assertThat(p.get("same").asInt()).isEqualTo(p.get("rows").size()).isGreaterThan(1);
    }

    @Test
    void 엑셀_숫자와_한국어_엑셀_CSV도_읽는다() throws Exception {
        byte[] xlsx = TableFiles.xlsx(List.of(new TableFiles.SheetData("재고", List.of("표준코드", "수량"),
                List.of(List.of(codeA, 1234.5), List.of(codeB, 7)))));
        JsonNode rows = upload(me, "/api/stock/import/preview", "a.xlsx", xlsx, Map.of(), 200).get("rows");
        assertThat(rows.at("/0/after").asDouble()).isEqualTo(1234.5);
        assertThat(rows.at("/1/after").asDouble()).isEqualTo(7);

        byte[] csv = ("표준코드,현재고\r\n" + codeA + ",22.\r\n").getBytes(Charset.forName("MS949"));
        assertThat(upload(me, "/api/stock/import/preview", "a.csv", csv, Map.of(), 200).at("/rows/0/after").asInt())
                .isEqualTo(22);
    }

    @Test
    void 반영하면_품목마다_사유와_함께_조정이_쌓이고_기초재고는_그대로다() throws Exception {
        JsonNode result = apply(List.of(item(b, 4, -3, "입고 누락"), item(a, 8, 10, "창고 실사")), me, 200);
        assertThat(result.get("adjusted").asInt()).isEqualTo(2);
        assertThat(onHand(a)).isEqualTo(8);
        assertThat(onHand(b)).isEqualTo(4);
        assertThat(count("SELECT opening_stock FROM parts WHERE id = " + a)).isEqualTo(10);
        assertThat(count("SELECT COUNT(*) FROM stock_adjustments WHERE part_id = " + b
                + " AND quantity = 7 AND reason = '입고 누락'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE action = 'STOCK_ADJUST' AND target_id = " + a
                + " AND reason = '창고 실사'")).isEqualTo(1);
    }

    @Test
    void 하나라도_안_되면_아무것도_저장하지_않고_어느_품목인지_알려_준다() throws Exception {
        JsonNode changed = apply(List.of(item(a, 8, 10, "실사"), item(b, 4, 0, "실사")), me, 409);
        assertThat(changed.get("code").asText()).isEqualTo("STOCK_CHANGED");
        assertThat(changed.get("message").asText()).startsWith(codeB);
        assertThat(apply(List.of(item(a, 8, 10, "실사"), item(b, 4, -3, " ")), me, 400).get("code").asText())
                .isEqualTo("REASON_REQUIRED");
        apply(List.of(item(a, 8, 10, "실사"), item(a, 7, 10, "실사")), me, 409);
        apply(List.of(), me, 400);
        assertThat(adjustments()).isZero();
        assertThat(onHand(a)).isEqualTo(10);
    }

    @Test
    void 서버_관리자만_쓸_수_있다() throws Exception {
        byte[] file = ("표준코드,수량\n" + codeA + ",1\n").getBytes(StandardCharsets.UTF_8);
        for (MockHttpSession other : List.of(admin(), mechanic())) {
            upload(other, "/api/stock/import/preview", "a.csv", file, Map.of(), 403);
            apply(List.of(item(a, 8, 10, "실사")), other, 403);
        }
        assertThat(adjustments()).isZero();
    }

    // ───────────── 도우미 ─────────────

    private long part(String code, int opening) {
        return jdbc.sql("""
                        INSERT INTO parts (code, name, part_kind_id, scope, unit, safety_stock, opening_stock)
                        VALUES (:code, '불러오기 시험 부품', (SELECT MIN(id) FROM part_kinds), 'ALL', 'EA', 2, :opening)
                        RETURNING id""").param("code", code).param("opening", opening).query(Long.class).single();
    }

    private JsonNode preview(String csv, int status) throws Exception {
        return upload(me, "/api/stock/import/preview", "재고.csv", csv.getBytes(StandardCharsets.UTF_8), Map.of(), status);
    }

    private JsonNode apply(List<Map<String, Object>> items, MockHttpSession session, int status) throws Exception {
        return call(post("/api/stock/adjustments"), session, Map.of("items", items), status);
    }

    private static Map<String, Object> item(long partId, int onHand, int expected, String reason) {
        return Map.of("partId", partId, "onHand", onHand, "expectedOnHand", expected, "reason", reason);
    }

    private int onHand(long partId) {
        return count("SELECT on_hand FROM stock_view WHERE part_id = " + partId);
    }

    private int adjustments() {
        return count("SELECT COUNT(*) FROM stock_adjustments WHERE part_id IN (" + a + ", " + b + ")");
    }
}
