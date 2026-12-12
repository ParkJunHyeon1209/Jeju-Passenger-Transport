package com.jeju.inventory.report;

import com.jeju.inventory.common.TableFiles;
import com.jeju.inventory.document.DocumentQueryService;
import com.jeju.inventory.document.DocumentViews.AuditLogView;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

/** 관리팀 첫 화면·누락 경고·정산·수정이력(A-01, A-08, A-10, A-11). */
@RestController
@RequiredArgsConstructor
public class ReportController {

    private final DashboardService dashboardService;
    private final SettlementService settlementService;
    private final SettlementExcel settlementExcel;
    private final DocumentQueryService documentQueryService;
    private final Clock clock;

    @GetMapping("/api/report/dashboard")
    public DashboardService.Dashboard dashboard() {
        return dashboardService.dashboard();
    }

    @GetMapping("/api/report/warnings")
    public DashboardService.Warnings warnings() {
        return dashboardService.warnings();
    }

    @GetMapping("/api/report/settlement")
    public SettlementService.Settlement settlement(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return settlementService.settle(from, to);
    }

    /** 결산 엑셀(7개 시트). */
    @GetMapping("/api/report/settlement/excel")
    public ResponseEntity<byte[]> settlementExcel(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        String photoBaseUrl = ServletUriComponentsBuilder.fromCurrentContextPath().path("/api/photos/").toUriString();
        return TableFiles.xlsxResponse("결산_" + from + "_" + to + ".xlsx",
                settlementExcel.create(from, to, photoBaseUrl, Instant.now(clock)));
    }

    /** 최근 수정이력 200줄(A-10). 문서별 이력은 /api/documents/{id}/audit-logs. */
    @GetMapping("/api/audit")
    public List<AuditLogView> auditLogs() {
        return documentQueryService.recentAuditLogs();
    }
}
