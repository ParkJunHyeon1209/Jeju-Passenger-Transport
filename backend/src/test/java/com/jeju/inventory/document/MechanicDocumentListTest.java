package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.support.ApiTest;
import com.jeju.inventory.user.Role;
import com.jeju.inventory.user.User;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/** 정비원별 입출고 문서 내역(A-06): 관리팀 목록을 정비원·등록일로 거른다. */
class MechanicDocumentListTest extends ApiTest {

    private static final String ALL = "/api/documents?status=MECHANIC_PENDING,REVIEW_PENDING,CONFIRMED,REJECTED";

    @Test
    void 정비원과_등록일로_거른_뒤에_건수를_자른다() throws Exception {
        User a = user(Role.MECHANIC);
        User b = user(Role.MECHANIC);
        clock.advanceTo(LocalTime.of(23, 50));
        LocalDate day = LocalDate.now(clock);
        MockHttpSession mechA = login(a);
        long bOut = register(login(b), "OUT");
        long aIn = register(mechA, "IN");
        long aOut = register(mechA, "OUT");
        clock.advanceTo(LocalTime.of(0, 1)); // 자정이 지나면 다음 날 등록
        long aNext = register(login(a), "OUT");

        MockHttpSession admin = admin();
        String byA = ALL + "&registeredBy=" + a.getId();
        assertThat(ids(admin, byA)).containsExactly(aNext, aOut, aIn); // 최근 등록부터, 다른 정비원 문서는 없음
        assertThat(ids(admin, byA + "&from=" + day + "&to=" + day)).containsExactly(aOut, aIn);
        assertThat(ids(admin, byA + "&from=" + day.plusDays(1))).containsExactly(aNext);
        assertThat(ids(admin, byA + "&to=" + day)).containsExactly(aOut, aIn);

        // 더 최근에 등록된 다른 문서가 있어도 건수 제한에 잘리지 않는다(예전에는 자른 뒤에 걸러 빠졌음)
        assertThat(ids(admin, ALL + "&limit=1&registeredBy=" + b.getId())).containsExactly(bOut);
        assertThat(ids(admin, byA + "&limit=1&direction=IN")).containsExactly(aIn);
    }

    @Test
    void 조건이_없으면_예전처럼_모든_정비원의_문서가_나온다() throws Exception {
        long first = register(mechanic(), "OUT");
        long second = register(mechanic(), "IN");
        assertThat(ids(admin(), ALL + "&limit=500")).contains(first, second);
    }

    @Test
    void 시작일이_끝일보다_늦으면_거절하고_정비원은_볼_수_없다() throws Exception {
        assertThat(read(admin(), ALL + "&from=2026-12-10&to=2026-12-09", 400).get("code").asText())
                .isEqualTo("INVALID_PERIOD");
        read(mechanic(), ALL, 403);
    }

    private List<Long> ids(MockHttpSession admin, String url) throws Exception {
        List<Long> result = new ArrayList<>();
        for (JsonNode d : read(admin, url)) {
            result.add(d.get("id").asLong());
        }
        return result;
    }
}
