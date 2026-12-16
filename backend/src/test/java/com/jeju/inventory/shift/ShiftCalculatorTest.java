package com.jeju.inventory.shift;

import static org.assertj.core.api.Assertions.assertThat;

import com.jeju.inventory.user.ShiftType;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;

/** 근무조 날짜·기한 계산(PRD 설정: 주간 04:30 시작, 기한 다음 날 07:00). */
class ShiftCalculatorTest {

    static final ZoneId KST = ZoneId.of("Asia/Seoul");
    static final LocalTime DAY_START = LocalTime.of(4, 30);
    static final LocalTime DEADLINE = LocalTime.of(7, 0);

    @Test
    void 주간_시작_전_등록은_전날_근무조() {
        assertThat(ShiftCalculator.shiftDate(at("2026-12-10T02:00"), DAY_START, KST)).isEqualTo("2026-12-09");
        assertThat(ShiftCalculator.shiftDate(at("2026-12-10T04:29"), DAY_START, KST)).isEqualTo("2026-12-09");
        assertThat(ShiftCalculator.shiftDate(at("2026-12-10T04:30"), DAY_START, KST)).isEqualTo("2026-12-10");
        assertThat(ShiftCalculator.shiftDate(at("2026-12-10T23:59"), DAY_START, KST)).isEqualTo("2026-12-10");
    }

    @Test
    void 마감_기한은_근무조_다음_날_07시() {
        assertThat(ShiftCalculator.closingDeadline(LocalDate.parse("2026-12-10"), DEADLINE, KST))
                .isEqualTo(at("2026-12-11T07:00"));
    }

    @Test
    void 마감은_퇴근_1시간_전부터() {
        LocalDate day = LocalDate.parse("2026-12-10");
        LocalTime nightStart = LocalTime.of(14, 0);
        assertThat(ShiftCalculator.closingOpensAt(day, ShiftType.DAY, nightStart, KST))
                .isEqualTo(at("2026-12-10T13:00"));
        assertThat(ShiftCalculator.closingOpensAt(day, ShiftType.NIGHT, nightStart, KST))
                .isEqualTo(at("2026-12-10T23:00"));
        // 주간 퇴근은 설정(야간 시작 시각)을 따른다
        assertThat(ShiftCalculator.closingOpensAt(day, ShiftType.DAY, LocalTime.of(15, 30), KST))
                .isEqualTo(at("2026-12-10T14:30"));
    }

    private static java.time.Instant at(String local) {
        return LocalDateTime.parse(local).atZone(KST).toInstant();
    }
}
