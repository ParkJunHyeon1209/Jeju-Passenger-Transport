package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.support.ApiTest;
import com.jeju.inventory.user.Role;
import com.jeju.inventory.user.User;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/** 문서 반려(A-05·M-08·R-38)와 품목 줄 추가·삭제(A-03·R-28). 완료 조건 한 줄 = 확인 한 줄. */
class RejectAndItemTest extends ApiTest {

    @Test
    void 반려하면_정비원에게_사유와_함께_보이고_마감을_막는다() throws Exception {
        clock.advanceTo(LocalTime.of(13, 30)); // 시간 때문이 아니라 반려 때문에 막히는지 보려고
        MockHttpSession mech = mechanic();
        MockHttpSession admin = admin();
        long id = confirmed(mech, "OUT");
        jdbc.sql("UPDATE document_items SET quantity = NULL WHERE document_id = " + id).update();
        JsonNode doc = read(admin, "/api/documents/" + id);
        assertThat(doc.get("canApprove").asBoolean()).isFalse(); // 승인 조건이 안 맞아도 반려는 된다

        assertThat(call(post("/api/documents/" + id + "/reject"), admin, body(doc, "reason", " "), 400)
                .get("code").asText()).isEqualTo("REASON_REQUIRED");
        doc = call(post("/api/documents/" + id + "/reject"), admin, body(doc, "reason", "사진이 흐립니다"), 200);
        assertThat(doc.get("status").asText()).isEqualTo("REJECTED");
        assertThat(doc.at("/reject/reason").asText()).isEqualTo("사진이 흐립니다");
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'DOC_REJECT'
                  AND before_value = 'REVIEW_PENDING' AND after_value = 'REJECTED' AND reason = '사진이 흐립니다'"""
                .formatted(id))).isEqualTo(1);
        // 반려한 문서는 승인·수정할 수 없다
        assertThat(call(post("/api/documents/" + id + "/approve"), admin, body(doc), 409).get("code").asText())
                .isEqualTo("NOT_EDITABLE");

        JsonNode rejected = read(mech, "/api/documents/mine/rejected");
        assertThat(rejected).hasSize(1);
        assertThat(rejected.get(0).at("/reject/reason").asText()).isEqualTo("사진이 흐립니다");
        JsonNode shift = read(mech, "/api/shift/mine").get(0);
        assertThat(shift.get("openRejectedCount").asInt()).isEqualTo(1);
        assertThat(shift.get("canRegisteredAll").asBoolean()).isFalse();
        assertThat(call(post("/api/shift/mine"), mech, Map.of("shiftDate", shift.get("shiftDate").asText(),
                "result", "REGISTERED_ALL"), 409).get("code").asText()).isEqualTo("REJECTED_EXISTS");
    }

    @Test
    void 다시_촬영하면_새_문서가_반려_문서와_이어지고_마감할_수_있다() throws Exception {
        clock.advanceTo(LocalTime.of(13, 30));
        User user = user(Role.MECHANIC);
        MockHttpSession mech = login(user);
        MockHttpSession admin = admin();
        long id = rejected(mech, admin);
        String shiftDate = read(mech, "/api/documents/mine/" + id).get("shiftDate").asText();

        clock.advanceTo(LocalTime.of(6, 30)); // 다음 날(마감 기한 07:00 전) 다시 찍어도 부품을 쓴 근무조는 그대로
        mech = login(user); // 그 사이 자동 로그아웃되었으므로 다시 로그인
        admin = admin();
        JsonNode fresh = photo(mech, "/api/documents/mine/" + id + "/reshoot", Map.of(), 200);
        assertThat(fresh.get("status").asText()).isEqualTo("MECHANIC_PENDING");
        assertThat(fresh.get("direction").asText()).isEqualTo("OUT");
        assertThat(fresh.get("shiftDate").asText()).isEqualTo(shiftDate);
        assertThat(fresh.at("/reshootOf/id").asLong()).isEqualTo(id);
        JsonNode old = read(admin, "/api/documents/" + id);
        assertThat(old.get("status").asText()).isEqualTo("REJECTED"); // 반려 문서는 지워지지 않는다
        assertThat(old.at("/reject/resolution").asText()).isEqualTo("RESHOT");
        assertThat(old.at("/reject/newDocument/id").asLong()).isEqualTo(fresh.get("id").asLong());

        assertThat(read(mech, "/api/documents/mine/rejected")).isEmpty();
        // 같은 반려 문서를 두 번 처리할 수 없다
        assertThat(photo(mech, "/api/documents/mine/" + id + "/reshoot", Map.of(), 409).get("code").asText())
                .isEqualTo("NOT_REJECTED");
        JsonNode closed = call(post("/api/shift/mine"), mech,
                Map.of("shiftDate", shiftDate, "result", "REGISTERED_ALL"), 200);
        assertThat(closed.at("/closing/outCount").asInt()).isEqualTo(1); // 반려 문서와 새 문서를 두 번 세지 않는다
        readingJobRunner.runPendingNow();
    }

    @Test
    void 등록_취소하면_출고가_없던_것이_된다() throws Exception {
        MockHttpSession mech = mechanic();
        MockHttpSession admin = admin();
        long id = rejected(mech, admin);
        // 남의 반려 문서는 처리할 수 없다
        call(post("/api/documents/mine/" + id + "/withdraw"), mechanic(), Map.of(), 403);
        JsonNode doc = call(post("/api/documents/mine/" + id + "/withdraw"), mech, Map.of(), 200);
        assertThat(doc.at("/reject/resolution").asText()).isEqualTo("WITHDRAWN");
        assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'DOC_WITHDRAW'"
                .formatted(id))).isEqualTo(1);
        JsonNode shift = read(mech, "/api/shift/mine").get(0);
        assertThat(shift.get("outCount").asInt()).isZero();
        assertThat(shift.get("canNoUsage").asBoolean()).isTrue();
    }

    @Test
    void 품목_줄을_추가하고_사유를_적어_삭제한다() throws Exception {
        MockHttpSession admin = admin();
        long id = confirmed(mechanic(), "OUT");
        JsonNode doc = read(admin, "/api/documents/" + id);

        Map<String, Object> add = body(doc, "rawName", "엔진오일");
        add.put("quantity", 2);
        doc = call(post("/api/documents/" + id + "/items"), admin, add, 200);
        JsonNode added = doc.get("items").get(4);
        assertThat(added.get("lineNo").asInt()).isEqualTo(5);
        assertThat(added.get("mappingMethod").asText()).isEqualTo("REGISTERED_MATCH"); // 판독한 줄과 같은 규칙
        assertThat(added.at("/part/code").asText()).isEqualTo("OIL-IC-001");
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'ITEM_ADD'
                  AND after_value = '엔진오일' AND detail->>'수량' = '2'""".formatted(id))).isEqualTo(1);

        String remove = "/api/documents/" + id + "/items/" + added.get("id").asLong() + "/remove";
        assertThat(call(post(remove), admin, body(doc), 400).get("code").asText()).isEqualTo("REASON_REQUIRED");
        doc = call(post(remove), admin, body(doc, "reason", "두 번 적힌 줄"), 200);
        assertThat(doc.get("items")).hasSize(4);
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'ITEM_REMOVE'
                  AND before_value = '엔진오일' AND reason = '두 번 적힌 줄' AND detail->>'수량' = '2.00'"""
                .formatted(id))).isEqualTo(1);

        // 지운 줄의 번호는 다시 쓰지 않는다
        doc = call(post("/api/documents/" + id + "/items"), admin, body(doc, "rawName", "와이퍼"), 200);
        assertThat(doc.get("items").get(4).get("lineNo").asInt()).isEqualTo(6);
    }

    @Test
    void 판독에_실패한_문서도_줄을_직접_넣어_승인할_수_있다() throws Exception {
        MockHttpSession admin = admin();
        long id = confirmed(mechanic(), "OUT");
        jdbc.sql("DELETE FROM document_items WHERE document_id = :id").param("id", id).update();
        jdbc.sql("""
                INSERT INTO document_items (document_id, line_no, raw_name, mapping_method)
                VALUES (:id, 1, '(판독 실패) 시간 초과', 'READ_FAILED')""").param("id", id).update();
        jdbc.sql("UPDATE documents SET read_status = 'FAILED', read_error = '시간 초과' WHERE id = :id")
                .param("id", id).update();
        Map<String, Object> add = body(read(admin, "/api/documents/" + id), "rawName", "엔진오일");
        add.put("quantity", 1);
        JsonNode doc = call(post("/api/documents/" + id + "/items"), admin, add, 200);
        assertThat(doc.get("items")).hasSize(1);
        assertThat(doc.get("readStatus").asText()).isEqualTo("DONE");
        // 엔진오일은 용기 소진 부품이라 직접 넣은 줄도 통인지 쓴 양인지 고른 뒤 승인한다
        doc = call(put("/api/documents/" + id + "/items/" + doc.at("/items/0/id").asLong() + "/unit"), admin,
                body(doc, "unit", "CONTAINER"), 200);
        assertThat(doc.get("canApprove").asBoolean()).isTrue();
        call(post("/api/documents/" + id + "/approve"), admin, body(doc), 200);
        // 확정된 문서에는 줄을 넣을 수 없다
        call(post("/api/documents/" + id + "/items"), admin,
                body(read(admin, "/api/documents/" + id), "rawName", "와이퍼"), 409);
    }

    @Test
    void 기준_정보를_고친_뒤_코드_다시_정하기를_누르면_검토_대기_문서에_반영된다() throws Exception {
        MockHttpSession admin = admin();
        long id = confirmed(mechanic(), "OUT");
        JsonNode doc = read(admin, "/api/documents/" + id);
        JsonNode vehicle = doc.get("vehicle");
        assertThat(doc.get("items").get(1).at("/part/code").asText()).isEqualTo("FLT-D1-001");
        long d2 = jdbc.sql("SELECT id FROM vehicle_types WHERE code = 'D2'").query(Long.class).single();
        String url = "/api/master/vehicles/" + vehicle.get("id").asLong();
        call(put(url), admin, Map.of("vehicleTypeId", d2, "modelYear", 2019), 200);
        try {
            assertThat(read(admin, "/api/documents/" + id).get("items").get(1).at("/part/code").asText())
                    .isEqualTo("FLT-D1-001"); // 누르기 전에는 그대로
            doc = call(post("/api/documents/" + id + "/reresolve"), admin, body(doc), 200);
            assertThat(doc.get("items").get(1).at("/part/code").asText()).isEqualTo("FLT-D2-001");
        } finally {
            long d1 = jdbc.sql("SELECT id FROM vehicle_types WHERE code = 'D1'").query(Long.class).single();
            call(put(url), admin, Map.of("vehicleTypeId", d1, "modelYear", vehicle.get("modelYear").asInt()), 200);
        }
    }

    private long confirmed(MockHttpSession mech, String direction) throws Exception {
        long id = register(mech, direction);
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        return id;
    }

    private long rejected(MockHttpSession mech, MockHttpSession admin) throws Exception {
        long id = confirmed(mech, "OUT");
        call(post("/api/documents/" + id + "/reject"), admin,
                body(read(admin, "/api/documents/" + id), "reason", "다시 찍어 주세요"), 200);
        return id;
    }

    private static Map<String, Object> body(JsonNode doc, String... pair) {
        Map<String, Object> body = new HashMap<>();
        body.put("version", doc.get("version").asLong());
        if (pair.length == 2) {
            body.put(pair[0], pair[1]);
        }
        return body;
    }
}
