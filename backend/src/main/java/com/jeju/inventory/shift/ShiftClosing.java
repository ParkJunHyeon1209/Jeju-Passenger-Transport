package com.jeju.inventory.shift;

import com.jeju.inventory.user.ShiftType;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 근무조 마감 한 건(정비원 한 명 × 근무조 날짜). out_count는 마감 순간의 출고 건수(사실 기록). */
@Entity
@Table(name = "shift_closings")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ShiftClosing {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Long userId;

    private LocalDate shiftDate;

    @Enumerated(EnumType.STRING)
    private ShiftType shiftType;

    @Enumerated(EnumType.STRING)
    private ClosingResult result;

    private int outCount;

    private Instant closedAt;

    private Long processedBy;

    private String note;

    public ShiftClosing(Long userId, LocalDate shiftDate, ShiftType shiftType, ClosingResult result, int outCount,
                        Instant closedAt, Long processedBy, String note) {
        this.userId = userId;
        this.shiftDate = shiftDate;
        this.shiftType = shiftType;
        this.result = result;
        this.outCount = outCount;
        this.closedAt = closedAt;
        this.processedBy = processedBy;
        this.note = note;
    }

    public void change(ClosingResult result, int outCount, Instant closedAt, Long processedBy, String note) {
        this.result = result;
        this.outCount = outCount;
        this.closedAt = closedAt;
        this.processedBy = processedBy;
        this.note = note;
    }
}
