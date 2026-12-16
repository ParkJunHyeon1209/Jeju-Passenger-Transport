package com.jeju.inventory.shift;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.common.TimeConfig;
import com.jeju.inventory.document.DocumentRepository;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import com.jeju.inventory.user.Role;
import com.jeju.inventory.user.ShiftType;
import com.jeju.inventory.user.User;
import com.jeju.inventory.user.UserRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 근무조 마감(M-03, A-06). 정비원은 근무가 끝나면 "출고 등록 다 했음" 또는 "사용 부품 없음"을 남긴다.
 * 마감과 결과 변경은 퇴근 1시간 전부터 다음 날 기한(기본 07:00)까지만 받는다.
 * 기한까지 마감이 없으면 관리팀 누락 경고에 마감 미확인으로 보인다.
 */
@Service
@RequiredArgsConstructor
public class ShiftService {

    private static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("M/d HH:mm").withZone(TimeConfig.KST);

    private final ShiftClosingRepository closingRepository;
    private final UserRepository userRepository;
    private final DocumentRepository documentRepository;
    private final SettingService settings;
    private final AuditService audit;
    private final JdbcClient jdbc;
    private final Clock clock;

    public record Counts(int outCount, int pendingMechanicCount) {
    }

    public record ClosingView(ClosingResult result, String resultLabel, int outCount, Instant closedAt,
                              Long processedBy, String note) {
        static ClosingView of(ShiftClosing c) {
            return c == null ? null : new ClosingView(c.getResult(), c.getResult().label(), c.getOutCount(),
                    c.getClosedAt(), c.getProcessedBy(), c.getNote());
        }
    }

    /**
     * 정비원 근무조 상태. can* 값은 출고·반려 건수만 본 것이고 마감 가능 시간은 들어 있지 않다
     * (화면이 받아 둔 값은 시간이 되어도 저절로 바뀌지 않으므로, 시간은 마감할 때 검사한다).
     *
     * @param openRejectedCount 처리하지 않은 반려 문서 수(근무조와 상관없이 이 정비원의 것 모두)
     * @param openRetakeCount  판독이 다시 찍으라고 했는데 처리하지 않은 문서 수(V4, 반려처럼 마감을 막는다)
     * @param canRegisteredAll "출고 등록 다 했음"을 누를 수 있는지(출고 1건 이상, 처리하지 않은 반려·다시 찍기 문서 0건)
     * @param canNoUsage       "사용 부품 없음"을 누를 수 있는지(출고 0건)
     */
    public record ShiftStatusView(LocalDate shiftDate, ShiftType shiftType, int outCount,
                                  int pendingMechanicCount, int openRejectedCount, int openRetakeCount,
                                  Instant closingDeadlineAt, ClosingView closing,
                                  boolean canRegisteredAll, boolean canNoUsage) {
    }

    public record UnclosedView(Long userId, String userName, ShiftType shiftType, LocalDate shiftDate,
                               int outCount, int pendingMechanicCount, Instant closingDeadlineAt) {
    }

    /** 정비원: 지금 근무조와 바로 전 근무조 상태. */
    @Transactional(readOnly = true)
    public List<ShiftStatusView> mechanicStatus(LoginUser me) {
        User user = mechanicWithShift(me);
        LocalDate current = currentShiftDate(user.getShiftType());
        List<ShiftStatusView> result = new ArrayList<>();
        for (LocalDate day : List.of(current, current.minusDays(1))) {
            result.add(statusOf(user, day));
        }
        return result;
    }

