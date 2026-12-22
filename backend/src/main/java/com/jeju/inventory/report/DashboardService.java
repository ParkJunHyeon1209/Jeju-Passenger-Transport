package com.jeju.inventory.report;

import com.jeju.inventory.common.LabeledCode;
import com.jeju.inventory.common.TimeConfig;
import com.jeju.inventory.document.Direction;
import com.jeju.inventory.document.DocumentAmounts;
import com.jeju.inventory.document.DocumentQueryService;
import com.jeju.inventory.document.DocumentQueryService.AdminListFilter;
import com.jeju.inventory.document.DocumentStatus;
import com.jeju.inventory.document.DocumentViews.DocumentSummary;
import com.jeju.inventory.document.ReadStatus;
import com.jeju.inventory.document.Vat;
import com.jeju.inventory.reading.JobStatus;
import com.jeju.inventory.reading.ReadingJobRepository;
import com.jeju.inventory.shift.ShiftService;
import com.jeju.inventory.stock.StockQueryService;
import com.jeju.inventory.stock.StockStatus;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 관리팀 첫 화면(A-10) 숫자와 누락 경고(A-06). 할 일 목록이 아니라 지금 상태의 숫자·목록이다. */
@Service
@RequiredArgsConstructor
public class DashboardService {

    private static final int TREND_DAYS = 7;
    private static final int MAX_OPEN = 500;

    private final DocumentQueryService documents;
    private final DocumentAmounts amounts;
    private final ShiftService shiftService;
    private final StockQueryService stockQueryService;
    private final ReadingJobRepository readingJobRepository;
    private final JdbcClient jdbc;
    private final Clock clock;

    /**
     * 오늘(Asia/Seoul) 한 일. 입고 금액은 오늘 승인한 입고 문서의 금액(부품 아님 줄 제외)이고 결산과 같은 계산이다.
     *
     * @param inAmount        부가세를 뺀 금액
     * @param inAmountWithVat 부가세 포함 금액
     */
    public record Today(LocalDate date, int approved, int rejected, BigDecimal inAmount,
                        BigDecimal inAmountWithVat, int registeredIn, int registeredOut) {
    }

    public record TrendDay(LocalDate date, int in, int out) {
    }

    /**
     * @param openRejected 반려했는데 정비원이 아직 다시 찍지도 취소하지도 않은 문서
     */
    public record Dashboard(Today today, int reviewPending, int reviewApprovable, int reviewBlocked,
                            int autoForwarded, int readFailed, int mechanicPending, int openRejected,
                            int unclosedShifts, int checkDocuments, int stockNegative, int stockShortage,
                            long readingJobsWaiting, List<TrendDay> trend, List<ShiftService.WeekRow> week,
                            List<StockQueryService.StockRow> stockAlerts) {
    }

    /** 확인이 필요한 까닭(A-06). */
    public enum CheckReason implements LabeledCode {
        NOT_READ("판독 전"),
        NO_ITEMS("판독 결과 없음"),
        READ_FAILED("판독 실패"),
        VEHICLE_UNKNOWN("차량 미확인");

        private final String label;

        CheckReason(String label) {
            this.label = label;
        }

        @Override
        public String label() {
            return label;
        }
    }

    public record CheckDocument(CheckReason reason, String reasonLabel, DocumentSummary document) {
    }

    public record Warnings(List<ShiftService.UnclosedView> unclosedShifts, List<CheckDocument> documents,
                           List<StockQueryService.StockRow> stockAlerts, List<ShiftService.WeekRow> week) {
    }

    @Transactional(readOnly = true)
    public Dashboard dashboard() {
        List<DocumentSummary> open = open();
        List<DocumentSummary> review = open.stream().filter(d -> d.status() == DocumentStatus.REVIEW_PENDING).toList();
        var alerts = stockQueryService.alerts();
        int approvable = (int) review.stream().filter(DocumentSummary::canApprove).count();
        return new Dashboard(today(), review.size(), approvable, review.size() - approvable,
                (int) review.stream().filter(DocumentSummary::autoForwarded).count(),
                (int) open.stream().filter(d -> d.readStatus() == ReadStatus.FAILED).count(),
                open.size() - review.size(), openRejected(), shiftService.unclosed().size(),
                checkDocuments(open).size(),
                (int) alerts.stream().filter(a -> a.status() == StockStatus.NEGATIVE).count(),
                (int) alerts.stream().filter(a -> a.status() == StockStatus.SHORTAGE).count(),
                readingJobRepository.countByStatusIn(EnumSet.of(JobStatus.PENDING, JobStatus.RUNNING)),
                trend(), shiftService.week(), alerts);
    }

    @Transactional(readOnly = true)
    public Warnings warnings() {
        return new Warnings(shiftService.unclosed(), checkDocuments(open()), stockQueryService.alerts(),
                shiftService.week());
    }

