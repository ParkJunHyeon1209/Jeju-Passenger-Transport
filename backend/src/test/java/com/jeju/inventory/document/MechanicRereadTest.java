package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.support.ApiTest;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpSession;

/** 정비원 재판독: 취소하지 않고 같은 사진을 다시 읽는다. */
class MechanicRereadTest extends ApiTest {

    @Autowired
    private DocumentRegistrationService registration;

    @Test
    void 다시_읽는_동안은_기한이_없어_넘어가지_않고_끝나면_기한을_새로_잰다() throws Exception {
        MockHttpSession mech = mechanic();
        long id = register(mech, "IN");
        String url = "/api/documents/mine/" + id;
        JsonNode before = read(mech, url);
        assertThat(before.get("items")).hasSize(4);

        clock.advance(Duration.ofMinutes(2));
        JsonNode waiting = call(post(url + "/reread"), mech, Map.of(), 200);
        assertThat(waiting.get("status").asText()).isEqualTo("MECHANIC_PENDING");
        assertThat(waiting.get("readStatus").asText()).isEqualTo("WAITING");
        assertThat(waiting.get("mechanicDeadlineAt").isNull()).isTrue();

        // 처음 기한(3분)이 지나도 관리팀으로 넘어가지 않는다. 읽는 중에는 또 누르거나 확인할 수 없다
        clock.advance(Duration.ofMinutes(10));
        registration.autoForwardOverdue();
        assertThat(read(mech, url).get("status").asText()).isEqualTo("MECHANIC_PENDING");
        assertThat(call(post(url + "/reread"), mech, Map.of(), 409).get("code").asText())
                .isEqualTo("READ_IN_PROGRESS");
        assertThat(call(post(url + "/confirm"), mech, Map.of(), 409).get("code").asText())
                .isEqualTo("READ_NOT_FINISHED");

        readingJobRunner.runPendingNow();
        JsonNode after = read(mech, url);
        assertThat(after.get("readStatus").asText()).isEqualTo("DONE");
        assertThat(after.get("items")).hasSize(4);
        assertThat(Instant.parse(after.get("mechanicDeadlineAt").asText())).isAfter(Instant.now(clock))
                .isAfter(Instant.parse(before.get("mechanicDeadlineAt").asText()));
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'DOC_REREAD'
                  AND user_id IS NOT NULL""".formatted(id))).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'ITEM_DELETE'"
                .formatted(id))).isEqualTo(4);
        call(post(url + "/confirm"), mech, Map.of(), 200);
    }

    @Test
    void 남의_문서와_관리팀으로_넘어간_문서는_다시_읽을_수_없다() throws Exception {
        MockHttpSession mech = mechanic();
        long id = register(mech, "OUT");
        String url = "/api/documents/mine/" + id;
        call(post(url + "/reread"), mechanic(), Map.of(), 403);
        call(post(url + "/confirm"), mech, Map.of(), 200);
        assertThat(call(post(url + "/reread"), mech, Map.of(), 409).get("code").asText())
                .isEqualTo("NOT_MECHANIC_PENDING");
        assertThat(count("SELECT COUNT(*) FROM reading_jobs WHERE document_id = %d AND kind = 'READ'".formatted(id)))
                .isEqualTo(1);
    }
}
