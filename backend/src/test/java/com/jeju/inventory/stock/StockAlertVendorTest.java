package com.jeju.inventory.stock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.support.ApiTest;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/** 부족·음수 재고의 구매 거래처(M-07). 시험마다 안전재고에 크게 못 미치는 새 부품을 만든다. */
class StockAlertVendorTest extends ApiTest {

    private MockHttpSession mechanic;
    private MockHttpSession admin;
    private long partId;

    @BeforeEach
    void newPart() throws Exception {
        mechanic = mechanic();
        admin = admin();
        partId = jdbc.sql("""
                        INSERT INTO parts (code, name, part_kind_id, scope, unit, safety_stock, opening_stock)
                        VALUES (:code, '거래처 시험 부품', (SELECT MIN(id) FROM part_kinds), 'ALL', 'EA', 9999, 0)
                        RETURNING id""").param("code", "TST-VEN-" + System.nanoTime()).query(Long.class).single();
    }

    @Test
    void 구매_기록이_없으면_거래처가_비어_있다() throws Exception {
        assertThat(alertRow().get("lastVendorName").isNull()).isTrue();
        assertThat(detail().get("vendors")).isEmpty();
        assertThat(detail().get("partNumbers")).isEmpty();
        assertThat(detail().get("unit").asText()).isEqualTo("EA");
    }

    @Test
    void 초기_기록과_확정_입고를_합쳐_거래처별_마지막_입고를_최근_순으로_준다() throws Exception {
        initial("새한상사", "2026-10-01", 900);
        initial("태우상사", "2026-10-15", null);
        assertThat(alertRow().get("lastVendorName").asText()).isEqualTo("태우상사");

        approvedIn("새한상사", "2026-11-20", 1000);
        assertThat(alertRow().get("lastVendorName").asText()).isEqualTo("새한상사");
        assertThat(vendors()).containsExactly("새한상사 2026-11-20 1000", "태우상사 2026-10-15 null");
    }

    @Test
    void 승인_전과_승인_취소한_입고는_세지_않는다() throws Exception {
        initial("태우상사", "2026-10-15", 700);
        long id = approvedIn("새한상사", "2026-11-20", 1000);
        JsonNode doc = read(admin, "/api/documents/" + id);
        call(post("/api/documents/" + id + "/unapprove"), admin,
                Map.of("version", doc.get("version").asLong(), "reason", "수량 확인"), 200);
        assertThat(alertRow().get("lastVendorName").asText()).isEqualTo("태우상사");
        assertThat(vendors()).containsExactly("태우상사 2026-10-15 700");
    }

    @Test
    void 나중에_승인했어도_서류_일자가_늦은_거래처가_먼저다() throws Exception {
        approvedIn("태우상사", "2026-11-20", 500);
        approvedIn("새한상사", "2026-11-10", 400);
        assertThat(alertRow().get("lastVendorName").asText()).isEqualTo("태우상사");
        assertThat(vendors()).containsExactly("태우상사 2026-11-20 500", "새한상사 2026-11-10 400");
    }

    @Test
    void 단가는_부가세를_뺀_값이고_마지막_입고에_단가가_없으면_그전_단가를_준다() throws Exception {
        approvedIn("조양상사", "2026-11-10", 1100); // 부가세 포함으로 적는 거래처
        assertThat(vendors()).containsExactly("조양상사 2026-11-10 1000");

        long later = approvedIn("조양상사", "2026-11-20", 2200);
        jdbc.sql("UPDATE document_items SET unit_price = NULL WHERE document_id = :id").param("id", later).update();
        assertThat(vendors()).containsExactly("조양상사 2026-11-20 1000");
    }

    @Test
    void 품번과_그_품번을_쓰는_거래처를_준다() throws Exception {
        String no = "V" + System.nanoTime();
        jdbc.sql("""
                        INSERT INTO part_numbers (part_id, part_no, vendor_id)
                        VALUES (:id, :a, NULL), (:id, :b, (SELECT id FROM vendors WHERE name = '새한상사'))""")
                .param("id", partId).param("a", no + "-1").param("b", no + "-2").update();
        JsonNode numbers = detail().get("partNumbers");
        assertThat(numbers).hasSize(2);
        assertThat(numbers.at("/0/partNo").asText()).isEqualTo(no + "-1");
        assertThat(numbers.at("/0/vendorName").isNull()).isTrue();
        assertThat(numbers.at("/1/vendorName").asText()).isEqualTo("새한상사");
    }

