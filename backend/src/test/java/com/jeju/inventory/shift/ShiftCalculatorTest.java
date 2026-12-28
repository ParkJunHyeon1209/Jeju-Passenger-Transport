package com.jeju.inventory.shift;

import static org.assertj.core.api.Assertions.assertThat;

import com.jeju.inventory.user.ShiftType;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;

/** 근무조 날짜·기한 계산(PRD 설정: 주간 04:30·야간 14:00 시작, 기한 다음 날 07:00). */
class ShiftCalculatorTest {

    static final ZoneId KST = ZoneId.of("Asia/Seoul");
    static final LocalTime DAY_START = LocalTime.of(4, 30);
    static final LocalTime NIGHT_START = LocalTime.of(14, 0);
    static final LocalTime DEADLINE = LocalTime.of(7, 0);

    @Test
    void 주간_시작_전_등록은_전날_근무조() {
        assertThat(shiftDate("2026-12-10T02:00", ShiftType.DAY)).isEqualTo("2026-12-09");
        assertThat(shiftDate("2026-12-10T04:29", ShiftType.DAY)).isEqualTo("2026-12-09");
        assertThat(shiftDate("2026-12-10T04:30", ShiftType.DAY)).isEqualTo("2026-12-10");
        assertThat(shiftDate("2026-12-10T23:59", ShiftType.DAY)).isEqualTo("2026-12-10");
    }

    @Test
    void 야간은_14시_전_등록이_전날_근무조() {
        assertThat(shiftDate("2026-12-10T02:00", ShiftType.NIGHT)).isEqualTo("2026-12-09");
        assertThat(shiftDate("2026-12-10T04:30", ShiftType.NIGHT)).isEqualTo("2026-12-09");
        assertThat(shiftDate("2026-12-10T10:00", ShiftType.NIGHT)).isEqualTo("2026-12-09");
        assertThat(shiftDate("2026-12-10T13:59", ShiftType.NIGHT)).isEqualTo("2026-12-09");
        assertThat(shiftDate("2026-12-10T14:00", ShiftType.NIGHT)).isEqualTo("2026-12-10");
        assertThat(shiftDate("2026-12-10T23:59", ShiftType.NIGHT)).isEqualTo("2026-12-10");
    }

    @Test
    void 근무조가_없으면_주간_시작_시각으로_나눈다() {
        assertThat(shiftDate("2026-12-10T04:29", null)).isEqualTo("2026-12-09");
        assertThat(shiftDate("2026-12-10T10:00", null)).isEqualTo("2026-12-10");
    }

    @Test
    void 마감_기한은_근무조_다음_날_07시() {
        assertThat(ShiftCalculator.closingDeadline(LocalDate.parse("2026-12-10"), DEADLINE, KST))
                .isEqualTo(at("2026-12-11T07:00"));
    }

    @Test
    void 마감은_퇴근_1시간_전부터() {
        LocalDate day = LocalDate.parse("2026-12-10");
        assertThat(ShiftCalculator.closingOpensAt(day, ShiftType.DAY, NIGHT_START, KST))
                .isEqualTo(at("2026-12-10T13:00"));
        assertThat(ShiftCalculator.closingOpensAt(day, ShiftType.NIGHT, NIGHT_START, KST))
                .isEqualTo(at("2026-12-10T23:00"));
        // 주간 퇴근은 설정(야간 시작 시각)을 따른다
        assertThat(ShiftCalculator.closingOpensAt(day, ShiftType.DAY, LocalTime.of(15, 30), KST))
                .isEqualTo(at("2026-12-10T14:30"));
    }

    @Test
    void 근무_시작과_퇴근은_설정을_따르고_야간_퇴근은_자정() {
        LocalDate day = LocalDate.parse("2026-12-31");
        LocalTime dayStart = LocalTime.of(5, 0);
        LocalTime nightStart = LocalTime.of(15, 30);
        assertThat(ShiftCalculator.shiftStart(day, ShiftType.DAY, dayStart, nightStart, KST))
                .isEqualTo(at("2026-12-31T05:00"));
        assertThat(ShiftCalculator.shiftEnd(day, ShiftType.DAY, nightStart, KST)).isEqualTo(at("2026-12-31T15:30"));
        assertThat(ShiftCalculator.shiftStart(day, ShiftType.NIGHT, dayStart, nightStart, KST))
                .isEqualTo(at("2026-12-31T15:30"));
        assertThat(ShiftCalculator.shiftEnd(day, ShiftType.NIGHT, nightStart, KST)).isEqualTo(at("2027-01-01T00:00"));
    }

    private static LocalDate shiftDate(String local, ShiftType shiftType) {
        return ShiftCalculator.shiftDate(at(local), shiftType, DAY_START, NIGHT_START, KST);
    }

    private static java.time.Instant at(String local) {
        return LocalDateTime.parse(local).atZone(KST).toInstant();
    }
}
