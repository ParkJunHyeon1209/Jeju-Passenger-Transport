package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;

import com.jeju.inventory.support.ApiTest;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * 서버가 10초마다 부르는 자동 넘김(M-06). 안쪽의 autoForwardOverdue()를 바로 부르면 저장이 되지만, 예약 작업을 거치면
 * 저장되지 않고 이력만 10초마다 쌓이던 오류가 있었다(2026-12-17). 그래서 예약 작업이 부르는 메서드로 시험한다.
 */
@TestPropertySource(properties = "app.reading.scheduler-enabled=true")
class AutoForwardScheduleTest extends ApiTest {

    @Autowired
    private DocumentRegistrationService registration;
    /** 뒤에서 저절로 도는 것은 막고 시험이 직접 부른다. 같은 문서를 동시에 넘겨 결과가 흔들리지 않게. */
    @MockitoBean
    private TaskScheduler taskScheduler;

    @Test
    void 예약_작업이_기한_지난_문서를_관리팀에_한_번만_넘긴다() throws Exception {
        MockHttpSession admin = admin();
        long id = register(mechanic(), "IN");

        registration.scheduledAutoForward();
        assertThat(status(id)).isEqualTo("MECHANIC_PENDING"); // 기한 전에는 그대로
        assertThat(forwardLogs(id)).isZero();

        clock.advance(Duration.ofSeconds(181)); // 기한은 판독이 끝난 뒤 3분
        registration.scheduledAutoForward();
        registration.scheduledAutoForward(); // 10초 뒤에 또 불려도

        assertThat(status(id)).isEqualTo("REVIEW_PENDING");
        assertThat(forwardLogs(id)).isEqualTo(1); // 이력은 한 줄
        List<Long> waiting = new ArrayList<>();
        read(admin, "/api/documents?status=REVIEW_PENDING&limit=500").forEach(d -> waiting.add(d.get("id").asLong()));
        assertThat(waiting).contains(id); // 관리팀 검토 목록에 보인다
    }

    private String status(long id) {
        return jdbc.sql("SELECT status FROM documents WHERE id = :id").param("id", id).query(String.class).single();
    }

    private int forwardLogs(long id) {
        return count("SELECT COUNT(*) FROM audit_logs WHERE document_id = " + id + " AND action = 'DOC_AUTO_FORWARD'");
    }
}
