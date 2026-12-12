package com.jeju.inventory.shift;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;

/**
 * 근무조 날짜와 기한 계산(PRD 7장 다·마, M-06). 설정값을 인자로 받는 순수 계산이라 단위 시험한다.
 *
 * <p>근무조 날짜: 주간 시작 시각(기본 04:30) 전에 등록한 것은 전날 근무조로 본다.
 * 야간 근무조(14:00~24:00)가 자정을 넘겨 새벽 2시에 등록해도 전날 야간 근무조에 들어간다.</p>
 */
public final class ShiftCalculator {

    private ShiftCalculator() {
    }

    public static LocalDate shiftDate(Instant at, LocalTime dayStart, ZoneId zone) {
        LocalDateTime local = LocalDateTime.ofInstant(at, zone);
        return local.toLocalTime().isBefore(dayStart) ? local.toLocalDate().minusDays(1) : local.toLocalDate();
    }

    /** 마감 미확인 표시 시각: 근무조 날짜 다음 날 마감 기한 시각(기본 07:00). */
    public static Instant closingDeadline(LocalDate shiftDate, LocalTime deadlineTime, ZoneId zone) {
        return shiftDate.plusDays(1).atTime(deadlineTime).atZone(zone).toInstant();
    }
}
