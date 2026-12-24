package com.jeju.inventory.stock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.support.ApiTest;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** 품목별 입출고 내역(A-07). 시험마다 새 부품(기초재고 10)을 만들어 다른 시험의 승인 문서와 섞이지 않게 한다. */
class StockHistoryTest extends ApiTest {

    private static final String WIDE = "?from=2026-01-01&to=2099-12-31";

    private MockHttpSession admin;
    private long partId;
    private String code;

    @BeforeEach
    void newPart() throws Exception {
        admin = admin();
        code = "TST-ALL-" + System.nanoTime();
        partId = jdbc.sql("""
                        INSERT INTO parts (code, name, part_kind_id, scope, unit, safety_stock, opening_stock)
                        VALUES (:code, '내역 시험 부품', (SELECT MIN(id) FROM part_kinds), 'ALL', 'EA', 2, 10)
                        RETURNING id""").param("code", code).query(Long.class).single();
    }

    @Test
    void 승인한_문서만_최근_승인부터_그때_재고와_함께_나온다() throws Exception {
        long in = approved("IN", 5, 1000, "2026-11-02T01:00:00Z");
        long out = approved("OUT", 3, null, "2026-11-03T01:00:00Z");
        review("IN", 100, 1000); // 검토 대기 문서는 재고에 없으므로 내역에도 없다

        JsonNode h = history(WIDE);
        assertThat(h.get("code").asText()).isEqualTo(code);
        assertThat(h.get("unit").asText()).isEqualTo("EA");
        assertThat(ids(h)).containsExactly(out, in);

        JsonNode latest = h.at("/entries/0");
        assertThat(latest.get("direction").asText()).isEqualTo("OUT");
        assertThat(latest.get("quantity").asInt()).isEqualTo(3);
        assertThat(latest.get("plateNo").asText()).isEqualTo("79아3172");
        assertThat(latest.get("unitPrice").isNull()).isTrue(); // 단가는 입고만
        assertThat(latest.get("balanceAfter").asInt()).isEqualTo(12); // 10 + 5 - 3
        assertThat(latest.get("approvedAt").asText()).startsWith("2026-11-03T01:00:00");

        JsonNode first = h.at("/entries/1");
        assertThat(first.get("vendorName").asText()).isEqualTo("새한상사");
        assertThat(first.get("docNo").asText()).startsWith("D");
        assertThat(first.get("docDate").asText()).isEqualTo("2026-11-20");
        assertThat(first.get("unitPrice").asInt()).isEqualTo(1000);
        assertThat(first.get("balanceAfter").asInt()).isEqualTo(15);
    }

    @Test
    void 내역의_끝_재고는_재고_현황의_현재고와_같고_승인을_취소하면_둘_다_되돌아간다() throws Exception {
        approved("IN", 5, 1000, "2026-11-02T01:00:00Z");
        long out = approved("OUT", 3, null, "2026-11-03T01:00:00Z");
        assertThat(history(WIDE).get("endBalance").asInt()).isEqualTo(12).isEqualTo(onHand());

        JsonNode doc = read(admin, "/api/documents/" + out);
        call(post("/api/documents/" + out + "/unapprove"), admin,
                Map.of("version", doc.get("version").asLong(), "reason", "수량 확인"), 200);
        JsonNode h = history(WIDE);
        assertThat(ids(h)).doesNotContain(out);
        assertThat(h.get("endBalance").asInt()).isEqualTo(15).isEqualTo(onHand());
    }

    @Test
    void 기간은_한국_시간_승인일로_자르고_시작과_끝_재고는_기간_밖_입출고까지_센다() throws Exception {
        approved("IN", 5, 1000, "2026-11-01T14:59:00Z"); // 한국 시간 11/1 23:59 → 기간 전
        long firstDay = approved("IN", 4, 2000, "2026-11-01T15:00:00Z"); // 11/2 00:00
        long lastDay = approved("OUT", 1, null, "2026-11-03T14:59:00Z"); // 11/3 23:59
        approved("OUT", 2, null, "2026-11-03T15:00:00Z"); // 11/4 00:00 → 기간 뒤

        JsonNode h = history("?from=2026-11-02&to=2026-11-03");
        assertThat(ids(h)).containsExactly(lastDay, firstDay);
        assertThat(h.get("startBalance").asInt()).isEqualTo(15);
        assertThat(h.get("inQuantity").asInt()).isEqualTo(4);
        assertThat(h.get("outQuantity").asInt()).isEqualTo(1);
        assertThat(h.get("endBalance").asInt()).isEqualTo(18);
        assertThat(h.get("inAmount").asInt()).isEqualTo(8000);
        assertThat(h.at("/entries/0/balanceAfter").asInt()).isEqualTo(18);
        assertThat(h.at("/entries/1/balanceAfter").asInt()).isEqualTo(19);
    }