    @Test
    void 부족하지_않은_품목은_주지_않는다() throws Exception {
        jdbc.sql("UPDATE parts SET safety_stock = 0 WHERE id = :id").param("id", partId).update();
        assertThat(read(mechanic, url(), 404).get("code").asText()).isEqualTo("NOT_IN_ALERTS");
        assertThat(read(mechanic, "/api/stock/alerts/999999999", 404).get("code").asText()).isEqualTo("NOT_FOUND");
        read(new MockHttpSession(), url(), 401);
    }

    @Test
    void 사용_중지한_부품도_부족하면_재고_현황과_똑같이_센다() throws Exception {
        jdbc.sql("UPDATE parts SET active = false WHERE id = :id").param("id", partId).update();
        assertThat(alertRow().get("active").asBoolean()).isFalse();
        assertThat(detail().get("unit").asText()).isEqualTo("EA");

        long low = StreamSupport.stream(read(admin, "/api/stock").spliterator(), false)
                .filter(r -> !r.get("status").asText().equals("NORMAL")).count();
        JsonNode dashboard = read(admin, "/api/report/dashboard");
        assertThat(read(mechanic, "/api/stock/alerts")).hasSize((int) low);
        assertThat(dashboard.get("stockNegative").asLong() + dashboard.get("stockShortage").asLong()).isEqualTo(low);
    }

    // ───────────── 도우미 ─────────────

    private String url() {
        return "/api/stock/alerts/" + partId;
    }

    private JsonNode detail() throws Exception {
        return read(mechanic, url());
    }

    private JsonNode alertRow() throws Exception {
        for (JsonNode row : read(mechanic, "/api/stock/alerts")) {
            if (row.get("partId").asLong() == partId) {
                return row;
            }
        }
        throw new AssertionError("부족 재고에 시험 부품이 없습니다.");
    }

    /** "거래처 일자 단가" */
    private List<String> vendors() throws Exception {
        return StreamSupport.stream(detail().get("vendors").spliterator(), false)
                .map(v -> v.get("vendorName").asText() + " " + v.get("lastInDate").asText() + " "
                        + (v.get("lastUnitPrice").isNull() ? null : v.get("lastUnitPrice").asInt()))
                .toList();
    }

    private void initial(String vendor, String date, Integer price) {
        jdbc.sql("""
                        INSERT INTO part_vendors (part_id, vendor_id, last_in_date, last_unit_price)
                        VALUES (:part, (SELECT id FROM vendors WHERE name = :vendor), :date, CAST(:price AS numeric))""")
                .param("part", partId).param("vendor", vendor).param("date", LocalDate.parse(date))
                .param("price", price).update();
    }

    /** 첫 줄만 시험 부품인 입고 문서를 실제 승인 API로 승인한다. */
    private long approvedIn(String vendor, String docDate, int price) throws Exception {
        long id = register(mechanic, "IN");
        call(post("/api/documents/mine/" + id + "/confirm"), mechanic, Map.of(), 200);
        jdbc.sql("""
                        UPDATE documents SET doc_date = :date, vendor_id = (SELECT id FROM vendors WHERE name = :vendor)
                        WHERE id = :id""")
                .param("date", LocalDate.parse(docDate)).param("vendor", vendor).param("id", id).update();
        jdbc.sql("UPDATE document_items SET not_part = (line_no <> 1) WHERE document_id = :id").param("id", id).update();
        jdbc.sql("""
                        UPDATE document_items SET part_id = :part, mapping_method = 'MANAGER_SELECTED',
                               quantity = 1, unit_price = :price
                        WHERE document_id = :id AND line_no = 1""")
                .param("part", partId).param("price", price).param("id", id).update();
        JsonNode doc = read(admin, "/api/documents/" + id);
        call(post("/api/documents/" + id + "/approve"), admin, Map.of("version", doc.get("version").asLong()), 200);
        return id;
    }
}