    private List<DocumentSummary> open() {
        return documents.adminList(new AdminListFilter(
                EnumSet.of(DocumentStatus.REVIEW_PENDING, DocumentStatus.MECHANIC_PENDING), null, null, null, null),
                MAX_OPEN);
    }

    private static List<CheckDocument> checkDocuments(List<DocumentSummary> open) {
        List<CheckDocument> result = new ArrayList<>();
        for (DocumentSummary d : open) {
            CheckReason reason = switch (d.readStatus()) {
                case WAITING, READING -> CheckReason.NOT_READ;
                case FAILED -> CheckReason.READ_FAILED;
                // 차량 없는 출고라도 줄이 모두 공통 부품으로 정해져 승인할 수 있으면 공용소모품 출고라 확인할 것이 없다(2026-12-21)
                case DONE -> d.itemCount() == 0 ? CheckReason.NO_ITEMS
                        : d.direction() == Direction.OUT && d.plateNo() == null && !d.canApprove()
                        ? CheckReason.VEHICLE_UNKNOWN : null;
            };
            if (reason != null) {
                result.add(new CheckDocument(reason, reason.label(), d));
            }
        }
        return result;
    }

    private Today today() {
        LocalDate day = LocalDate.ofInstant(clock.instant(), TimeConfig.KST);
        Timestamp from = Timestamp.from(day.atStartOfDay(TimeConfig.KST).toInstant());
        Timestamp to = Timestamp.from(day.plusDays(1).atStartOfDay(TimeConfig.KST).toInstant());
        return jdbc.sql("""
                        WITH %s, today_in AS (
                            SELECT COALESCE(SUM(am.supply), 0) AS supply,
                                   COALESCE(SUM(am.supply) FILTER (WHERE NOT am.vat_included), 0) AS excluded_supply,
                                   COALESCE(SUM(am.written) FILTER (WHERE am.vat_included), 0) AS included_written
                            FROM amounts am JOIN documents x ON x.id = am.document_id
                            WHERE x.status = 'CONFIRMED' AND x.direction = 'IN'
                              AND x.approved_at >= :from AND x.approved_at < :to
                        )
                        SELECT COUNT(*) FILTER (WHERE status = 'CONFIRMED' AND approved_at >= :from AND approved_at < :to) AS approved,
                               COUNT(*) FILTER (WHERE rejected_at >= :from AND rejected_at < :to) AS rejected,
                               COUNT(*) FILTER (WHERE direction = 'IN' AND registered_at >= :from AND registered_at < :to) AS reg_in,
                               COUNT(*) FILTER (WHERE direction = 'OUT' AND registered_at >= :from AND registered_at < :to) AS reg_out,
                               (SELECT supply FROM today_in) AS in_amount,
                               (SELECT excluded_supply FROM today_in) AS excluded_supply,
                               (SELECT included_written FROM today_in) AS included_written
                        FROM documents""".formatted(DocumentAmounts.AMOUNTS))
                .param("from", from).param("to", to).param("vatIncludedNames", amounts.vatIncludedNames())
                .query((rs, i) -> new Today(day, rs.getInt("approved"), rs.getInt("rejected"),
                        rs.getBigDecimal("in_amount"),
                        Vat.add(rs.getBigDecimal("excluded_supply")).add(rs.getBigDecimal("included_written")),
                        rs.getInt("reg_in"), rs.getInt("reg_out"))).single();
    }

    private int openRejected() {
        return jdbc.sql("SELECT COUNT(*) FROM documents WHERE status = 'REJECTED' AND reject_resolution IS NULL")
                .query(Integer.class).single();
    }

    /** 최근 7일 등록 수. 등록이 없던 날도 0으로 채워 넣는다. */
    private List<TrendDay> trend() {
        LocalDate today = LocalDate.ofInstant(clock.instant(), TimeConfig.KST);
        return jdbc.sql("""
                        SELECT CAST(g.day AS date) AS day, COUNT(d.id) FILTER (WHERE d.direction = 'IN') AS cnt_in,
                               COUNT(d.id) FILTER (WHERE d.direction = 'OUT') AS cnt_out
                        FROM generate_series(CAST(:from AS timestamp), CAST(:to AS timestamp), interval '1 day') AS g(day)
                             LEFT JOIN documents d
                                    ON CAST(d.registered_at AT TIME ZONE 'Asia/Seoul' AS date) = CAST(g.day AS date)
                        GROUP BY g.day ORDER BY g.day""")
                .param("from", today.minusDays(TREND_DAYS - 1)).param("to", today)
                .query((rs, i) -> new TrendDay(rs.getObject("day", LocalDate.class), rs.getInt("cnt_in"),
                        rs.getInt("cnt_out"))).list();
    }
}
