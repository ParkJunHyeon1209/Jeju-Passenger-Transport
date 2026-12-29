package com.jeju.inventory.master;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.common.TableFiles;
import com.jeju.inventory.support.ApiTest;
import java.io.ByteArrayInputStream;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/** 기준 정보 고치기(A-13), CSV(A-16), 기존 기록 정리(A-09), 결산·재고 엑셀(A-11), 대시보드(A-10). */
class MasterAndFileTest extends ApiTest {

    // ───────────── 기준 정보 ─────────────

    @Test
    void 부품군은_이름과_영문_세_글자를_함께_등록하고_둘_다_겹칠_수_없다() throws Exception {
        MockHttpSession admin = admin();
        assertThat(call(get("/api/master/part-groups"), admin, null, 200)).hasSize(11);
        // 지금 부품종류와 표준코드는 모두 처음 값 11개 안에서 이어진다
        assertThat(count("SELECT COUNT(*) FROM parts p JOIN part_kinds k ON k.id = p.part_kind_id"
                + " LEFT JOIN part_groups g ON g.name = k.part_group AND g.code = LEFT(p.code, 3) WHERE g.id IS NULL")).isZero();

        for (Map<String, String> missing : List.of(Map.of("name", "유리"), Map.of("code", "GLS"),
                Map.of("name", " ", "code", "GLS"))) {
            assertThat(call(post("/api/master/part-groups"), admin, missing, 400).get("code").asText())
                    .isEqualTo("GROUP_REQUIRED");
        }
        for (String code : List.of("gls", "GL", "GLSS", "G1S")) {
            assertThat(call(post("/api/master/part-groups"), admin, Map.of("name", "유리", "code", code), 400)
                    .get("code").asText()).as(code).isEqualTo("INVALID_GROUP_CODE");
        }
        assertThat(call(post("/api/master/part-groups"), admin, Map.of("name", "유리", "code", "BRK"), 409)
                .get("code").asText()).isEqualTo("GROUP_EXISTS");
        assertThat(call(post("/api/master/part-groups"), admin, Map.of("name", "브레 이크", "code", "GLS"), 409)
                .get("code").asText()).isEqualTo("GROUP_EXISTS");
        assertThat(call(post("/api/master/part-kinds"), admin, Map.of("name", "앞유리", "partGroup", "유리"), 400)
                .get("code").asText()).isEqualTo("GROUP_NOT_FOUND");

        JsonNode group = call(post("/api/master/part-groups"), admin, Map.of("name", "유리", "code", "GLS"), 200);
        assertThat(group.get("code").asText()).isEqualTo("GLS");
        call(post("/api/master/part-kinds"), admin, Map.of("name", "앞유리", "partGroup", "유리"), 200);
        assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE target_type = 'PART_GROUP' AND user_id IS NOT NULL")).isEqualTo(1);
        jdbc.sql("DELETE FROM part_kinds WHERE name = '앞유리'").update(); // 초기 데이터 개수 시험과 섞이지 않게
        jdbc.sql("DELETE FROM part_groups WHERE code = 'GLS'").update();
    }

    @Test
    void 차종_부품종류_줄임말_거래처_이름_품번을_고치면_이력이_남는다() throws Exception {
        MockHttpSession admin = admin();
        JsonNode type = call(post("/api/master/vehicle-types"), admin, Map.of("code", "E9", "name", "시험 차종",
                "powertrain", "ELECTRIC"), 200);
        type = call(put("/api/master/vehicle-types/" + type.get("id").asLong()), admin,
                Map.of("name", "시험 차종 2", "maker", "현대"), 200);
        assertThat(type.get("name").asText()).isEqualTo("시험 차종 2");
        call(put("/api/master/vehicle-types/" + type.get("id").asLong() + "/active"), admin,
                Map.of("active", false), 200);

        JsonNode kind = call(post("/api/master/part-kinds"), admin, Map.of("name", "시험 부품", "partGroup", "차체·기타"), 200);
        assertThat(call(post("/api/master/part-kinds"), admin, Map.of("name", "시험 부품", "partGroup", "차체·기타"), 409)
                .get("code").asText()).isEqualTo("KIND_EXISTS");
        call(put("/api/master/part-kinds/" + kind.get("id").asLong()), admin,
                Map.of("name", "시험 부품 2", "partGroup", "차체·기타"), 200);

        JsonNode synonym = call(post("/api/master/synonyms"), admin, Map.of("fromText", "테스트말", "toText", "시험말"), 200);
        call(delete("/api/master/synonyms/" + synonym.get("id").asLong()), admin, Map.of(), 200);
        // 바꿀 말을 비우면 지우는 규칙(L/R). 줄임말은 여전히 있어야 한다
        JsonNode remove = call(post("/api/master/synonyms"), admin, Map.of("fromText", "좌우표기", "toText", ""), 200);
        call(delete("/api/master/synonyms/" + remove.get("id").asLong()), admin, Map.of(), 200);
        assertThat(call(post("/api/master/synonyms"), admin, Map.of("fromText", " ", "toText", "시험말"), 400)
                .get("code").asText()).isEqualTo("SYNONYM_REQUIRED");

        JsonNode vendor = call(post("/api/master/vendors"), admin, Map.of("name", "옛이름상사"), 200);
        vendor = call(put("/api/master/vendors/" + vendor.get("id").asLong()), admin, Map.of("name", "새이름상사"), 200);
        assertThat(vendor.at("/aliases/0/alias").asText()).isEqualTo("옛이름상사"); // 옛 이름이 찍힌 서류도 계속 찾는다

        long part = jdbc.sql("SELECT id FROM parts WHERE code = 'BRK-E1-001'").query(Long.class).single();
        JsonNode number = call(post("/api/master/part-numbers"), admin, Map.of("partId", part, "partNo", "TEST-77"), 200);
        assertThat(call(post("/api/master/part-numbers"), admin, Map.of("partId", part, "partNo", "test-77"), 409)
                .get("code").asText()).isEqualTo("PART_NO_EXISTS"); // 대소문자만 다른 것도 같은 품번
        call(delete("/api/master/part-numbers/" + number.get("id").asLong()), admin, Map.of(), 200);

        for (String expected : List.of(
                "target_type = 'VEHICLE_TYPE' AND field = 'name' AND after_value = '시험 차종 2'",
                "target_type = 'PART_KIND' AND field = 'name' AND before_value = '시험 부품'",
                "target_type = 'SYNONYM' AND field = 'synonym' AND before_value = '테스트말 → 시험말'",
                "target_type = 'VENDOR' AND field = 'name' AND before_value = '옛이름상사' AND after_value = '새이름상사'",
                "target_type = 'PART' AND field = 'partNo' AND before_value = 'TEST-77'")) {
            assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE user_id IS NOT NULL AND " + expected))
                    .as(expected).isEqualTo(1);
        }
        jdbc.sql("DELETE FROM part_kinds WHERE name = '시험 부품 2'").update(); // 초기 데이터 개수 시험과 섞이지 않게
    }