    @Transactional
    public ShiftStatusView close(LoginUser me, LocalDate shiftDate, ClosingResult result, String note) {
        User user = mechanicWithShift(me);
        if (result == null || result.byAdmin()) {
            throw ApiException.badRequest("INVALID_RESULT", "정비원 마감은 출고 등록 다 했음 또는 사용 부품 없음입니다.");
        }
        LocalDate current = currentShiftDate(user.getShiftType());
        if (shiftDate == null || shiftDate.isAfter(current) || shiftDate.isBefore(current.minusDays(1))) {
            throw ApiException.badRequest("INVALID_SHIFT_DATE", "지금 근무조나 바로 전 근무조만 마감할 수 있습니다.");
        }
        Instant now = Instant.now(clock);
        Instant deadline = ShiftCalculator.closingDeadline(shiftDate,
                settings.getTime(SettingKey.CLOSING_DEADLINE_TIME), TimeConfig.KST);
        // 화면도 버튼을 막지만 휴대폰 시계로 판단하므로, 기한이 지난 마감이 미확인을 덮지 않게 서버 시각으로 다시 본다
        requireClosingTime(user, shiftDate, now, deadline);
        Counts counts = counts(user.getId(), shiftDate);
        if (result == ClosingResult.REGISTERED_ALL) {
            if (counts.outCount() == 0) {
                throw ApiException.conflict("NO_OUT_DOCUMENT", "등록한 출고가 없습니다. 사용 부품 없음으로 마감하세요.");
            }
            long rejected = documentRepository.countOpenRejected(user.getId());
            if (rejected > 0) {
                throw ApiException.conflict("REJECTED_EXISTS",
                        "처리하지 않은 반려 문서가 " + rejected + "건 있습니다. 다시 촬영하거나 등록 취소한 뒤 마감하세요.");
            }
            long retake = documentRepository.countOpenRetake(user.getId());
            if (retake > 0) {
                throw ApiException.conflict("RETAKE_EXISTS",
                        "다시 찍어야 할 문서가 " + retake + "건 있습니다. 다시 촬영하거나 등록 취소한 뒤 마감하세요.");
            }
        }
        if (result == ClosingResult.NO_USAGE && counts.outCount() > 0) {
            throw ApiException.conflict("OUT_DOCUMENT_EXISTS",
                    "등록한 출고가 " + counts.outCount() + "건 있습니다. 출고 등록 다 했음으로 마감하세요.");
        }
        String cleanNote = Texts.trimToNull(note);
        // 판단 근거: 그때 출고 건수와 그때 설정의 마감 기한(나중에 설정이 바뀌어도 그때 기한을 볼 수 있게)
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("출고건수", counts.outCount());
        detail.put("마감기한", deadline.toString());
        ShiftClosing existing = closingRepository.findByUserIdAndShiftDate(user.getId(), shiftDate).orElse(null);
        if (existing == null) {
            ShiftClosing saved = closingRepository.save(new ShiftClosing(user.getId(), shiftDate,
                    user.getShiftType(), result, counts.outCount(), now, user.getId(), cleanNote));
            // 첫 마감도 수정이력에 남긴다(관리팀이 누가 언제 무엇으로 마감했는지 이력에서 보게)
            audit.entry(AuditAction.SHIFT_CLOSE, AuditTarget.SHIFT_CLOSING, saved.getId())
                    .label(user.getName() + " " + shiftDate).field("result", null, result)
                    .reason(cleanNote).detail(detail).by(user.getId()).save();
        } else if (existing.getResult() != result) {
            audit.entry(AuditAction.SHIFT_CLOSE_CHANGE, AuditTarget.SHIFT_CLOSING, existing.getId())
                    .label(user.getName() + " " + shiftDate).field("result", existing.getResult(), result)
                    .reason(cleanNote).detail(detail).by(user.getId()).save();
            existing.change(result, counts.outCount(), now, user.getId(), cleanNote);
        }
        return statusOf(user, shiftDate);
    }

    /** 관리팀: 마감 확인 시작일부터 기한이 지났는데 마감이 없는 근무조. */
    @Transactional(readOnly = true)
    public List<UnclosedView> unclosed() {
        LocalDate from = settings.getDate(SettingKey.CLOSING_CHECK_START_DATE);
        LocalTime deadlineTime = settings.getTime(SettingKey.CLOSING_DEADLINE_TIME);
        Instant now = Instant.now(clock);
        LocalDate last = currentShiftDate(ShiftType.DAY); // 기한이 지난 날만 고르므로 야간도 이 날짜까지 보면 된다
        Map<String, Counts> counts = countsSince(from);
        Map<String, ShiftClosing> closings = new HashMap<>();
        closingRepository.findByShiftDateGreaterThanEqual(from)
                .forEach(c -> closings.put(key(c.getUserId(), c.getShiftDate()), c));

        List<UnclosedView> result = new ArrayList<>();
        List<User> mechanics = userRepository.findByRoleAndActiveTrueAndShiftTypeNotNullOrderByIdAsc(Role.MECHANIC);
        for (LocalDate day = from; !day.isAfter(last); day = day.plusDays(1)) {
            Instant deadline = ShiftCalculator.closingDeadline(day, deadlineTime, TimeConfig.KST);
            if (now.isBefore(deadline)) {
                continue;
            }
            for (User m : mechanics) {
                if (LocalDate.ofInstant(m.getCreatedAt(), TimeConfig.KST).isAfter(day)
                        || closings.containsKey(key(m.getId(), day))) {
                    continue;
                }
                Counts c = counts.getOrDefault(key(m.getId(), day), new Counts(0, 0));
                result.add(new UnclosedView(m.getId(), m.getName(), m.getShiftType(), day, c.outCount(),
                        c.pendingMechanicCount(), deadline));
            }
        }
        return result;
    }