    @Test
    void 영수증은_적힌_금액이_부가세_포함_금액이고_거래명세서는_부가세를_더한다() throws Exception {
        long receipt = approved("IN", 2, 61200, "2026-11-02T01:00:00Z");
        jdbc.sql("UPDATE documents SET doc_type = '영수증' WHERE id = :id").param("id", receipt).update();
        approved("IN", 1, 1000, "2026-11-03T01:00:00Z");
        approved("OUT", 1, null, "2026-11-04T01:00:00Z");

        JsonNode h = history(WIDE);
        assertThat(h.at("/entries/0/amountWithVat").isNull()).isTrue(); // 출고는 금액이 없다
        assertThat(h.at("/entries/0/vatIncluded").asBoolean()).isFalse();
        assertThat(h.at("/entries/1/amountWithVat").asInt()).isEqualTo(1100);
        assertThat(h.at("/entries/1/vatIncluded").asBoolean()).isFalse();
        assertThat(h.at("/entries/2/unitPrice").asInt()).isEqualTo(61200); // 단가는 적힌 그대로
        assertThat(h.at("/entries/2/amountWithVat").asInt()).isEqualTo(122400);
        assertThat(h.at("/entries/2/vatIncluded").asBoolean()).isTrue();
        assertThat(h.get("inAmountWithVat").asInt()).isEqualTo(123500);
        assertThat(h.get("inAmount").asInt()).isEqualTo(112273); // (122,400 - 부가세 11,127) + 1,000
    }

    @Test
    void 페이지를_나눠도_합계와_재고는_기간_전체_값이다() throws Exception {
        String same = "2026-11-02T01:00:00Z"; // 같은 시각에 승인돼도 순서가 흔들리지 않아야 한다
        long a = approved("IN", 1, 100, same);
        long b = approved("IN", 2, 100, same);
        long c = approved("IN", 3, 100, same);

        JsonNode p0 = history(WIDE + "&page=0&size=2");
        JsonNode p1 = history(WIDE + "&page=1&size=2");
        assertThat(ids(p0)).containsExactly(c, b);
        assertThat(ids(p1)).containsExactly(a);
        assertThat(p0.at("/entries/0/balanceAfter").asInt()).isEqualTo(16);
        assertThat(p0.at("/entries/1/balanceAfter").asInt()).isEqualTo(13);
        assertThat(p1.at("/entries/0/balanceAfter").asInt()).isEqualTo(11);
        for (JsonNode p : List.of(p0, p1)) {
            assertThat(p.get("totalCount").asInt()).isEqualTo(3);
            assertThat(p.get("inQuantity").asInt()).isEqualTo(6);
            assertThat(p.get("endBalance").asInt()).isEqualTo(16);
        }
        assertThat(history(WIDE).get("size").asInt()).isEqualTo(50);
        assertThat(history(WIDE + "&page=-1&size=9999").get("size").asInt()).isEqualTo(200);
    }

    @Test
    void 입출고가_없으면_빈_목록과_기초재고가_나온다() throws Exception {
        JsonNode h = history(WIDE);
        assertThat(h.get("entries")).isEmpty();
        assertThat(h.get("totalCount").asInt()).isZero();
        assertThat(h.get("startBalance").asInt()).isEqualTo(10);
        assertThat(h.get("endBalance").asInt()).isEqualTo(10);
    }

    @Test
    void 없는_부품과_거꾸로_된_기간은_이유를_알려_준다() throws Exception {
        assertThat(read(admin, "/api/stock/999999999/history" + WIDE, 404).get("code").asText()).isEqualTo("NOT_FOUND");
        assertThat(read(admin, url("?from=2026-11-03&to=2026-11-02"), 400).get("code").asText())
                .isEqualTo("INVALID_PERIOD");
        read(admin, url(""), 400); // 기간을 빠뜨림
        read(mechanic(), url(WIDE), 403); // 정비원은 부족·음수 재고만 본다
    }

    // ───────────── 재고 조정 ─────────────