    @Test
    void 품번을_고치면_저장되고_이력이_남는다() throws Exception {
        MockHttpSession admin = admin();
        long part = jdbc.sql("SELECT id FROM parts WHERE code = 'BRK-E1-001'").query(Long.class).single();
        long other = jdbc.sql("SELECT id FROM parts WHERE id <> :id ORDER BY id LIMIT 1").param("id", part)
                .query(Long.class).single();
        long vendor = jdbc.sql("SELECT id FROM vendors ORDER BY id LIMIT 1").query(Long.class).single();
        long id = call(post("/api/master/part-numbers"), admin, Map.of("partId", part, "partNo", "EDIT-1"), 200)
                .get("id").asLong();
        long taken = call(post("/api/master/part-numbers"), admin, Map.of("partId", other, "partNo", "EDIT-2"), 200)
                .get("id").asLong();
        String url = "/api/master/part-numbers/" + id;
        String logs = "SELECT COUNT(*) FROM audit_logs WHERE target_type = 'PART' AND field = 'partNo'"
                + " AND user_id IS NOT NULL AND target_id = ";

        // 다른 줄이 쓰는 품번·빈 품번은 거절하고, 그대로 저장하면 이력이 늘지 않는다
        assertThat(call(put(url), admin, Map.of("partId", part, "partNo", "edit-2"), 409).get("code").asText())
                .isEqualTo("PART_NO_EXISTS");
        assertThat(call(put(url), admin, Map.of("partId", part, "partNo", " "), 400).get("code").asText())
                .isEqualTo("PART_NO_REQUIRED");
        long before = count(logs + part);
        call(put(url), admin, Map.of("partId", part, "partNo", "EDIT-1"), 200);
        assertThat(count(logs + part)).isEqualTo(before);

        // 품번·거래처만 바꾸면 한 줄로 남는다
        JsonNode changed = call(put(url), admin, Map.of("partId", part, "partNo", " EDIT-3 ", "vendorId", vendor), 200);
        assertThat(changed.get("partNo").asText()).isEqualTo("EDIT-3");
        assertThat(changed.get("vendorId").asLong()).isEqualTo(vendor);
        assertThat(count(logs + part + " AND before_value = 'EDIT-1' AND after_value LIKE 'EDIT-3 (%'")).isEqualTo(1);

        // 부품을 바꾸면 옛 부품과 새 부품에 각각 남는다
        changed = call(put(url), admin, Map.of("partId", other, "partNo", "EDIT-3"), 200);
        assertThat(changed.get("partId").asLong()).isEqualTo(other);
        assertThat(count(logs + part + " AND before_value LIKE 'EDIT-3 (%' AND after_value IS NULL")).isEqualTo(1);
        assertThat(count(logs + other + " AND before_value IS NULL AND after_value = 'EDIT-3'")).isEqualTo(1);

        call(delete(url), admin, Map.of(), 200); // 초기 데이터 개수 시험과 섞이지 않게
        call(delete("/api/master/part-numbers/" + taken), admin, Map.of(), 200);
        call(put(url), admin, Map.of("partId", part, "partNo", "EDIT-1"), 404);
    }

    /** 화면에서만 막던 값(기능 시험 문제-4). 연식 1800, 안전재고 -5가 그대로 저장됐다 */
    @Test
    void 범위를_벗어난_연식과_안전재고는_서버도_저장하지_않는다() throws Exception {
        MockHttpSession admin = admin();
        long type = jdbc.sql("SELECT id FROM vehicle_types WHERE code = 'E1'").query(Long.class).single();
        int next = LocalDate.now(clock).getYear() + 1;
        for (int year : List.of(1800, 1989, next + 1)) {
            assertThat(call(post("/api/master/vehicles"), admin,
                    Map.of("plateNo", "77아0011", "vehicleTypeId", type, "modelYear", year), 400).get("message").asText())
                    .isEqualTo("연식은 1990~" + next + " 사이로 적어 주세요.");
        }
        assertThat(count("SELECT COUNT(*) FROM vehicles WHERE plate_no = '77아0011'")).isZero();
        long id = call(post("/api/master/vehicles"), admin,
                Map.of("plateNo", "77아0011", "vehicleTypeId", type, "modelYear", 1990), 200).get("id").asLong();
        String url = "/api/master/vehicles/" + id;
        call(put(url), admin, Map.of("modelYear", next), 200);
        call(put(url), admin, Map.of("modelYear", 1800), 400);
        assertThat(count("SELECT model_year FROM vehicles WHERE id = " + id)).isEqualTo(next);
        // 예전에 범위 밖으로 들어간 차도 차량번호는 고칠 수 있다
        jdbc.sql("UPDATE vehicles SET model_year = 1800 WHERE id = :id").param("id", id).update();
        call(put(url), admin, Map.of("plateNo", "77아0012", "modelYear", 1800), 200);
        jdbc.sql("DELETE FROM vehicles WHERE id = :id").param("id", id).update();

        long part = jdbc.sql("SELECT id FROM parts WHERE code = 'BRK-D2-002'").query(Long.class).single();
        String stock = "SELECT safety_stock::text FROM parts WHERE id = " + part;
        String before = jdbc.sql(stock).query(String.class).single();
        assertThat(call(put("/api/master/parts/" + part), admin, Map.of("safetyStock", -5), 400).get("message").asText())
                .isEqualTo("안전재고는 0 이상으로 적어 주세요.");
        assertThat(jdbc.sql(stock).query(String.class).single()).isEqualTo(before);
        call(put("/api/master/parts/" + part), admin, Map.of("safetyStock", 0), 200);
        jdbc.sql("UPDATE parts SET safety_stock = CAST(:v AS numeric) WHERE id = :id").param("v", before)
                .param("id", part).update();
    }