    /** 정비원 한 명의 하루. state는 마감 결과, 또는 UNCLOSED(기한 지남)·WAITING(기한 전)·NONE(확인 대상 아님). */
    public record WeekCell(LocalDate shiftDate, String state, String stateLabel, int outCount) {
    }

    public record WeekRow(Long userId, String userName, ShiftType shiftType, List<WeekCell> days) {
    }

    /** 관리팀: 정비원별 최근 7일 마감 현황(A-06, A-10). 오래된 날부터. */
    @Transactional(readOnly = true)
    public List<WeekRow> week() {
        // 표의 날짜 칸은 모두 같아야 하므로 먼저 시작하는 주간에 맞춘다. 아직 시작 전인 야간 칸은 '마감 전'으로 보인다
        LocalDate today = currentShiftDate(ShiftType.DAY);
        LocalDate from = today.minusDays(6);
        LocalDate checkFrom = settings.getDate(SettingKey.CLOSING_CHECK_START_DATE);
        LocalTime deadlineTime = settings.getTime(SettingKey.CLOSING_DEADLINE_TIME);
        Instant now = Instant.now(clock);
        Map<String, Counts> counts = countsSince(from);
        Map<String, ShiftClosing> closings = new HashMap<>();
        closingRepository.findByShiftDateGreaterThanEqual(from)
                .forEach(c -> closings.put(key(c.getUserId(), c.getShiftDate()), c));
        List<WeekRow> rows = new ArrayList<>();
        for (User m : userRepository.findByRoleAndActiveTrueAndShiftTypeNotNullOrderByIdAsc(Role.MECHANIC)) {
            LocalDate joined = LocalDate.ofInstant(m.getCreatedAt(), TimeConfig.KST);
            List<WeekCell> days = new ArrayList<>();
            for (LocalDate day = from; !day.isAfter(today); day = day.plusDays(1)) {
                int out = counts.getOrDefault(key(m.getId(), day), new Counts(0, 0)).outCount();
                ShiftClosing closing = closings.get(key(m.getId(), day));
                if (closing != null) {
                    days.add(new WeekCell(day, closing.getResult().name(), closing.getResult().label(), out));
                } else if (day.isBefore(checkFrom) || day.isBefore(joined)) {
                    days.add(new WeekCell(day, "NONE", "확인 대상 아님", out));
                } else if (now.isBefore(ShiftCalculator.closingDeadline(day, deadlineTime, TimeConfig.KST))) {
                    days.add(new WeekCell(day, "WAITING", "마감 전", out));
                } else {
                    days.add(new WeekCell(day, "UNCLOSED", "마감 미확인", out));
                }
            }
            rows.add(new WeekRow(m.getId(), m.getName(), m.getShiftType(), days));
        }
        return rows;
    }

    /** 관리팀 정리: 휴무(출고 0건일 때만) 또는 관리팀 확인. */
    @Transactional
    public UnclosedView resolve(LoginUser admin, Long userId, LocalDate shiftDate, ClosingResult result, String note) {
        if (result == null || !result.byAdmin()) {
            throw ApiException.badRequest("INVALID_RESULT", "관리팀 정리는 휴무 또는 관리팀 확인입니다.");
        }
        User user = userRepository.findById(userId).orElseThrow(() -> ApiException.notFound("사용자"));
        if (!user.isMechanic() || user.getShiftType() == null) {
            throw ApiException.badRequest("NOT_MECHANIC", "근무조가 있는 정비원만 정리할 수 있습니다.");
        }
        if (closingRepository.findByUserIdAndShiftDate(userId, shiftDate).isPresent()) {
            throw ApiException.conflict("ALREADY_CLOSED", "이미 마감한 근무조입니다.");
        }
        Counts counts = counts(userId, shiftDate);
        if (result == ClosingResult.DAY_OFF && counts.outCount() > 0) {
            throw ApiException.conflict("OUT_DOCUMENT_EXISTS",
                    "출고가 " + counts.outCount() + "건 있는 근무조는 휴무로 정리할 수 없습니다.");
        }
        Instant now = Instant.now(clock);
        ShiftClosing closing = closingRepository.save(new ShiftClosing(userId, shiftDate, user.getShiftType(),
                result, counts.outCount(), now, admin.id(), Texts.trimToNull(note)));
        Instant deadline = ShiftCalculator.closingDeadline(shiftDate,
                settings.getTime(SettingKey.CLOSING_DEADLINE_TIME), TimeConfig.KST);
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("출고건수", counts.outCount());
        detail.put("마감기한", deadline.toString());
        audit.entry(AuditAction.SHIFT_RESOLVE, AuditTarget.SHIFT_CLOSING, closing.getId())
                .label(user.getName() + " " + shiftDate).field("result", null, result)
                .reason(Texts.trimToNull(note)).detail(detail).by(admin.id()).save();
        return new UnclosedView(userId, user.getName(), user.getShiftType(), shiftDate, counts.outCount(),
                counts.pendingMechanicCount(), deadline);
    }

