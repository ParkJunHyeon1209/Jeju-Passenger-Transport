package com.jeju.inventory.seed;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.support.ApiTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;

/**
 * 기획자 엑셀 DB v4.3을 옮긴 초기 데이터가 빈 DB에 그대로 들어가는지(2026-12-24).
 * 다른 시험이 부품·별칭을 바꾼 것과 섞이지 않게 DB를 따로 쓴다.
 */
@TestPropertySource(properties = "test.own-database=seed_loader")
class SeedLoaderTest extends ApiTest {

    @Autowired
    private SeedLoader seedLoader;

    @Test
    void 엑셀과_같은_개수가_들어간다() {
        assertThat(count("SELECT COUNT(*) FROM vehicle_types")).isEqualTo(10);
        assertThat(count("SELECT COUNT(*) FROM vehicles")).isEqualTo(90);
        assertThat(count("SELECT COUNT(*) FROM vendors")).isEqualTo(49);
        assertThat(count("SELECT COUNT(*) FROM part_kinds")).isEqualTo(92);
        assertThat(count("SELECT COUNT(*) FROM parts")).isEqualTo(193);
        assertThat(count("SELECT COUNT(*) FROM part_vehicle_types")).isEqualTo(355);
        assertThat(count("SELECT COUNT(*) FROM part_numbers")).isEqualTo(125);
        assertThat(count("SELECT COUNT(*) FROM aliases")).isEqualTo(302);
        assertThat(count("SELECT COUNT(*) FROM part_vendors")).isEqualTo(247);
    }

    @Test
    void 구매_거래처는_이미_쓰던_DB에도_비어_있을_때만_넣는다() {
        jdbc.sql("DELETE FROM part_vendors").update();
        seedLoader.run(null);
        assertThat(count("SELECT COUNT(*) FROM part_vendors")).isEqualTo(247);
        seedLoader.run(null);
        assertThat(count("SELECT COUNT(*) FROM part_vendors")).isEqualTo(247);
        assertThat(count("""
                SELECT COUNT(*) FROM part_vendors pv JOIN parts p ON p.id = pv.part_id JOIN vendors v ON v.id = pv.vendor_id
                WHERE p.code = 'BRK-D2-002' AND v.name = '태우상사' AND pv.last_in_date = '2026-11-24'
                  AND pv.last_unit_price = 105000""")).isEqualTo(1);
        // 시트 단가가 리터당인 요소수는 부품 단위(통)와 달라 단가를 넣지 않는다
        assertThat(count("""
                SELECT COUNT(*) FROM part_vendors pv JOIN parts p ON p.id = pv.part_id
                WHERE p.code = 'EXH-IC-001' AND pv.last_unit_price IS NULL""")).isEqualTo(1);
    }

    @Test
    void 단가가_빈칸인_부품은_0원이_아니라_모름으로_남는다() {
        assertThat(jdbc.sql("SELECT code FROM parts WHERE last_price IS NULL").query(String.class).list())
                .containsExactlyInAnyOrder("OIL-EV-001", "OIL-EV-002", "OIL-IC-002", "OIL-ALL-001", "EXH-IC-001",
                        "BDY-ALL-002");
        assertThat(count("SELECT COUNT(*) FROM parts WHERE last_price = 0")).isZero();
    }

    @Test
    void 재고가_빈칸인_부품은_0으로_들어가고_부족으로_보이지_않는다() throws Exception {
        assertThat(jdbc.sql("SELECT code FROM parts WHERE safety_stock = 0 AND opening_stock = 0")
                .query(String.class).list()).contains("OIL-EV-001", "OIL-EV-002", "BDY-ALL-002");
        for (JsonNode row : read(admin(), "/api/stock")) {
            if (row.get("code").asText().equals("OIL-EV-001")) {
                assertThat(row.get("onHand").decimalValue()).isEqualByComparingTo("0");
                assertThat(row.get("status").asText()).isEqualTo("NORMAL");
                return;
            }
        }
        throw new AssertionError("재고 현황에 OIL-EV-001 없음");
    }

    @Test
    void 엑셀에서_해제된_별칭_4개만_사용하지_않음으로_들어간다() {
        assertThat(jdbc.sql("SELECT alias_text FROM aliases WHERE NOT active").query(String.class).list())
                .containsExactlyInAnyOrder("아이들풀리:에어로시티", "가스켓 DPF", "가스켓 DPF(유니버스)",
                        "가스켓:DPF(유니버스)");
    }

    @Test
    void 냉각수는_부동액으로_바뀌고_예전_이름은_별칭으로_남는다() {
        assertThat(count("""
                SELECT COUNT(*) FROM parts p JOIN part_kinds k ON k.id = p.part_kind_id
                WHERE p.code = 'OIL-ALL-004' AND p.name = '부동액' AND k.name = '부동액' AND p.unit = '드럼'
                  AND p.safety_stock = 3 AND p.opening_stock = 1 AND p.last_price = 663636""")).isEqualTo(1);
        assertThat(count("""
                SELECT COUNT(*) FROM aliases a JOIN part_kinds k ON k.id = a.part_kind_id
                WHERE a.alias_text = '냉각수' AND k.name = '부동액' AND a.active""")).isEqualTo(1);
    }
}