    @Test
    void 차량번호를_고치면_저장되고_이력이_남는다() throws Exception {
        MockHttpSession admin = admin();
        long type = jdbc.sql("SELECT id FROM vehicle_types WHERE code = 'E1'").query(Long.class).single();
        long id = call(post("/api/master/vehicles"), admin,
                Map.of("plateNo", "77아0001", "vehicleTypeId", type, "modelYear", 2020), 200).get("id").asLong();
        call(post("/api/master/vehicles"), admin,
                Map.of("plateNo", "77아0002", "vehicleTypeId", type, "modelYear", 2020), 200);
        String url = "/api/master/vehicles/" + id;

        // 공백은 지우고 저장한다. 번호만 바꿨으니 이력도 번호 한 줄뿐이다
        JsonNode changed = call(put(url), admin,
                Map.of("plateNo", " 77아 0003 ", "vehicleTypeId", type, "modelYear", 2020), 200);
        assertThat(changed.get("plateNo").asText()).isEqualTo("77아0003");
        assertThat(count("SELECT COUNT(*) FROM vehicles WHERE plate_no = '77아0003' AND id = " + id)).isEqualTo(1);
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE target_type = 'VEHICLE' AND field = 'plateNo'
                  AND before_value = '77아0001' AND after_value = '77아0003' AND user_id IS NOT NULL
                  AND target_id = """ + " " + id)).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE target_type = 'VEHICLE' AND field = 'vehicle'"
                + " AND target_id = " + id)).isZero();

        // 다른 차량이 쓰는 번호·너무 긴 번호는 거절하고, 그대로 저장하거나 번호를 안 보내면 번호는 그대로다
        assertThat(call(put(url), admin, Map.of("plateNo", "77아 0002"), 409).get("code").asText())
                .isEqualTo("PLATE_EXISTS");
        assertThat(call(put(url), admin, Map.of("plateNo", "7".repeat(21)), 400).get("code").asText())
                .isEqualTo("PLATE_TOO_LONG");
        call(put(url), admin, Map.of("plateNo", "77아0003", "modelYear", 2021), 200);
        JsonNode kept = call(put(url), admin, Map.of("modelYear", 2022), 200);
        assertThat(kept.get("plateNo").asText()).isEqualTo("77아0003");
        assertThat(kept.get("modelYear").asInt()).isEqualTo(2022);
        jdbc.sql("DELETE FROM vehicles WHERE plate_no LIKE '77아000%'").update(); // 초기 데이터 개수 시험과 섞이지 않게
    }

    // ───────────── CSV ─────────────

    @Test
    void 내보낸_CSV를_그대로_다시_넣으면_바뀌는_것이_없다() throws Exception {
        MockHttpSession admin = serverAdmin();
        for (String type : List.of("vehicles", "vendors", "parts", "aliases")) {
            byte[] file = download(admin, "/api/master/csv/" + type);
            JsonNode result = upload(admin, "/api/master/csv/" + type + "/preview", type + ".csv", file, Map.of(), 200);
            assertThat(result.get("errors").asInt()).as(type + " " + errors(result)).isZero();
            assertThat(result.get("created").asInt()).as(type).isZero();
            assertThat(result.get("updated").asInt()).as(type).isZero();
            assertThat(result.get("same").asInt()).as(type).isGreaterThan(20);
        }
    }

    @Test
    void CSV는_미리보기로는_바뀌지_않고_반영하면_이력이_한_줄_남는다() throws Exception {
        MockHttpSession admin = serverAdmin();
        String text = "차량번호,차종코드,연식,사용\r\n79아3100,E1,2022,사용\r\n88아0001,D1,2020,사용\r\n";
        byte[] file = text.getBytes(Charset.forName("MS949")); // 한국어 엑셀이 저장한 형식
        JsonNode preview = upload(admin, "/api/master/csv/vehicles/preview", "차량.csv", file, Map.of(), 200);
        assertThat(preview.get("applied").asBoolean()).isFalse();
        assertThat(preview.get("created").asInt()).isEqualTo(1);
        assertThat(preview.get("updated").asInt()).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM vehicles WHERE plate_no = '88아0001'")).isZero();

        JsonNode applied = upload(admin, "/api/master/csv/vehicles", "차량.csv", file, Map.of(), 200);
        assertThat(applied.get("applied").asBoolean()).isTrue();
        assertThat(count("SELECT COUNT(*) FROM vehicles WHERE plate_no = '88아0001'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM vehicles WHERE plate_no = '79아3100' AND model_year = 2022")).isEqualTo(1);
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE action = 'IMPORT' AND target_label = '차량.csv'
                  AND detail->>'추가' = '1' AND detail->>'변경' = '1'
                  AND detail->>'바뀐_내용' LIKE '%79아3100 연식: 2024 → 2022%'""")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE target_type = 'VEHICLE' AND target_label = '88아0001'"))
                .isZero(); // 실행 1회는 한 줄로만
        jdbc.sql("UPDATE vehicles SET model_year = 2024 WHERE plate_no = '79아3100'").update();
    }

    @Test
    void 오류_줄이_하나라도_있으면_아무것도_반영하지_않는다() throws Exception {
        MockHttpSession admin = serverAdmin();
        byte[] file = "차량번호,차종코드,연식,사용\n88아0002,D1,2020,사용\n88아0003,ZZ,2020,사용\n88아0004,D1,모름,사용\n88아0002,D1,2020,사용\n"
                .getBytes(StandardCharsets.UTF_8);
        JsonNode result = upload(admin, "/api/master/csv/vehicles", "차량.csv", file, Map.of(), 200);
        assertThat(result.get("applied").asBoolean()).isFalse();
        assertThat(result.get("errors").asInt()).isEqualTo(3);
        assertThat(errors(result)).containsExactly("3번 줄 등록되지 않은 차종코드 \"ZZ\"입니다. 이름을 확인하고, 새 차종이면 차종을 먼저 추가해 주세요.",
                "4번 줄 연식은 숫자 네 자리로 적어 주세요(예: 1990).", "5번 줄 2번 줄과 같은 차량번호입니다. 한 줄만 남겨 주세요.");
        assertThat(count("SELECT COUNT(*) FROM vehicles WHERE plate_no LIKE '88아000%' AND plate_no <> '88아0001'"))
                .isZero();
        assertThat(upload(admin, "/api/master/csv/vehicles", "차량.csv", "차량번호,연식\n88아0009,2020\n"
                .getBytes(StandardCharsets.UTF_8), Map.of(), 400).get("code").asText()).isEqualTo("COLUMNS_MISSING");
    }

    /** 관리자가 반영하기 전에 읽고 판단하는 글이다. "active true → false" 같은 코드 안의 말이 보이면 안 된다 */
    @Test
    void 미리보기는_바뀐_것만_화면의_말로_보여_준다() throws Exception {
        MockHttpSession admin = serverAdmin();
        byte[] vehicles = ("차량번호,차종코드,차종,연식,사용\n79아3101,E1,,2020,사용\n79아3100,E5,,2025,중지\n"
                + "88아0061,,일렉시티Ⅱ EV,2024,사용\n79아3102,E1,,2026,사용\n").getBytes(StandardCharsets.UTF_8);
        JsonNode preview = upload(admin, "/api/master/csv/vehicles/preview", "차량.csv", vehicles, Map.of(), 200);
        assertThat(changes(preview, 0)).containsExactly("연식: 2023 → 2020");
        assertThat(changes(preview, 1)).containsExactly("차종: 일렉시티Ⅱ EV → 아폴로 1100 V2 EV", "연식: 2024 → 2025",
                "상태: 사용 → 중지");
        assertThat(changes(preview, 2)).containsExactly("차종: 일렉시티Ⅱ EV · 연식: 2024");
        assertThat(changes(preview, 3)).isEmpty();

        // 부품·거래처·별칭도 같은 말로 나온다. 내보낸 파일에서 값 하나씩만 바꿔 본다
        String parts = new String(download(admin, "/api/master/csv/parts"), StandardCharsets.UTF_8);
        String[] head = parts.lines().findFirst().orElseThrow().replace("\uFEFF", "").split(",");
        String[] cells = parts.lines().filter(l -> l.startsWith("BRK-E1-001,")).findFirst().orElseThrow().split(",", -1);
        cells[List.of(head).indexOf("안전재고")] = "77";
        cells[List.of(head).indexOf("적용범위")] = "공통";
        for (String column : List.of("동력원", "적용차종", "연식시작", "연식끝")) {
            cells[List.of(head).indexOf(column)] = "";
        }
        JsonNode part = upload(admin, "/api/master/csv/parts/preview", "부품.csv",
                (String.join(",", head) + "\n" + String.join(",", cells) + "\n").getBytes(StandardCharsets.UTF_8),
                Map.of(), 200);
        assertThat(errors(part)).isEmpty();
        assertThat(changes(part, 0)).hasSize(2);
        assertThat(changes(part, 0).get(0)).startsWith("안전재고: ").endsWith(" → 77");
        assertThat(changes(part, 0).get(1)).startsWith("적용 조건: 차종").contains("E1").endsWith(" → 공통");

        JsonNode vendor = upload(admin, "/api/master/csv/vendors/preview", "거래처.csv",
                "거래처명,표기,사용\n새한상사,제주새한상사;제주 새한상사;새한;새한테스트,중지\n".getBytes(StandardCharsets.UTF_8), Map.of(), 200);
        assertThat(errors(vendor)).isEmpty();
        assertThat(changes(vendor, 0)).containsExactly("다른 표기: 없음 → 새한테스트", "상태: 사용 → 중지");
        assertThat(count("SELECT COUNT(*) FROM vehicles WHERE plate_no = '88아0061'")).isZero();
    }

    /** 엑셀에서 번호를 고치면 새 차가 생기고 예전 번호도 남는다. 막지는 않고, 등록된 차가 파일에 없다고 알린다 */
    @Test
    void 엑셀에서_차량번호를_고치면_등록된_차가_파일에_없다고_알린다() throws Exception {
        MockHttpSession admin = serverAdmin();
        String exported = new String(download(admin, "/api/master/csv/vehicles"), StandardCharsets.UTF_8);
        String notice = "등록된 79아3101 차량이 파일에 없습니다. 번호를 바꾼 것이라면 이 줄을 빼고, "
                + "차량 관리에서 79아3101의 수정을 눌러 바꿔 주세요.";

        JsonNode renamed = previewVehicles(admin, exported.replace("79아3101,", "79아9101,"));
        assertThat(errors(renamed)).isEmpty();
        assertThat(renamed.get("created").asInt()).isEqualTo(1);
        assertThat(changesOf(renamed, "79아9101")).containsExactly("차종: 일렉시티Ⅱ EV · 연식: 2023", notice);

        // 새로 산 차를 더하기만 한 파일, 새 차만 적은 파일에는 나오지 않는다
        String added = "79아9101,E1,,2023,사용\n";
        assertThat(changesOf(previewVehicles(admin, exported.stripTrailing() + "\n" + added), "79아9101"))
                .containsExactly("차종: 일렉시티Ⅱ EV · 연식: 2023");
        assertThat(changesOf(previewVehicles(admin, "차량번호,차종코드,차종,연식,사용\n" + added), "79아9101"))
                .containsExactly("차종: 일렉시티Ⅱ EV · 연식: 2023");
        // 연식이 다르면 번호를 고친 차로 보지 않는다
        assertThat(changesOf(previewVehicles(admin, exported.replace("79아3101,E1,일렉시티Ⅱ EV,2023",
                "79아9101,E1,일렉시티Ⅱ EV,2026")), "79아9101")).containsExactly("차종: 일렉시티Ⅱ EV · 연식: 2026");
    }

    /** 화면에서는 중지한 차종을 고를 수 없으므로 파일로도 새로 붙일 수 없다. 이미 그 차종인 차량은 전처럼 고칠 수 있다 */
    @Test
    void 중지한_차종은_파일로도_차량에_새로_붙일_수_없다() throws Exception {
        MockHttpSession admin = serverAdmin();
        String plate = jdbc.sql("""
                SELECT MIN(v.plate_no) FROM vehicles v JOIN vehicle_types t ON t.id = v.vehicle_type_id
                WHERE t.code = 'D5'""").query(String.class).single();
        jdbc.sql("UPDATE vehicle_types SET active = FALSE WHERE code = 'D5'").update();
        try {
            JsonNode result = previewVehicles(admin, "차량번호,차종코드,차종,연식,사용\n"
                    + "88아0031,,FX116 하모니,2024,사용\n79아3100,D5,,2024,사용\n" + plate + ",D5,,2025,사용\n");
            String message = "중지한 차종 \"FX116 하모니\"입니다. 다시 쓰려면 차종을 먼저 복구해 주세요.";
            assertThat(errors(result)).containsExactly("2번 줄 " + message, "3번 줄 " + message);
            assertThat(changesOf(result, plate)).singleElement().asString().startsWith("연식: ").endsWith("→ 2025");

            // 파일이 아니라 화면이 부르는 주소로 와도 같다
            long typeId = jdbc.sql("SELECT id FROM vehicle_types WHERE code = 'D5'").query(Long.class).single();
            assertThat(call(post("/api/master/vehicles"), admin,
                    Map.of("plateNo", "88아0031", "vehicleTypeId", typeId, "modelYear", 2024), 400)
                    .get("code").asText()).isEqualTo("TYPE_INACTIVE");
        } finally {
            jdbc.sql("UPDATE vehicle_types SET active = TRUE WHERE code = 'D5'").update();
        }
    }

    /** 부품·별칭·거래처도 차량처럼, 엑셀에서 첫 열을 고치면 하나 더 생긴다고 알린다 */
    @Test
    void 엑셀에서_표준코드_별칭_거래처명을_고치면_예전_것이_파일에_없다고_알린다() throws Exception {
        MockHttpSession admin = serverAdmin();
        String parts = export(admin, "parts");
        JsonNode part = preview(admin, "parts", parts.replace("AIR-D2-002,", "AIR-D2-099,"));
        assertThat(errors(part)).isEmpty();
        assertThat(changesOf(part, "AIR-D2-099")).contains(
                "등록된 AIR-D2-002 부품이 파일에 없습니다. 표준코드는 바꿀 수 없으니, 코드를 바꾼 것이라면 원래 코드로 되돌려 주세요.");

        String vendors = export(admin, "vendors");
        JsonNode vendor = preview(admin, "vendors", vendors.replace("\n대산오토,", "\n대산모터스,"));
        assertThat(errors(vendor)).isEmpty();
        assertThat(changesOf(vendor, "대산모터스")).contains("등록된 대산오토 거래처가 파일에 없습니다. "
                + "이름을 바꾼 것이라면 이 줄을 빼고, 거래처 관리에서 대산오토의 수정을 눌러 바꿔 주세요.");
        // 표기가 있는 거래처는 표기가 두 거래처에 들어가게 되므로 막는다
        assertThat(errors(preview(admin, "vendors", vendors.replace("\n조양상사,", "\n조양상회,"))))
                .singleElement().asString().endsWith("\"조양\" 표기는 이미 조양상사에 있습니다. 한 거래처에만 적어 주세요. "
                        + "거래처명을 바꾼 것이라면 이 줄을 빼고, 거래처 관리에서 조양상사의 수정을 눌러 바꿔 주세요.");

        String aliases = export(admin, "aliases");
        assertThat(aliases).contains("\n셀쿨러,셉쿨러,");
        String notice = "등록된 \"셀쿨러\" 별칭이 파일에 없습니다. 지워지지 않고 남으니, "
                + "더는 쓰지 않으면 별칭 관리에서 \"셀쿨러\"의 삭제를 눌러 주세요.";
        JsonNode alias = preview(admin, "aliases", aliases.replace("\n셀쿨러,셉쿨러,", "\n쎌쿨러,셉쿨러,"));
        assertThat(errors(alias)).isEmpty();
        assertThat(changesOf(alias, "쎌쿨러")).contains(notice);
        // 고정거래처만 고쳐도 별칭이 하나 더 생긴다
        assertThat(changesOf(preview(admin, "aliases", aliases.replace("\n셀쿨러,셉쿨러,,,", "\n셀쿨러,셉쿨러,,새한상사,")),
                "셀쿨러")).contains(notice);

        // 새 항목을 더하기만 한 파일, 새 항목만 적은 파일에는 나오지 않는다
        String added = "시험거래처,,사용\n";
        assertThat(changesOf(preview(admin, "vendors", vendors.stripTrailing() + "\n" + added), "시험거래처")).isEmpty();
        assertThat(changesOf(preview(admin, "vendors", "거래처명,표기,사용\n" + added), "시험거래처")).isEmpty();
    }

    /** 띄어쓰기만 다른 거래처가 둘이 되거나, 지운 표기가 남았는데 "그대로"로 보이면 안 된다 */
    @Test
    void 거래처_파일은_띄어쓰기가_달라도_같은_거래처로_보고_표기를_지우면_알린다() throws Exception {
        MockHttpSession admin = serverAdmin();
        JsonNode same = preview(admin, "vendors", "거래처명,표기,사용\n조양 상사,조양,사용\n");
        assertThat(errors(same)).isEmpty();
        assertThat(same.get("same").asInt()).isEqualTo(1);
        JsonNode alias = preview(admin, "aliases", "별칭,부품종류,고정코드,고정거래처,사용\n시험쿨러,셉쿨러,,조양 상사,사용\n");
        assertThat(errors(alias)).isEmpty();
        assertThat(changes(alias, 0).get(0)).contains("고정거래처: 조양상사");

        assertThat(errors(preview(admin, "vendors", "거래처명,표기,사용\n조양상사,,사용\n새한상사,새한,사용\n")))
                .containsExactly("2번 줄 엑셀에서는 표기를 지울 수 없습니다. 빠진 표기(\"조양\")를 다시 적어 주세요. "
                                + "정말 지우려면 거래처 관리에서 이 거래처의 수정을 눌러 지워 주세요.",
                        "3번 줄 엑셀에서는 표기를 지울 수 없습니다. 빠진 표기(\"제주새한상사\", \"제주 새한상사\")를 다시 적어 주세요. "
                                + "정말 지우려면 거래처 관리에서 이 거래처의 수정을 눌러 지워 주세요.");
    }

    /** 같은 표기가 두 거래처에 있으면 서류가 어느 쪽으로 연결될지 알 수 없다. 화면과 파일에서 모두 막는다 */
    @Test
    void 다른_거래처에_있는_표기는_넣을_수_없다() throws Exception {
        MockHttpSession admin = serverAdmin();
        long taewoo = jdbc.sql("SELECT id FROM vendors WHERE name = '태우상사'").query(Long.class).single();
        for (String taken : List.of("조양", "조 양", "조양상사")) { // 띄어 쓴 표기와 거래처명도 서류에서는 조양상사로 찾는다
            assertThat(call(post("/api/master/vendors/" + taewoo + "/aliases"), admin, Map.of("alias", taken), 409)
                    .get("message").asText()).contains("이미 조양상사에 있습니다");
        }
        assertThat(errors(preview(admin, "vendors", "거래처명,표기,사용\n태우상사,태우;조양,사용\n")))
                .containsExactly("2번 줄 \"조양\" 표기는 이미 조양상사에 있습니다. 한 거래처에만 적어 주세요.");

        // 중지한 거래처는 서류에 연결되지 않으므로 그 표기는 다른 거래처에 넣을 수 있다
        jdbc.sql("UPDATE vendors SET active = FALSE WHERE name = '조양상사'").update();
        try {
            assertThat(errors(preview(admin, "vendors", "거래처명,표기,사용\n태우상사,태우;조양,사용\n"))).isEmpty();
        } finally {
            jdbc.sql("UPDATE vendors SET active = TRUE WHERE name = '조양상사'").update();
        }
    }

    @Test
    void 부품_파일의_적용차종은_이름도_받고_잘못_적은_칸은_고칠_방법을_알린다() throws Exception {
        MockHttpSession admin = serverAdmin();
        String head = "표준코드,품명,부품종류,적용범위,동력원,적용차종,연식시작,연식끝,단위,안전재고,기초재고,초기단가,사용\n";
        jdbc.sql("UPDATE vehicle_types SET active = FALSE WHERE code = 'D5'").update();
        try { // 중지한 차종도 이미 있는 버스가 다니므로 그 부품은 등록할 수 있어야 한다
            JsonNode ok = preview(admin, "parts", head
                    + "AIR-E1-091,시험 1,셉쿨러,차종,,일렉시티Ⅱ EV;e2,,,EA,1,,,\n"
                    + "AIR-E1-092,시험 2,셉쿨러,차종+연식,,E1;일렉시티Ⅱ EV,2024년,,EA,1,,,\n"
                    + "AIR-D5-091,시험 3,셉쿨러,차종,,FX116 하모니,,,EA,1,,,\n");
            assertThat(errors(ok)).isEmpty();
            assertThat(changes(ok, 0).get(0)).contains("적용차종: E1, E2");
            assertThat(changes(ok, 1).get(0)).contains("적용차종: E1 ");
        } finally {
            jdbc.sql("UPDATE vehicle_types SET active = TRUE WHERE code = 'D5'").update();
        }

        JsonNode wrong = preview(admin, "parts", head
                + "AIR-E1-091,시험,브레이크 호스,공통,,,,,EA,1,,,\n"
                + "AIR-E1-092,시험,셉쿨러,,,,,,EA,1,,,\n"
                + "AIR-E1-093,시험,셉쿨러,전체,,,,,EA,1,,,\n"
                + "AIR-E1-094,시험,셉쿨러,동력원,,,,,EA,1,,,\n"
                + "AIR-E1-095,시험,셉쿨러,동력원,가스,,,,EA,1,,,\n"
                + "AIR-E1-096,시험,셉쿨러,차종,,,,,EA,1,,,\n"
                + "AIR-E1-097,시험,셉쿨러,차종,,E1;없는 차종,,,EA,1,,,\n"
                + "AIR-E1-098,시험,셉쿨러,차종+연식,,E1,,,EA,1,,,\n"
                + "AIR-E1-099,시험,셉쿨러,차종+연식,,E1,24,,EA,1,,,\n"
                + "AIR-E1-100,시험,셉쿨러,공통,,,,,EA,한개,,,\n");
        assertThat(errors(wrong)).containsExactly(
                "2번 줄 등록되지 않은 부품종류 \"브레이크 호스\"입니다. 이름을 확인해 주세요.",
                "3번 줄 적용범위 칸이 비어 있습니다.",
                "4번 줄 적용범위는 네 가지 중 하나로 적어 주세요: 공통, 동력원, 차종, 차종+연식",
                "5번 줄 동력원 칸이 비어 있습니다. 디젤 또는 전기로 적어 주세요.",
                "6번 줄 동력원은 디젤 또는 전기로 적어 주세요.",
                "7번 줄 적용차종 칸이 비어 있습니다. 어느 차종에 쓰는지 적어 주세요.",
                "8번 줄 등록되지 않은 적용차종 \"없는 차종\"입니다. 이름을 확인하고, 새 차종이면 차종을 먼저 추가해 주세요.",
                "9번 줄 연식시작과 연식끝 칸이 모두 비어 있습니다. 둘 중 하나는 적어 주세요.",
                "10번 줄 연식시작은 숫자 네 자리로 적어 주세요(예: 2024).",
                "11번 줄 안전재고는 숫자로만 적어 주세요(예: 3).");

        // 표준코드는 만든 뒤 바꿀 수 없으므로 부품종류·적용범위와 어긋난 새 코드는 막는다
        assertThat(errors(preview(admin, "parts", head
                + "BRK-E1-091,시험,셉쿨러,차종,,E1,,,EA,1,,,\n"
                + "AIR-ALL-091,시험,셉쿨러,차종,,E1;E2,,,EA,1,,,\n"
                + "AIR-E1-091,시험,셉쿨러,공통,,,,,EA,1,,,\n"
                + "AIR-EV-091,시험,셉쿨러,동력원,디젤,,,,EA,1,,,\n"
                + "AIR-E2-091,시험,셉쿨러,차종,,E1;E2,,,EA,1,,,\n"))).containsExactly(
                "2번 줄 표준코드의 앞 세 글자가 부품종류와 맞지 않습니다: '셉쿨러'은(는) AIR(으)로 시작해야 합니다.",
                "3번 줄 표준코드의 가운데 칸이 적용범위와 맞지 않습니다: E1, E2 중 하나여야 합니다.",
                "4번 줄 표준코드의 가운데 칸이 적용범위와 맞지 않습니다: ALL이어야 합니다.",
                "5번 줄 표준코드의 가운데 칸이 적용범위와 맞지 않습니다: IC이어야 합니다.");

        // 오일류는 재고를 L로 센다. 내보낸 줄에서 단위만 통으로 바꿔 본다
        String oil = export(admin, "parts").lines().filter(l -> l.startsWith("OIL-ALL-004,")).findFirst().orElseThrow();
        assertThat(errors(preview(admin, "parts", head + oil.replace(",L,", ",통,") + "\n")))
                .containsExactly("2번 줄 재고를 L로 세는 부품이라 단위를 바꿀 수 없습니다. L로 적어 주세요.");

        assertThat(errors(preview(admin, "aliases", "별칭,부품종류,고정코드,고정거래처,사용\n시험1,셉쿨러,ZZ-1,,사용\n"
                + "시험2,셉쿨러,,없는 상사,사용\n시험3,셉쿨러,BRK-E1-001,,사용\n"))).containsExactly(
                "2번 줄 등록되지 않은 고정코드 \"ZZ-1\"입니다. 부품목록에 있는 표준코드로 적어 주세요.",
                "3번 줄 등록되지 않은 고정거래처 \"없는 상사\"입니다. 이름을 확인하고, 새 거래처면 거래처 관리에서 먼저 추가해 주세요.",
                "4번 줄 고정코드가 다른 부품종류의 표준코드입니다. 부품종류와 고정코드를 맞춰 주세요.");
    }

    /** 내보낸 파일. 줄바꿈을 \n으로 맞춰 줄의 첫 열만 골라 바꿀 수 있게 한다 */
    private String export(MockHttpSession admin, String type) throws Exception {
        return new String(download(admin, "/api/master/csv/" + type), StandardCharsets.UTF_8).replace("\r\n", "\n");
    }

    private JsonNode preview(MockHttpSession admin, String type, String csv) throws Exception {
        return upload(admin, "/api/master/csv/" + type + "/preview", type + ".csv", csv.getBytes(StandardCharsets.UTF_8),
                Map.of(), 200);
    }

    private JsonNode previewVehicles(MockHttpSession admin, String csv) throws Exception {
        return upload(admin, "/api/master/csv/vehicles/preview", "차량.csv", csv.getBytes(StandardCharsets.UTF_8),
                Map.of(), 200);
    }

    private static List<String> changesOf(JsonNode result, String name) {
        for (int i = 0; i < result.get("rows").size(); i++) {
            if (result.get("rows").get(i).get("name").asText().equals(name)) {
                return changes(result, i);
            }
        }
        throw new AssertionError(name + " 줄이 없습니다");
    }

    /** 관리자는 E1 같은 차종코드를 모르므로 차종 이름이 파일에 보이고, 이름만 적어도 된다 */
    @Test
    void 차량_파일은_차종_이름을_보여_주고_이름만_적어도_찾는다() throws Exception {
        MockHttpSession admin = serverAdmin();
        String exported = new String(download(admin, "/api/master/csv/vehicles"), StandardCharsets.UTF_8);
        assertThat(exported).contains("차량번호,차종코드,차종,연식,사용").contains("79아3100,E1,일렉시티Ⅱ EV,2024,사용");

        byte[] file = "차량번호,차종코드,차종,연식,사용\n88아0021,,뉴슈퍼에어로시티 F/L,2020,\n88아0022,D1,,2021,사용\n"
                .getBytes(StandardCharsets.UTF_8);
        JsonNode applied = upload(admin, "/api/master/csv/vehicles", "차량.csv", file, Map.of(), 200);
        assertThat(applied.get("applied").asBoolean()).as(String.valueOf(errors(applied))).isTrue();
        assertThat(count("""
                SELECT COUNT(*) FROM vehicles v JOIN vehicle_types t ON t.id = v.vehicle_type_id
                WHERE (v.plate_no = '88아0021' AND t.code = 'D2' AND v.active)
                   OR (v.plate_no = '88아0022' AND t.code = 'D1')""")).isEqualTo(2);
        jdbc.sql("DELETE FROM vehicles WHERE plate_no IN ('88아0021', '88아0022')").update();

        // 한쪽만 고쳐 서로 달라졌거나, 없는 이름이거나, 둘 다 비면 짐작하지 않고 오류로 알린다
        byte[] wrong = ("차량번호,차종코드,차종,연식,사용\n88아0023,E1,뉴슈퍼에어로시티 F/L,2020,사용\n"
                + "88아0024,,없는 차종,2020,사용\n88아0025,,,2020,사용\n").getBytes(StandardCharsets.UTF_8);
        JsonNode result = upload(admin, "/api/master/csv/vehicles", "차량.csv", wrong, Map.of(), 200);
        assertThat(result.get("applied").asBoolean()).isFalse();
        assertThat(errors(result)).containsExactly(
                "2번 줄 차종코드와 차종이 서로 다릅니다. E1의 차종은 일렉시티Ⅱ EV입니다. "
                        + "맞는 것만 남기고 한 칸은 비워 주세요.",
                "3번 줄 등록되지 않은 차종 \"없는 차종\"입니다. 이름을 확인하고, 새 차종이면 차종을 먼저 추가해 주세요.",
                "4번 줄 차종코드와 차종 칸이 모두 비어 있습니다. 둘 중 하나를 적어 주세요.");
    }

    @Test
    void 차량_파일은_차종코드_순서로_묶고_그_안에서_차량번호_순서로_내보낸다() throws Exception {
        String exported = new String(download(serverAdmin(), "/api/master/csv/vehicles"), StandardCharsets.UTF_8);
        List<String> keys = exported.lines().skip(1).map(l -> l.split(",")).map(c -> c[1] + " " + c[0]).toList();
        assertThat(keys).hasSizeGreaterThan(20).isSorted();
        assertThat(keys.get(0)).startsWith("D1 ");
        assertThat(keys.get(keys.size() - 1)).startsWith("E5 ");
    }

    /** 회사 목록에는 번호판 그대로 "제주79아3100"이라고 적혀 있을 수 있다. 같은 버스가 두 대로 등록되면 안 된다 */
    @Test
    void 차량번호_앞의_제주는_지우고_비교하고_저장한다() throws Exception {
        MockHttpSession admin = serverAdmin();
        byte[] file = "차량번호,차종코드,차종,연식,사용\n제주79아3100,E1,,2024,사용\n제주 88아0051,D1,,2020,사용\n"
                .getBytes(StandardCharsets.UTF_8);
        JsonNode applied = upload(admin, "/api/master/csv/vehicles", "차량.csv", file, Map.of(), 200);
        assertThat(applied.get("applied").asBoolean()).as(String.valueOf(errors(applied))).isTrue();
        assertThat(applied.get("same").asInt()).isEqualTo(1);
        assertThat(applied.get("created").asInt()).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM vehicles WHERE plate_no = '88아0051'")).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM vehicles WHERE plate_no LIKE '제주%'")).isZero();

        // 이미 "제주"가 붙은 채 등록된 차도 새로 만들지 않고 그 차를 찾는다
        jdbc.sql("UPDATE vehicles SET plate_no = '제주88아0051' WHERE plate_no = '88아0051'").update();
        byte[] again = "차량번호,차종코드,차종,연식,사용\n88아0051,D1,,2020,사용\n".getBytes(StandardCharsets.UTF_8);
        assertThat(upload(admin, "/api/master/csv/vehicles/preview", "차량.csv", again, Map.of(), 200)
                .get("same").asInt()).isEqualTo(1);
        jdbc.sql("DELETE FROM vehicles WHERE plate_no LIKE '%88아0051'").update();

        byte[] twice = "차량번호,차종코드,차종,연식,사용\n79아3100,E1,,2024,사용\n제주79아3100,E1,,2024,사용\n제주3122,D1,,2018,사용\n"
                .getBytes(StandardCharsets.UTF_8);
        assertThat(errors(upload(admin, "/api/master/csv/vehicles", "차량.csv", twice, Map.of(), 200)))
                .containsExactly("3번 줄 2번 줄과 같은 차량번호입니다. 한 줄만 남겨 주세요.", "4번 줄 차량번호를 전부 적어 주세요(예: 79아3122).");
    }

    /** 손으로 적다 생기는 "2024년", 소문자 코드는 받고, 무엇이 맞는지 모르는 줄은 막는다 */
    @Test
    void 차량_파일의_연식_글자와_소문자_코드는_받고_비거나_겹친_줄은_막는다() throws Exception {
        MockHttpSession admin = serverAdmin();
        byte[] file = "차량번호,차종코드,차종,연식,사용\n88아0031,e1,,2024년,사용\n88아0032,d2,뉴슈퍼에어로시티 F/L,2020 년,사용\n"
                .getBytes(StandardCharsets.UTF_8);
        JsonNode applied = upload(admin, "/api/master/csv/vehicles", "차량.csv", file, Map.of(), 200);
        assertThat(applied.get("applied").asBoolean()).as(String.valueOf(errors(applied))).isTrue();
        assertThat(count("""
                SELECT COUNT(*) FROM vehicles v JOIN vehicle_types t ON t.id = v.vehicle_type_id
                WHERE (v.plate_no = '88아0031' AND t.code = 'E1' AND v.model_year = 2024)
                   OR (v.plate_no = '88아0032' AND t.code = 'D2' AND v.model_year = 2020)""")).isEqualTo(2);
        jdbc.sql("DELETE FROM vehicles WHERE plate_no IN ('88아0031', '88아0032')").update();

        int maxYear = LocalDate.now(clock).getYear() + 1; // 화면과 같이 내년 연식까지
        // 같은 차량번호가 두 번이면 차종이 달라도 어느 줄이 맞는지 알 수 없어 막는다
        byte[] wrong = ("차량번호,차종코드,차종,연식,사용\n88아0033,E1,,2024,사용\n88아0033,D1,,2024,사용\n"
                + ",E1,,2024,사용\n88아0034,E1,,,사용\n88아0035,E1,,24년식,사용\n"
                + "3100,E1,,2024,사용\n79아3100,E1,,20,사용\n88아0036,E1,,1985,사용\n").getBytes(StandardCharsets.UTF_8);
        JsonNode result = upload(admin, "/api/master/csv/vehicles", "차량.csv", wrong, Map.of(), 200);
        assertThat(result.get("applied").asBoolean()).isFalse();
        assertThat(errors(result)).containsExactly("3번 줄 2번 줄과 같은 차량번호입니다. 한 줄만 남겨 주세요.", "4번 줄 차량번호 칸이 비어 있습니다.",
                "5번 줄 연식 칸이 비어 있습니다.", "6번 줄 연식은 숫자 네 자리로 적어 주세요(예: 1990).",
                "7번 줄 차량번호를 전부 적어 주세요(예: 79아3122).",
                "8번 줄 연식은 네 자리를 전부 적어 주세요(예: 1990).",
                "9번 줄 연식은 1990~" + maxYear + " 사이로 적어 주세요.");
        assertThat(count("SELECT COUNT(*) FROM vehicles WHERE plate_no LIKE '88아003%' OR plate_no = '3100'")).isZero();
    }

    @Test
    void 엑셀에서_수식으로_실행될_글자는_막는다() {
        String csv = new String(TableFiles.csv(List.of("a", "b", "c"),
                List.of(List.of("=1+1", "-5", "@SUM(A1),\"x\""))), StandardCharsets.UTF_8);
        assertThat(csv).isEqualTo("﻿a,b,c\r\n'=1+1,-5,\"'@SUM(A1),\"\"x\"\"\"\r\n");
        assertThat(TableFiles.read("x.csv", csv.getBytes(StandardCharsets.UTF_8), 10).rows().get(0))
                .containsExactly("=1+1", "-5", "@SUM(A1),\"x\""); // 다시 넣으면 원래 글자로
    }

    // ───────────── 기존 기록 정리 ─────────────

    @Test
    void 엑셀_대장의_표기를_묶어_등록하면_별칭이_된다() throws Exception {
        MockHttpSession admin = serverAdmin();
        byte[] file = TableFiles.xlsx(List.of(new TableFiles.SheetData("대장", List.of("일자", "품 명", "품번"), List.of(
                List.of("2026-01-02", "에어휠터 엘리먼트", "28130-T1"), List.of("2026-01-03", "에어 휠터 엘리먼트", ""),
                List.of("2026-01-04", "에어휠터-엘리먼트", ""), List.of("2026-01-05", "엔진오일", ""),
                List.of("2026-01-06", "식대", ""), List.of("2026-01-07", "", "")))));
        JsonNode preview = upload(admin, "/api/import/preview", "대장.xlsx", file, Map.of(), 200);
        assertThat(preview.get("columns").toString()).isEqualTo("[\"일자\",\"품 명\",\"품번\"]");
        assertThat(preview.get("rowCount").asInt()).isEqualTo(6);

        JsonNode created = upload(admin, "/api/import/candidates", "대장.xlsx", file,
                Map.of("nameColumn", "품 명", "partNoColumn", "품번"), 200);
        assertThat(created.get("alreadyLinked").asInt()).isEqualTo(1); // 엔진오일은 이미 연결된다
        assertThat(created.get("created").asInt()).isEqualTo(3);
        assertThat(created.get("skipped").asInt()).isEqualTo(1);
        // 같은 파일을 또 올려도 늘지 않는다
        assertThat(upload(admin, "/api/import/candidates", "대장.xlsx", file, Map.of("nameColumn", "품 명"), 200)
                .get("created").asInt()).isZero();

        JsonNode group = find(read(admin, "/api/import/candidates"), "에어휠터 엘리먼트");
        assertThat(group.get("items")).hasSize(2); // 띄어쓰기만 다른 표기는 한 줄, 기호가 다른 표기는 한 묶음
        assertThat(group.get("count").asInt()).isEqualTo(3);

        long kind = jdbc.sql("SELECT id FROM part_kinds WHERE name = '에어필터'").query(Long.class).single();
        List<Long> ids = new ArrayList<>();
        group.get("items").forEach(i -> ids.add(i.get("id").asLong()));
        call(post("/api/import/candidates/register"), admin, Map.of("ids", ids, "partKindId", kind), 200);
        assertThat(count("SELECT COUNT(*) FROM aliases WHERE alias_text = '에어휠터 엘리먼트' AND part_kind_id = " + kind))
                .isEqualTo(1);
        assertThat(call(post("/api/import/candidates/register"), admin, Map.of("ids", ids, "partKindId", kind), 409)
                .get("code").asText()).isEqualTo("ALREADY_PROCESSED");

        JsonNode meal = find(read(admin, "/api/import/candidates"), "식대");
        List<Long> mealIds = List.of(meal.at("/items/0/id").asLong());
        call(post("/api/import/candidates/exclude"), admin, Map.of("ids", mealIds, "reason", "부품 아님"), 200);
        assertThat(find(read(admin, "/api/import/candidates?status=EXCLUDED"), "식대").get("excludeReason").asText())
                .isEqualTo("부품 아님");
        call(post("/api/import/candidates/restore"), admin, Map.of("ids", mealIds), 200);
        assertThat(find(read(admin, "/api/import/candidates"), "식대")).isNotNull();
        call(post("/api/import/candidates/suggest"), admin, Map.of(), 200);
    }

    @Test
    void 엑셀이_아닌_파일과_빈_파일은_이유를_알려_준다() throws Exception {
        MockHttpSession admin = serverAdmin();
        assertThat(upload(admin, "/api/import/preview", "a.pdf", new byte[]{1}, Map.of(), 400).get("code").asText())
                .isEqualTo("FILE_TYPE");
        assertThat(upload(admin, "/api/import/preview", "a.xlsx", new byte[]{1, 2}, Map.of(), 400).get("code").asText())
                .isEqualTo("FILE_UNREADABLE");
        assertThat(upload(admin, "/api/import/preview", "a.csv", "품명\n".getBytes(StandardCharsets.UTF_8), Map.of(),
                400).get("code").asText()).isEqualTo("FILE_EMPTY");
    }

    // ───────────── 권한 ─────────────

    @Test
    void 파일_가져오기와_기존_기록_정리는_서버_관리자만_쓸_수_있다() throws Exception {
        byte[] file = "차량번호,차종코드,연식,사용\n88아0010,D1,2020,사용\n".getBytes(StandardCharsets.UTF_8);
        for (MockHttpSession other : List.of(admin(), mechanic())) {
            for (String url : List.of("/api/master/csv/vehicles/preview", "/api/master/csv/vehicles",
                    "/api/import/preview", "/api/import/candidates")) {
                assertThat(upload(other, url, "a.csv", file, Map.of("nameColumn", "차량번호"), 403).get("code").asText())
                        .as(url).isEqualTo("FORBIDDEN");
            }
            read(other, "/api/import/candidates", 403);
            for (String action : List.of("suggest", "register", "exclude", "restore")) {
                call(post("/api/import/candidates/" + action), other, Map.of("ids", List.of()), 403);
            }
        }
        assertThat(count("SELECT COUNT(*) FROM vehicles WHERE plate_no = '88아0010'")).isZero();
        download(admin(), "/api/master/csv/vehicles"); // 내보내기는 관리팀도 쓴다
    }

    // ───────────── 엑셀·대시보드 ─────────────

    @Test
    void 결산_엑셀은_시트_7개이고_화면_숫자와_같다() throws Exception {
        MockHttpSession mech = mechanic();
        MockHttpSession admin = admin();
        JsonNode before = read(admin, "/api/report/dashboard");
        long id = register(mech, "IN");
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        JsonNode doc = read(admin, "/api/documents/" + id);
        for (int line : new int[]{2, 3}) { // 코드가 정해지지 않은 두 줄은 부품 아님으로
            doc = call(put("/api/documents/" + id + "/items/" + doc.get("items").get(line).get("id").asLong()
                    + "/not-part"), admin, Map.of("version", doc.get("version").asLong(), "notPart", true), 200);
        }
        doc = call(post("/api/documents/" + id + "/approve"), admin,
                Map.of("version", doc.get("version").asLong()), 200);
        String day = doc.get("docDate").isNull() ? LocalDate.now().toString() : doc.get("docDate").asText();

        JsonNode screen = read(admin, "/api/report/settlement?from=" + day + "&to=" + day);
        byte[] file = download(admin, "/api/report/settlement/excel?from=" + day + "&to=" + day);
        try (Workbook book = WorkbookFactory.create(new ByteArrayInputStream(file))) {
            List<String> names = new ArrayList<>();
            book.forEach(s -> names.add(s.getSheetName()));
            assertThat(names).containsExactly("요약", "코드별", "거래처별", "차량별", "증빙 문서", "품목", "문서 수정이력");
            assertThat(book.getSheet("요약").getRow(4).getCell(1).getNumericCellValue())
                    .isEqualTo(screen.get("totalInAmount").asDouble());
            assertThat(book.getSheet("코드별").getLastRowNum()).isEqualTo(screen.get("byPart").size());
            List<String> docNos = new ArrayList<>();
            book.getSheet("증빙 문서").forEach(r -> docNos.add(r.getCell(0).getStringCellValue()));
            assertThat(docNos).contains(doc.get("docNo").asText());
            assertThat(book.getSheet("문서 수정이력").getLastRowNum()).isPositive();
        }
        assertThat(download(admin, "/api/stock/excel")).isNotEmpty();

        JsonNode after = read(admin, "/api/report/dashboard");
        assertThat(after.at("/today/approved").asInt()).isEqualTo(before.at("/today/approved").asInt() + 1);
        assertThat(after.at("/today/registeredIn").asInt()).isEqualTo(before.at("/today/registeredIn").asInt() + 1);
        assertThat(after.at("/today/inAmount").decimalValue().subtract(before.at("/today/inAmount").decimalValue()))
                .isEqualByComparingTo(doc.get("totalAmount").decimalValue());
        assertThat(after.get("trend")).hasSize(7);
        assertThat(after.at("/trend/6/in").asInt()).isEqualTo(after.at("/today/registeredIn").asInt());
        assertThat(after.at("/week/0/days")).hasSize(7);
    }

    @Test
    void 확인이_필요한_문서에_판독_실패와_차량_미확인이_이유와_함께_나온다() throws Exception {
        MockHttpSession admin = admin();
        long failed = register(mechanic(), "IN");
        jdbc.sql("UPDATE documents SET read_status = 'FAILED' WHERE id = :id").param("id", failed).update();
        MockHttpSession mech = mechanic();
        long unknown = register(mech, "OUT");
        // 차량만 지우면 줄은 차량으로 정한 코드 그대로라, 앞선 테스트가 별칭을 배워 두면 승인할 수 있는 서류가 되어
        // 확인 목록에서 빠진다(공용소모품 출고, #76). 실제처럼 차량 없이 코드를 다시 정해 차량 미확인 줄을 만든다
        call(post("/api/documents/mine/" + unknown + "/confirm"), mech, Map.of(), 200);
        jdbc.sql("UPDATE documents SET vehicle_id = NULL WHERE id = :id").param("id", unknown).update();
        long version = read(admin, "/api/documents/" + unknown).get("version").asLong();
        call(post("/api/documents/" + unknown + "/reresolve"), admin, Map.of("version", version), 200);
        Map<Long, String> reasons = new HashMap<>();
        read(admin, "/api/report/warnings").get("documents")
                .forEach(d -> reasons.put(d.at("/document/id").asLong(), d.get("reason").asText()));
        assertThat(reasons).containsEntry(failed, "READ_FAILED").containsEntry(unknown, "VEHICLE_UNKNOWN");
    }

    private static JsonNode find(JsonNode groups, String rawText) {
        for (JsonNode g : groups) {
            for (JsonNode item : g.get("items")) {
                if (item.get("rawText").asText().equals(rawText)) {
                    return g;
                }
            }
        }
        return null;
    }

    private static List<String> changes(JsonNode result, int row) {
        List<String> texts = new ArrayList<>();
        result.get("rows").get(row).get("changes").forEach(c -> texts.add(c.asText()));
        return texts;
    }

    private static List<String> errors(JsonNode result) {
        List<String> errors = new ArrayList<>();
        result.get("rows").forEach(r -> {
            if (r.get("action").asText().equals("ERROR")) {
                errors.add(r.get("lineNo").asInt() + "번 줄 " + r.get("error").asText());
            }
        });
        return errors;
    }
}
