package com.jeju.inventory.stock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.support.ApiTest;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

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
        assertThat(first.get("vendorName").asText()).isEqualTo("한라부품상사");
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

    // ───────────── 도우미 ─────────────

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
                        UPDATE document_items SET part_id = :part, mapping_method = 'MANAGER_SELECTED',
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
