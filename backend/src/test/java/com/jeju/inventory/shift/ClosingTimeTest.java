package com.jeju.inventory.shift;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.common.TimeConfig;
import com.jeju.inventory.support.ApiTest;
import com.jeju.inventory.user.Role;
import com.jeju.inventory.user.ShiftType;
import com.jeju.inventory.user.User;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/** 마감 가능 시간(M-03): 퇴근 1시간 전부터 다음 날 07:00 전까지. 시각을 크게 옮길 때마다 자동 로그아웃되어 다시 로그인한다. */
class ClosingTimeTest extends ApiTest {

    @Test
    void 주간은_13시부터_마감할_수_있다() throws Exception {
        User user = user(Role.MECHANIC);
        clock.advanceTo(LocalTime.of(12, 59));
        MockHttpSession mech = login(user);
        String day = shiftDate(mech, 0);
        JsonNode early = close(mech, day, "NO_USAGE", 409);
        assertThat(early.get("code").asText()).isEqualTo("CLOSING_NOT_OPEN");
        assertThat(early.get("message").asText()).endsWith(" 13:00부터 마감할 수 있습니다.");
        assertThat(closings(user)).isZero(); // 거절된 시도는 마감도 수정이력도 남지 않는다
        assertThat(closeLogs(user)).isZero();

        clock.advanceTo(LocalTime.of(13, 0));
        assertThat(close(mech, day, "NO_USAGE", 200).at("/closing/result").asText()).isEqualTo("NO_USAGE");
        assertThat(closings(user)).isEqualTo(1);
        assertThat(closeLogs(user)).isEqualTo(1);
    }

    @Test
    void 야간_시작_시각을_바꾸면_근무조_응답의_시각과_마감_시작이_함께_바뀐다() throws Exception {
        User user = user(Role.MECHANIC);
        clock.advanceTo(LocalTime.of(13, 30));
        call(put("/api/settings/shift.night_start"), serverAdmin(), Map.of("value", "15:30"), 200);
        try {
            MockHttpSession mech = login(user);
            JsonNode shift = read(mech, "/api/shift/mine").get(0);
            LocalDate day = LocalDate.parse(shift.get("shiftDate").asText());
            assertThat(shift.get("shiftStartAt").asText()).isEqualTo(kst(day, "04:30"));
            assertThat(shift.get("shiftEndAt").asText()).isEqualTo(kst(day, "15:30"));
            assertThat(shift.get("closingOpensAt").asText()).isEqualTo(kst(day, "14:30"));
            assertThat(close(mech, day.toString(), "NO_USAGE", 409).get("message").asText())
                    .endsWith(" 14:30부터 마감할 수 있습니다.");
        } finally {
            call(put("/api/settings/shift.night_start"), serverAdmin(), Map.of("value", "14:00"), 200);
        }
    }

    @Test
    void 야간은_23시부터_자정을_넘겨도_마감할_수_있다() throws Exception {
        User first = night("가");
        User second = night("나");
        clock.advanceTo(LocalTime.of(22, 59));
        MockHttpSession mech = login(first);
        String day = shiftDate(mech, 0);
        assertThat(close(mech, day, "NO_USAGE", 409).get("code").asText()).isEqualTo("CLOSING_NOT_OPEN");
        clock.advanceTo(LocalTime.of(23, 0));
        close(mech, day, "NO_USAGE", 200);

        clock.advanceTo(LocalTime.of(2, 0)); // 새벽 2시는 아직 전날 야간 근무조
        mech = login(second);
        assertThat(shiftDate(mech, 0)).isEqualTo(day);
        close(mech, day, "NO_USAGE", 200);
    }

    @Test
    void 야간_정비원이_14시_전에_등록한_출고는_전날_근무조로_센다() throws Exception {
        User night = night("다");
        User day = user(Role.MECHANIC);
        clock.advanceTo(LocalTime.of(10, 0));
        String today = LocalDate.now(clock).toString();
        String yesterday = LocalDate.now(clock).minusDays(1).toString();

        // 같은 오전 10시라도 야간은 전날, 주간은 오늘 근무조
        MockHttpSession nightMech = login(night);
        assertThat(documentShiftDate(nightMech, register(nightMech, "OUT"))).isEqualTo(yesterday);
        JsonNode current = read(nightMech, "/api/shift/mine").get(0);
        assertThat(current.get("shiftDate").asText()).isEqualTo(yesterday);
        assertThat(current.get("outCount").asInt()).isEqualTo(1);
        MockHttpSession dayMech = login(day);
        assertThat(documentShiftDate(dayMech, register(dayMech, "OUT"))).isEqualTo(today);
        assertThat(shiftDate(dayMech, 0)).isEqualTo(today);

        // 관리팀 7일 표는 날짜 칸이 모두 같고, 출고는 각자의 근무조 날짜 칸에 들어간다
        JsonNode week = read(admin(), "/api/report/dashboard").get("week");
        assertThat(weekOut(week, night, yesterday)).isEqualTo(1);
        assertThat(weekOut(week, night, today)).isZero();
        assertThat(weekOut(week, day, yesterday)).isZero();
        assertThat(weekOut(week, day, today)).isEqualTo(1);

        clock.advanceTo(LocalTime.of(14, 0)); // 야간 근무가 시작되면 오늘 근무조
        nightMech = login(night);
        assertThat(documentShiftDate(nightMech, register(nightMech, "OUT"))).isEqualTo(today);
        assertThat(shiftDate(nightMech, 0)).isEqualTo(today);
    }