    /** 마감은 퇴근 1시간 전부터 마감 기한 전까지(M-03). 기한이 된 순간부터는 마감 미확인이다. */
    private void requireClosingTime(User user, LocalDate shiftDate, Instant now, Instant deadline) {
        Instant opensAt = ShiftCalculator.closingOpensAt(shiftDate, user.getShiftType(),
                settings.getTime(SettingKey.SHIFT_NIGHT_START), TimeConfig.KST);
        if (now.isBefore(opensAt)) {
            throw ApiException.conflict("CLOSING_NOT_OPEN", WHEN.format(opensAt) + "부터 마감할 수 있습니다.");
        }
        if (!now.isBefore(deadline)) {
            throw ApiException.conflict("CLOSING_DEADLINE_PASSED",
                    "마감 기한(" + WHEN.format(deadline) + ")이 지나 마감할 수 없습니다.");
        }
    }

    private LocalDate currentShiftDate(ShiftType shiftType) {
        return ShiftCalculator.shiftDate(Instant.now(clock), shiftType, settings.getTime(SettingKey.SHIFT_DAY_START),
                settings.getTime(SettingKey.SHIFT_NIGHT_START), TimeConfig.KST);
    }

    private ShiftStatusView statusOf(User user, LocalDate day) {
        Counts c = counts(user.getId(), day);
        ShiftClosing closing = closingRepository.findByUserIdAndShiftDate(user.getId(), day).orElse(null);
        Instant deadline = ShiftCalculator.closingDeadline(day, settings.getTime(SettingKey.CLOSING_DEADLINE_TIME),
                TimeConfig.KST);
        int rejected = (int) documentRepository.countOpenRejected(user.getId());
        int retake = (int) documentRepository.countOpenRetake(user.getId());
        return new ShiftStatusView(day, user.getShiftType(), c.outCount(), c.pendingMechanicCount(), rejected,
                retake, deadline, ClosingView.of(closing), c.outCount() > 0 && rejected == 0 && retake == 0,
                c.outCount() == 0);
    }

    private Counts counts(Long userId, LocalDate day) {
        return countsQuery("AND registered_by = :userId AND shift_date = :day", Map.of("userId", userId, "day", day))
                .getOrDefault(key(userId, day), new Counts(0, 0));
    }

    private Map<String, Counts> countsSince(LocalDate from) {
        return countsQuery("AND shift_date >= :day", Map.of("day", from));
    }

    /** 근무조별 출고 건수(정비원이 취소했거나 반려 뒤 처리를 마친 문서 제외)와 정비원 확인 대기 건수. */
    private Map<String, Counts> countsQuery(String where, Map<String, Object> params) {
        Map<String, Counts> result = new HashMap<>();
        var spec = jdbc.sql("""
                SELECT registered_by, shift_date,
                       COUNT(*) FILTER (WHERE status <> 'MECHANIC_CANCELLED'
                                              AND reject_resolution IS NULL) AS out_count,
                       COUNT(*) FILTER (WHERE status = 'MECHANIC_PENDING') AS pending_count
                FROM documents
                WHERE direction = 'OUT' %s
                GROUP BY registered_by, shift_date
                """.formatted(where));
        for (var e : params.entrySet()) {
            spec = spec.param(e.getKey(), e.getValue());
        }
        spec.query((rs, i) -> {
            result.put(key(rs.getLong(1), rs.getObject(2, LocalDate.class)),
                    new Counts(rs.getInt(3), rs.getInt(4)));
            return null;
        }).list();
        return result;
    }

    private User mechanicWithShift(LoginUser me) {
        User user = userRepository.findById(me.id()).orElseThrow(() -> ApiException.notFound("사용자"));
        if (!user.isMechanic() || user.getShiftType() == null) {
            throw ApiException.badRequest("NO_SHIFT", "근무조가 정해진 정비원만 마감할 수 있습니다.");
        }
        return user;
    }

    private static String key(Long userId, LocalDate day) {
        return userId + "|" + day;
    }
}
