package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.support.ApiTest;
import java.io.ByteArrayInputStream;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/**
 * 공용소모품 출고(2026-12-21). 회사 대장은 엔진세척제·가스켓 본드·그리스 같은 공용소모품을 차량번호 없이 출고한다
 * (비고 "공용소모품" 66줄). 전에는 공통 부품이어도 차량이 없으면 "차량 미확인"으로 승인이 막혔다.
 * 판독은 시뮬레이션 결과(출고)를 바꿔 실제 판독 → 코드 결정 → 승인 → 결산 흐름 그대로 확인한다.
 */
class CommonConsumableOutTest extends ApiTest {

    /** 차량번호 없이 공통 부품(엔진세척제 BDY-ALL-004, 가스켓 본드 BDY-ALL-005)만 적힌 출고 */
    private static final String CONSUMABLES = "{\"문서종류\":\"정비일지\",\"거래처\":null,\"일자\":null,\"차량번호\":null,"
            + "\"판독상태\":\"성공\",\"품목\":[{\"원문품명\":\"엔진세척제\",\"품번\":null,\"수량\":1,\"단가\":null},"
            + "{\"원문품명\":\"가스켓 본드\",\"품번\":null,\"수량\":1,\"단가\":null}]}";

    /** 차량번호 없이 차량마다 코드가 다른 부품(엔진오일은 동력원별)이 적힌 출고 */
    private static final String VEHICLE_PART = "{\"문서종류\":\"정비일지\",\"거래처\":null,\"일자\":null,\"차량번호\":null,"
            + "\"판독상태\":\"성공\",\"품목\":[{\"원문품명\":\"E/OIL\",\"품번\":null,\"수량\":1,\"단가\":null}]}";

    @AfterEach
    void restoreSimulation() {
        setting(SettingKey.SIMULATION_RESULT_OUT, SettingKey.SIMULATION_RESULT_OUT.defaultValue());
    }

    @Test
    void 차량_없는_공용소모품_출고는_공통_코드로_정해지고_승인된다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerOut(CONSUMABLES);

        JsonNode doc = read(admin, "/api/documents/" + id);
        assertThat(doc.get("vehicle").isNull()).isTrue();
        assertThat(doc.at("/items/0/part/code").asText()).isEqualTo("BDY-ALL-004");
        assertThat(doc.at("/items/1/part/code").asText()).isEqualTo("BDY-ALL-005");
        assertThat(doc.toString()).doesNotContain("VEHICLE_UNKNOWN");
        assertThat(doc.get("canApprove").asBoolean()).isTrue();

        // 홈 화면 "확인이 필요한 문서"에 차량 미확인으로 올라오지 않는다
        assertThat(warningReasons(admin)).doesNotContainKey(id);

        doc = call(post("/api/documents/" + id + "/approve"), admin, Map.of("version", doc.get("version").asLong()), 200);
        assertThat(doc.get("status").asText()).isEqualTo("CONFIRMED");

        // 결산 차량별에서 빠지지 않고 차량 없는 행으로 모인다(화면에는 차량번호 null, 엑셀에는 "(차량 없음)")
        String day = doc.get("docDate").isNull() ? LocalDate.now().toString() : doc.get("docDate").asText();
        JsonNode noVehicle = null;
        for (JsonNode v : read(admin, "/api/report/settlement?from=" + day + "&to=" + day).get("byVehicle")) {
            if (v.get("plateNo").isNull()) {
                noVehicle = v;
            }
        }
        assertThat(noVehicle).isNotNull();
        assertThat(noVehicle.get("vehicleId").isNull()).isTrue();
        assertThat(noVehicle.get("lineCount").asInt()).isGreaterThanOrEqualTo(2);

        byte[] file = download(admin, "/api/report/settlement/excel?from=" + day + "&to=" + day);
        try (Workbook book = WorkbookFactory.create(new ByteArrayInputStream(file))) {
            List<String> plates = new ArrayList<>();
            for (Row row : book.getSheet("차량별")) {
                plates.add(row.getCell(0) == null ? "" : row.getCell(0).toString());
            }
            assertThat(plates).contains("(차량 없음)");
        }
    }

    @Test
    void 차량마다_코드가_다른_부품은_차량이_없으면_지금처럼_차량_미확인으로_막힌다() throws Exception {
        MockHttpSession admin = admin();
        long id = registerOut(VEHICLE_PART);

        JsonNode doc = read(admin, "/api/documents/" + id);
        assertThat(doc.at("/items/0/checks").toString()).contains("VEHICLE_UNKNOWN");
        assertThat(doc.get("canApprove").asBoolean()).isFalse();
        assertThat(warningReasons(admin)).containsEntry(id, "VEHICLE_UNKNOWN");
    }

    /** 정비원이 출고로 올리고 확인까지 해서 관리팀 검토 대기로 보낸다 */
    private long registerOut(String simulated) throws Exception {
        setting(SettingKey.SIMULATION_RESULT_OUT, simulated);
        MockHttpSession mech = mechanic();
        long id = register(mech, "OUT");
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        return id;
    }

    private Map<Long, String> warningReasons(MockHttpSession admin) throws Exception {
        Map<Long, String> reasons = new HashMap<>();
        read(admin, "/api/report/warnings").get("documents")
                .forEach(d -> reasons.put(d.at("/document/id").asLong(), d.get("reason").asText()));
        return reasons;
    }

    private void setting(SettingKey key, String value) {
        jdbc.sql("UPDATE settings SET value = :v WHERE key = :k").param("v", value).param("k", key.key()).update();
    }
}