    @Test
    void 다음_날_07시_전까지는_바로_전_근무조를_마감하고_결과를_바꿀_수_있다() throws Exception {
        User user = user(Role.MECHANIC);
        clock.advanceTo(LocalTime.of(13, 30));
        MockHttpSession mech = login(user);
        String day = shiftDate(mech, 0);
        close(mech, day, "NO_USAGE", 200);
        register(mech, "OUT");

        clock.advanceTo(LocalTime.of(6, 59));
        mech = login(user);
        assertThat(shiftDate(mech, 1)).isEqualTo(day);
        assertThat(close(mech, day, "REGISTERED_ALL", 200).at("/closing/result").asText()).isEqualTo("REGISTERED_ALL");
    }

    @Test
    void 기한이_지나면_마감도_결과_변경도_안_되고_관리팀에는_마감_미확인으로_남는다() throws Exception {
        User closedUser = user(Role.MECHANIC);
        User lateUser = user(Role.MECHANIC);
        clock.advanceTo(LocalTime.of(13, 30));
        MockHttpSession mech = login(closedUser);
        String day = shiftDate(mech, 0);
        close(mech, day, "NO_USAGE", 200);
        register(mech, "OUT");

        clock.advanceTo(LocalTime.of(7, 0));
        JsonNode change = close(login(closedUser), day, "REGISTERED_ALL", 409);
        assertThat(change.get("code").asText()).isEqualTo("CLOSING_DEADLINE_PASSED");
        assertThat(change.get("message").asText()).contains(" 07:00)이 지나");
        assertThat(count("SELECT COUNT(*) FROM shift_closings WHERE result = 'NO_USAGE' AND user_id = "
                + closedUser.getId())).isEqualTo(1); // 먼저 한 마감은 그대로

        assertThat(close(login(lateUser), day, "NO_USAGE", 409).get("code").asText())
                .isEqualTo("CLOSING_DEADLINE_PASSED");
        assertThat(closings(lateUser)).isZero();

        // 관리팀 화면에는 마감 미확인으로 남는다. 관리팀은 보기만 하고 결과를 대신 넣을 수 없다(PRD v0.17)
        MockHttpSession admin = admin();
        assertThat(unclosed(admin, lateUser, day)).isTrue();
        call(post("/api/shift/resolve"), admin,
                Map.of("userId", lateUser.getId(), "shiftDate", day, "result", "DAY_OFF"), 404);
        assertThat(unclosed(admin, lateUser, day)).isTrue();
        assertThat(closings(lateUser)).isZero();
    }

    private static String kst(LocalDate day, String time) {
        return day.atTime(LocalTime.parse(time)).atZone(TimeConfig.KST).toInstant().toString();
    }

    private User night(String name) {
        return users.save(new User("야간 " + name, "closing-night-" + System.nanoTime() + "@example.com",
                Role.MECHANIC, ShiftType.NIGHT));
    }

    /** 0 = 지금 근무조, 1 = 바로 전 근무조. */
    private String shiftDate(MockHttpSession mech, int index) throws Exception {
        return read(mech, "/api/shift/mine").get(index).get("shiftDate").asText();
    }

    private String documentShiftDate(MockHttpSession mech, long id) throws Exception {
        return read(mech, "/api/documents/mine/" + id).get("shiftDate").asText();
    }

    private int weekOut(JsonNode week, User user, String day) {
        for (JsonNode row : week) {
            if (row.get("userId").asLong() == user.getId()) {
                for (JsonNode cell : row.get("days")) {
                    if (cell.get("shiftDate").asText().equals(day)) {
                        return cell.get("outCount").asInt();
                    }
                }
            }
        }
        throw new AssertionError(user.getName() + "의 " + day + " 칸이 없음");
    }

    private JsonNode close(MockHttpSession mech, String day, String result, int expected) throws Exception {
        return call(post("/api/shift/mine"), mech, Map.of("shiftDate", day, "result", result), expected);
    }

    private boolean unclosed(MockHttpSession admin, User user, String day) throws Exception {
        for (JsonNode u : read(admin, "/api/shift/unclosed")) {
            if (u.get("userId").asLong() == user.getId() && u.get("shiftDate").asText().equals(day)) {
                return true;
            }
        }
        return false;
    }

    private int closings(User user) {
        return count("SELECT COUNT(*) FROM shift_closings WHERE user_id = " + user.getId());
    }

    private int closeLogs(User user) {
        return count("SELECT COUNT(*) FROM audit_logs WHERE action = 'SHIFT_CLOSE' AND user_id = " + user.getId());
    }
}
