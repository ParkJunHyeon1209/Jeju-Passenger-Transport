package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.support.ApiTest;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/** 필수값이 빠진 검토 요청은 서버 오류(500)가 아니라 무엇을 골라야 하는지 알려 준다(기능 시험 문제-3). */
class ReviewRequiredValueTest extends ApiTest {

    @Test
    void 고른_값이_빠진_검토_요청은_400과_안내_문구로_거절하고_문서는_그대로다() throws Exception {
        MockHttpSession mech = mechanic();
        long id = register(mech, "IN");
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        MockHttpSession admin = admin();
        String url = "/api/documents/" + id;
        JsonNode before = read(admin, url);
        String item = url + "/items/" + before.get("items").get(0).get("id").asLong();
        Map<String, Object> body = Map.of("version", before.get("version").asLong());

        Map<String, String> required = Map.of(
                item + "/kind", "부품종류를 골라 주세요.",
                item + "/part", "표준코드를 골라 주세요.",
                item + "/unit", "단위를 골라 주세요.",
                url + "/vehicle", "차량을 골라 주세요.",
                url + "/direction", "입고·출고를 골라 주세요.");
        for (Map.Entry<String, String> e : required.entrySet()) {
            JsonNode error = call(put(e.getKey()), admin, body, 400);
            assertThat(error.get("code").asText()).as(e.getKey()).isEqualTo("INVALID_INPUT");
            assertThat(error.get("message").asText()).as(e.getKey()).isEqualTo(e.getValue());
        }
        assertThat(call(post(item + "/recommendation"), admin, body, 400).get("message").asText())
                .isEqualTo("추천 부품종류를 골라 주세요.");
        assertThat(read(admin, url)).isEqualTo(before);
    }
}
