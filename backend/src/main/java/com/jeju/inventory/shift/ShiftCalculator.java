package com.jeju.inventory.shift;

import com.jeju.inventory.user.ShiftType;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;

/**
 * 근무조 날짜와 기한 계산(PRD 7장 다·마, M-06). 설정값을 인자로 받는 순수 계산이라 단위 시험한다.
 *
 * <p>근무조 날짜: 그 정비원의 근무조 시작 시각(기본 주간 04:30, 야간 14:00) 전에 등록한 것은 전날 근무조로 본다.
 * 야간 정비원이 새벽 2시나 다음 날 오전 10시에 등록해도 전날 야간 근무조에 들어간다.</p>
 */
public final class ShiftCalculator {

    private ShiftCalculator() {
    }

    /** 근무조가 없는 사람은 근무 시작 시각도 없으므로 주간 시작 시각으로 나눈다. */
    public static LocalDate shiftDate(Instant at, ShiftType shiftType, LocalTime dayStart, LocalTime nightStart,
                                      ZoneId zone) {
        LocalDateTime local = LocalDateTime.ofInstant(at, zone);
        LocalTime shiftStart = shiftType == ShiftType.NIGHT ? nightStart : dayStart;
        return local.toLocalTime().isBefore(shiftStart) ? local.toLocalDate().minusDays(1) : local.toLocalDate();
    }

    /** 마감 미확인 표시 시각: 근무조 날짜 다음 날 마감 기한 시각(기본 07:00). */
    public static Instant closingDeadline(LocalDate shiftDate, LocalTime deadlineTime, ZoneId zone) {
        return shiftDate.plusDays(1).atTime(deadlineTime).atZone(zone).toInstant();
    }

    /** 근무 시작 시각(기본 주간 04:30, 야간 14:00). */
    public static Instant shiftStart(LocalDate shiftDate, ShiftType shiftType, LocalTime dayStart,
                                     LocalTime nightStart, ZoneId zone) {
        return shiftDate.atTime(shiftType == ShiftType.NIGHT ? nightStart : dayStart).atZone(zone).toInstant();
    }

    /** 퇴근 시각. 주간은 야간 시작 시각(기본 14:00), 야간은 자정으로 정해져 있어 설정값이 따로 없다. */
    public static Instant shiftEnd(LocalDate shiftDate, ShiftType shiftType, LocalTime nightStart, ZoneId zone) {
        LocalDateTime off = shiftType == ShiftType.DAY
                ? shiftDate.atTime(nightStart) : shiftDate.plusDays(1).atStartOfDay();
        return off.atZone(zone).toInstant();
    }

    /** 마감할 수 있게 되는 시각: 퇴근 1시간 전(M-03). 너무 일찍 눌러 마감이 의미 없어지는 것을 막는다. */
    public static Instant closingOpensAt(LocalDate shiftDate, ShiftType shiftType, LocalTime nightStart, ZoneId zone) {
        return shiftEnd(shiftDate, shiftType, nightStart, zone).minus(Duration.ofHours(1));
    }
}
