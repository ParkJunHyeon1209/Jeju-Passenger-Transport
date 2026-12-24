package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.support.ApiTest;
import com.jeju.inventory.user.Role;
import com.jeju.inventory.user.User;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/** 검토 목록 페이지(A-01): 거르기·검색한 결과를 나눠 주고 전체 건수를 함께 알려 준다. */
class DocumentPageTest extends ApiTest {

    private static final String ALL =
            "/api/documents/page?status=MECHANIC_PENDING,REVIEW_PENDING,CONFIRMED,REJECTED";

    @Test
    void 검색한_문서를_최근_등록부터_나눠_준다() throws Exception {
        User mechanic = user(Role.MECHANIC);
        // 다른 시험의 이름("시험 1"과 "시험 10")과 겹치지 않게
        jdbc.sql("UPDATE users SET name = '쪽나눔' WHERE id = :id").param("id", mechanic.getId()).update();
        MockHttpSession mech = login(mechanic);
        long first = register(mech, "OUT");
        long second = register(mech, "IN");
        long third = register(mech, "OUT");

        MockHttpSession admin = admin();
        String mine = ALL + "&size=2&keyword=쪽나눔";
        JsonNode page = read(admin, mine);
        assertThat(page.get("totalCount").asInt()).isEqualTo(3);
        assertThat(page.get("size").asInt()).isEqualTo(2);
        assertThat(ids(page)).containsExactly(third, second);
        assertThat(ids(read(admin, mine + "&page=1"))).containsExactly(first);
        assertThat(ids(read(admin, mine + "&page=2"))).isEmpty();

        JsonNode in = read(admin, mine + "&direction=IN");
        assertThat(in.get("totalCount").asInt()).isEqualTo(1);
        assertThat(ids(in)).containsExactly(second);

        String docNo = in.get("entries").get(0).get("docNo").asText();
        assertThat(ids(read(admin, ALL + "&keyword=" + docNo.toLowerCase()))).containsExactly(second);
    }

    @Test
    void 검색어의_밑줄은_와일드카드가_아니고_정비원은_볼_수_없다() throws Exception {
        register(mechanic(), "OUT");
        assertThat(read(admin(), ALL + "&keyword=_").get("totalCount").asInt()).isZero();
        read(mechanic(), ALL, 403);
    }

    private static List<Long> ids(JsonNode page) {
        List<Long> result = new ArrayList<>();
        for (JsonNode d : page.get("entries")) {
            result.add(d.get("id").asLong());
        }
        return result;
    }
}