    @Test
    void 서버_관리자가_수량을_고치면_차이만큼_조정_한_줄이_쌓이고_현재고가_바뀐다() throws Exception {
        approved("IN", 5, 1000, "2026-11-02T01:00:00Z");
        JsonNode row = adjust(serverAdmin(), 12, 15, "실사 결과", 200);
        assertThat(row.get("onHand").asInt()).isEqualTo(12).isEqualTo(onHand());
        assertThat(row.get("adjusted").asInt()).isEqualTo(-3);
        assertThat(row.get("confirmedIn").asInt()).isEqualTo(5); // 입고·출고 합계는 서류 그대로

        JsonNode h = history(WIDE);
        assertThat(h.get("totalCount").asInt()).isEqualTo(2);
        assertThat(h.get("adjustedQuantity").asInt()).isEqualTo(-3);
        assertThat(h.get("inQuantity").asInt()).isEqualTo(5);
        assertThat(h.get("outQuantity").asInt()).isZero();
        assertThat(h.get("endBalance").asInt()).isEqualTo(12);
        JsonNode line = h.at("/entries/0");
        assertThat(line.get("documentId").isNull()).isTrue();
        assertThat(line.get("direction").isNull()).isTrue();
        assertThat(line.get("quantity").asInt()).isEqualTo(-3);
        assertThat(line.get("balanceAfter").asInt()).isEqualTo(12);
        assertThat(line.get("reason").asText()).isEqualTo("실사 결과");
        assertThat(line.get("adjustedBy").asText()).isEqualTo("관리팀 A");
        assertThat(h.at("/entries/1/reason").isNull()).isTrue();

        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE action = 'STOCK_ADJUST' AND target_id = %d AND field = 'onHand'
                  AND before_value = '15' AND after_value = '12' AND reason = '실사 결과'""".formatted(partId))).isEqualTo(1);
    }

    @Test
    void 조정은_그날부터만_반영되어_지난_재고와_결산이_그대로다() throws Exception {
        adjust(serverAdmin(), 4, 10, "분실", 200);
        jdbc.sql("UPDATE stock_adjustments SET adjusted_at = :at WHERE part_id = :id")
                .param("at", Timestamp.from(Instant.parse("2026-11-09T15:00:00Z"))) // 한국 시간 11/10 00:00
                .param("id", partId).update();

        assertThat(history("?from=2026-11-01&to=2026-11-09").get("endBalance").asInt()).isEqualTo(10);
        assertThat(history("?from=2026-11-10&to=2026-11-10").get("startBalance").asInt()).isEqualTo(10);
        assertThat(history("?from=2026-11-10&to=2026-11-10").get("endBalance").asInt()).isEqualTo(4);
        assertThat(history("?from=2026-11-11&to=2026-11-12").get("startBalance").asInt()).isEqualTo(4);

        assertSettlement("2026-11-01", "2026-11-09", 10, 0, 10);
        assertSettlement("2026-11-10", "2026-11-10", 10, -6, 4);
        assertSettlement("2026-11-11", "2026-11-12", 4, 0, 4);

        // 입출고 대장에 적을 조정 내역도 같은 날짜 기준이다
        assertThat(settlementAdjustments("2026-11-01", "2026-11-09")).isEmpty();
        assertThat(settlementAdjustments("2026-11-11", "2026-11-12")).isEmpty();
        List<JsonNode> rows = settlementAdjustments("2026-11-10", "2026-11-10");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0).get("day").asText()).isEqualTo("2026-11-10");
        assertThat(rows.get(0).get("quantity").asInt()).isEqualTo(-6);
        assertThat(rows.get(0).get("reason").asText()).isEqualTo("분실");
        assertThat(rows.get(0).get("adjustedBy").asText()).isEqualTo("관리팀 A");
    }

    @Test
    void 관리팀과_정비원은_수량을_고칠_수_없다() throws Exception {
        adjust(admin, 12, 10, "실사", 403);
        adjust(mechanic(), 12, 10, "실사", 403);
        assertThat(onHand()).isEqualTo(10);
    }

    @Test
    void 잘못된_수량과_빈_사유와_그사이_바뀐_재고는_저장하지_않는다() throws Exception {
        MockHttpSession me = serverAdmin();
        assertThat(adjust(me, -1, 10, "실사", 400).get("code").asText()).isEqualTo("NEGATIVE_VALUE");
        assertThat(adjust(me, 1.234, 10, "실사", 400).get("code").asText()).isEqualTo("INVALID_INPUT");
        assertThat(adjust(me, 12, 10, "  ", 400).get("code").asText()).isEqualTo("REASON_REQUIRED");
        assertThat(adjust(me, 10, 10, "실사", 400).get("code").asText()).isEqualTo("SAME_QUANTITY");
        assertThat(adjust(me, 12, 9, "실사", 409).get("code").asText()).isEqualTo("STOCK_CHANGED");
        call(post("/api/stock/999999999/adjustments"), me,
                Map.of("onHand", 1, "expectedOnHand", 0, "reason", "실사"), 404);
        assertThat(count("SELECT COUNT(*) FROM stock_adjustments WHERE part_id = " + partId)).isZero();
        assertThat(onHand()).isEqualTo(10);
    }

    @Test
    void 조정한_부품은_기초재고를_바꿀_수_없다() throws Exception {
        adjust(serverAdmin(), 12, 10, "실사", 200);
        assertThat(call(put("/api/master/parts/" + partId), admin, Map.of("openingStock", 3), 409).get("code").asText())
                .isEqualTo("OPENING_LOCKED");
    }

    // ───────────── 재고 수정 이력(모든 품목) ─────────────

    @Test
    void 수정_이력에는_고칠_때의_전후_재고가_남고_나중에_승인을_취소해도_그대로다() throws Exception {
        long in = approved("IN", 5, 1000, "2026-11-02T01:00:00Z");
        adjust(serverAdmin(), 12, 15, "실사 결과", 200);
        adjust(serverAdmin(), 12.5, 12, "다시 셈", 200);
        JsonNode doc = read(admin, "/api/documents/" + in);
        call(post("/api/documents/" + in + "/unapprove"), admin,
                Map.of("version", doc.get("version").asLong(), "reason", "수량 확인"), 200);

        JsonNode found = adjustments(WIDE + "&keyword=" + code.toLowerCase());
        assertThat(found.get("totalCount").asInt()).isEqualTo(2);
        JsonNode latest = found.at("/entries/0");
        assertThat(latest.get("before").asDouble()).isEqualTo(12);
        assertThat(latest.get("after").asDouble()).isEqualTo(12.5);
        assertThat(latest.get("quantity").asDouble()).isEqualTo(0.5);
        JsonNode first = found.at("/entries/1");
        assertThat(first.get("partId").asLong()).isEqualTo(partId);
        assertThat(first.get("partCode").asText()).isEqualTo(code);
        assertThat(first.get("before").asInt()).isEqualTo(15);
        assertThat(first.get("after").asInt()).isEqualTo(12);
        assertThat(first.get("quantity").asInt()).isEqualTo(-3);
        assertThat(first.get("reason").asText()).isEqualTo("실사 결과");
        assertThat(first.get("adjustedBy").asText()).isEqualTo("관리팀 A");
    }

    @Test
    void 수정_이력은_한국_시간_조정일로_자르고_사유로_찾고_페이지를_나눈다() throws Exception {
        String reason = "100%_확인 " + code;
        adjust(serverAdmin(), 4, 10, reason, 200);
        adjust(serverAdmin(), 6, 4, "다른 사유", 200);
        jdbc.sql("UPDATE stock_adjustments SET adjusted_at = :at WHERE part_id = :id")
                .param("at", Timestamp.from(Instant.parse("2026-11-09T15:00:00Z"))) // 한국 시간 11/10 00:00
                .param("id", partId).update();

        String byCode = "&keyword=" + code;
        assertThat(adjustments("?from=2026-11-01&to=2026-11-09" + byCode).get("entries")).isEmpty();
        assertThat(adjustments("?from=2026-11-11&to=2026-11-12" + byCode).get("entries")).isEmpty();
        assertThat(adjustments("?from=2026-11-10&to=2026-11-10" + byCode).get("totalCount").asInt()).isEqualTo(2);

        JsonNode second = adjustments("?from=2026-11-10&to=2026-11-10&page=1&size=1" + byCode);
        assertThat(second.get("totalCount").asInt()).isEqualTo(2);
        assertThat(second.get("entries")).hasSize(1);
        assertThat(second.at("/entries/0/reason").asText()).isEqualTo(reason);

        JsonNode byReason = read(admin, get("/api/stock/adjustments").param("from", "2026-11-10")
                .param("to", "2026-11-10").param("keyword", reason));
        assertThat(byReason.get("totalCount").asInt()).isEqualTo(1);
        JsonNode wildcard = read(admin, get("/api/stock/adjustments").param("from", "2026-11-10")
                .param("to", "2026-11-10").param("keyword", "1%확인 " + code));
        assertThat(wildcard.get("totalCount").asInt()).isZero(); // %는 글자 그대로 찾는다
    }

    @Test
    void 수정_이력은_관리팀만_보고_거꾸로_된_기간은_이유를_알려_준다() throws Exception {
        read(mechanic(), "/api/stock/adjustments" + WIDE, 403);
        read(serverAdmin(), "/api/stock/adjustments" + WIDE, 200);
        assertThat(read(admin, "/api/stock/adjustments?from=2026-11-03&to=2026-11-02", 400).get("code").asText())
                .isEqualTo("INVALID_PERIOD");
    }

    // ───────────── 도우미 ─────────────

    private JsonNode adjustments(String query) throws Exception {
        return read(admin, "/api/stock/adjustments" + query);
    }

    private JsonNode read(MockHttpSession session, MockHttpServletRequestBuilder request) throws Exception {
        return json.readTree(mvc.perform(request.session(session)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private JsonNode adjust(MockHttpSession session, Number onHand, Number expected, String reason, int status)
            throws Exception {
        return call(post("/api/stock/" + partId + "/adjustments"), session,
                Map.of("onHand", onHand, "expectedOnHand", expected, "reason", reason), status);
    }

    private List<JsonNode> settlementAdjustments(String from, String to) throws Exception {
        String code = jdbc.sql("SELECT code FROM parts WHERE id = :id").param("id", partId).query(String.class).single();
        List<JsonNode> rows = new ArrayList<>();
        read(admin, "/api/report/settlement?from=" + from + "&to=" + to).get("adjustments").forEach(row -> {
            if (row.get("partCode").asText().equals(code)) {
                rows.add(row);
            }
        });
        return rows;
    }

    private void assertSettlement(String from, String to, int start, int adjusted, int end) throws Exception {
        for (JsonNode row : read(admin, "/api/report/settlement?from=" + from + "&to=" + to).get("byPart")) {
            if (row.get("partId").asLong() == partId) {
                assertThat(row.get("start").asInt()).isEqualTo(start);
                assertThat(row.get("adjusted").asInt()).isEqualTo(adjusted);
                assertThat(row.get("end").asInt()).isEqualTo(end);
                return;
            }
        }
        throw new AssertionError("결산에 시험 부품이 없습니다.");
    }

    private String url(String query) {
        return "/api/stock/" + partId + "/history" + query;
    }

    private JsonNode history(String query) throws Exception {
        return read(admin, url(query));
    }

    private int onHand() throws Exception {
        for (JsonNode row : read(admin, "/api/stock")) {
            if (row.get("partId").asLong() == partId) {
                return row.get("onHand").asInt();
            }
        }
        throw new AssertionError("재고 현황에 시험 부품이 없습니다.");
    }

    private static List<Long> ids(JsonNode history) {
        List<Long> ids = new ArrayList<>();
        history.get("entries").forEach(e -> ids.add(e.get("documentId").asLong()));
        return ids;
    }

    /** 첫 줄만 시험 부품이고 나머지 줄은 부품 아님인 검토 대기 문서. */
    private long review(String direction, int quantity, Integer unitPrice) throws Exception {
        MockHttpSession mech = mechanic();
        long id = register(mech, direction);
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        jdbc.sql("UPDATE document_items SET not_part = true WHERE document_id = :id AND line_no <> 1")
                .param("id", id).update();
        jdbc.sql("""
                        UPDATE document_items SET part_id = :part, out_method = 'NORMAL', mapping_method = 'MANAGER_SELECTED',
                               quantity = :quantity, unit_price = :price
                        WHERE document_id = :id AND line_no = 1""")
                .param("part", partId).param("quantity", quantity).param("price", unitPrice).param("id", id).update();
        return id;
    }

    /** 실제 승인 API로 승인한 뒤, 승인 시각만 시험할 시각으로 옮긴다. */
    private long approved(String direction, int quantity, Integer unitPrice, String approvedAt) throws Exception {
        long id = review(direction, quantity, unitPrice);
        JsonNode doc = read(admin, "/api/documents/" + id);
        call(post("/api/documents/" + id + "/approve"), admin, Map.of("version", doc.get("version").asLong()), 200);
        jdbc.sql("UPDATE documents SET approved_at = :at WHERE id = :id")
                .param("at", Timestamp.from(Instant.parse(approvedAt))).param("id", id).update();
        return id;
    }
}
