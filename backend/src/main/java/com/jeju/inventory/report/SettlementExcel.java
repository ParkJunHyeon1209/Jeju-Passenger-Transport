package com.jeju.inventory.report;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.common.TableFiles;
import com.jeju.inventory.common.TableFiles.SheetData;
import com.jeju.inventory.common.TimeConfig;
import com.jeju.inventory.document.Direction;
import com.jeju.inventory.document.DocumentAmounts;
import com.jeju.inventory.document.DocumentStatus;
import com.jeju.inventory.document.Vat;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 결산 엑셀 7개 시트(A-11): 요약, 코드별, 거래처별, 차량별, 증빙 문서, 품목, 수정이력.
 * 화면에 보이는 결산과 같은 계산(SettlementService)을 그대로 쓴다. 파일은 서버에 남기지 않는다(R-15).
 * 금액은 부가세를 뺀 금액에 '(부가세 별도)'를 붙이고, 요약·거래처별·증빙 문서에는 부가세와 포함 금액을 따로 적는다.
 * 영수증은 적힌 금액에 부가세가 이미 들어 있으므로 10%를 또 더하지 않는다(PRD 7장 마).
 * 품목 시트는 사진과 견줘 볼 수 있게 서류에 적힌 값을 그대로 두고, 부가세가 들어 있는 값인지 옆에 적는다.
 */
@Service
@RequiredArgsConstructor
public class SettlementExcel {

    private static final String EXCLUDED = "(부가세 별도)";

    private static final DateTimeFormatter TIME =
            DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm").withZone(TimeConfig.KST);

    private final SettlementService settlementService;
    private final DocumentAmounts amounts;
    private final JdbcClient jdbc;

    /** photoBaseUrl: 사진 주소 앞부분. 사진은 로그인한 관리팀만 열 수 있다. */
    @Transactional(readOnly = true)
    public byte[] create(LocalDate from, LocalDate to, String photoBaseUrl, Instant now) {
        SettlementService.Settlement s = settlementService.settle(from, to);
        List<SheetData> sheets = new ArrayList<>();
        sheets.add(new SheetData("요약", List.of("항목", "값"), List.of(
                row("기간", from + " ~ " + to),
                row("날짜 기준", s.dateBasis()),
                row("확정 문서 수", s.documents().size()),
                row("입고 금액 합계" + EXCLUDED, s.totalInAmount()),
                row("부가세(10%)", s.totalInAmountWithVat().subtract(s.totalInAmount())),
                row("입고 금액 합계(부가세 포함)", s.totalInAmountWithVat()),
                row("확정되지 않은 문서 수(이 결산에 빠져 있음)", s.unconfirmedCount()),
                row("만든 시각", TIME.format(now)))));
        sheets.add(new SheetData("코드별", List.of("표준코드", "품명", "부품종류", "단위", "기초", "입고", "출고", "조정", "기말",
                "입고금액" + EXCLUDED), s.byPart().stream().map(p -> row(p.code(), p.name(), p.kindName(), p.unit(), p.start(),
                p.in(), p.out(), p.adjusted(), p.end(), p.inAmount())).toList()));
        sheets.add(new SheetData("거래처별", List.of("거래처", "문서 수", "입고금액" + EXCLUDED, "부가세(10%)",
                "입고금액(부가세 포함)"), s.byVendor().stream()
                .map(v -> row(v.vendorName(), v.documentCount(), v.amount(),
                        v.amountWithVat().subtract(v.amount()), v.amountWithVat()))
                .toList()));
        sheets.add(new SheetData("차량별", List.of("차량번호", "차종", "문서 수", "품목 줄 수", "수량 합계"),
                s.byVehicle().stream().map(v -> row(v.plateNo() == null ? "(차량 없음)" : v.plateNo(), v.typeName(),
                        v.documentCount(), v.lineCount(),
                        v.quantity())).toList()));
        sheets.add(documents(from, to, photoBaseUrl));
        sheets.add(items(from, to));
        sheets.add(auditLogs(from, to));
        return TableFiles.xlsx(sheets);
    }

    private SheetData documents(LocalDate from, LocalDate to, String photoBaseUrl) {
        return new SheetData("증빙 문서", List.of("문서번호", "구분", "문서종류", "상태", "서류 일자", "등록 일시", "등록자", "거래처",
                "차량번호", "금액" + EXCLUDED, "부가세(10%)", "금액(부가세 포함)", "승인 일시", "승인자",
                "사진 주소(관리팀 로그인 필요)"), jdbc.sql("""
                        WITH %2$s
                        SELECT d.doc_no, d.direction, d.doc_type, d.status, d.doc_date, d.registered_at,
                               u.name AS registered_by, v.name AS vendor, ve.plate_no, d.approved_at, a.name AS approved_by, d.photo_id,
                               am.supply, CASE WHEN am.vat_included THEN am.written END AS included_written
                        FROM documents d JOIN users u ON u.id = d.registered_by
                                         LEFT JOIN users a ON a.id = d.approved_by
                                         LEFT JOIN vendors v ON v.id = d.vendor_id
                                         LEFT JOIN vehicles ve ON ve.id = d.vehicle_id
                                         LEFT JOIN (SELECT document_id, BOOL_OR(vat_included) AS vat_included,
                                                           SUM(supply) AS supply, SUM(written) AS written
                                                    FROM amounts GROUP BY document_id) am ON am.document_id = d.id
                        WHERE d.status IN ('CONFIRMED', 'REVIEW_PENDING', 'MECHANIC_PENDING')
                          AND %1$s BETWEEN :from AND :to
                        ORDER BY %1$s, d.doc_no""".formatted(SettlementService.DAY, DocumentAmounts.AMOUNTS))
                .param("from", from).param("to", to).param("vatIncludedNames", amounts.vatIncludedNames())
                .query((rs, i) -> {
                    BigDecimal supply = rs.getBigDecimal("supply");
                    BigDecimal included = rs.getBigDecimal("included_written");
                    BigDecimal total = included != null ? included : Vat.add(supply);
                    return row(rs.getString("doc_no"), Direction.valueOf(rs.getString("direction")).label(),
                            rs.getString("doc_type"), DocumentStatus.valueOf(rs.getString("status")).label(),
                            rs.getObject("doc_date", LocalDate.class), time(rs, "registered_at"),
                            rs.getString("registered_by"), rs.getString("vendor"), rs.getString("plate_no"),
                            supply, total == null ? null : total.subtract(supply), total,
                            time(rs, "approved_at"), rs.getString("approved_by"),
                            photoBaseUrl + rs.getLong("photo_id"));
                }).list());
    }

    private SheetData items(LocalDate from, LocalDate to) {
        return new SheetData("품목", List.of("문서번호", "구분", "줄", "원문 품명", "원문 품번", "표준코드", "품명", "수량",
                "단가(서류 그대로)", "금액(서류 그대로)", "부가세", "부품 아님", "적힌 단위", "용기당 용량", "재고"), jdbc.sql("""
                        SELECT d.doc_no, d.direction, di.line_no, di.raw_name, di.raw_part_no, p.code, p.name,
                               di.quantity, di.unit_price, %3$s AS amount, di.not_part, di.raw_unit, di.container_capacity,
                               di.stock_applied,
                               %2$s AS vat_included
                        FROM document_items di JOIN documents d ON d.id = di.document_id
                                               LEFT JOIN parts p ON p.id = di.part_id
                        WHERE d.status = 'CONFIRMED' AND %1$s BETWEEN :from AND :to
                        ORDER BY %1$s, d.doc_no, di.line_no""".formatted(SettlementService.DAY,
                        DocumentAmounts.VAT_INCLUDED.formatted("d"), DocumentAmounts.WRITTEN.formatted("di")))
                .param("from", from).param("to", to).param("vatIncludedNames", amounts.vatIncludedNames())
                .query((rs, i) -> row(rs.getString("doc_no"), Direction.valueOf(rs.getString("direction")).label(),
                        rs.getInt("line_no"), rs.getString("raw_name"), rs.getString("raw_part_no"),
                        rs.getString("code"), rs.getString("name"), rs.getBigDecimal("quantity"),
                        rs.getBigDecimal("unit_price"), rs.getBigDecimal("amount"),
                        rs.getBigDecimal("unit_price") == null ? "" : rs.getBoolean("vat_included") ? "포함" : "별도",
                        rs.getBoolean("not_part") ? "부품 아님" : "", rs.getString("raw_unit"),
                        rs.getBigDecimal("container_capacity"),
                        rs.getBoolean("stock_applied") ? "" : "쓴 양 기록만")).list());
    }

    private SheetData auditLogs(LocalDate from, LocalDate to) {
        return new SheetData("수정이력", List.of("일시", "문서번호", "대상", "작업", "항목", "바꾸기 전", "바꾼 뒤", "사유",
                "처리자"), jdbc.sql("""
                        SELECT a.at, d.doc_no, a.target_label, a.action, a.field, a.before_value, a.after_value,
                               a.reason, COALESCE(u.name, '시스템') AS user_name
                        FROM audit_logs a JOIN documents d ON d.id = a.document_id
                                          LEFT JOIN users u ON u.id = a.user_id
                        WHERE %1$s BETWEEN :from AND :to
                        ORDER BY a.at, a.id""".formatted(SettlementService.DAY))
                .param("from", from).param("to", to)
                .query((rs, i) -> row(time(rs, "at"), rs.getString("doc_no"), rs.getString("target_label"),
                        AuditAction.valueOf(rs.getString("action")).label(), rs.getString("field"),
                        rs.getString("before_value"), rs.getString("after_value"), rs.getString("reason"),
                        rs.getString("user_name"))).list());
    }

    private static String time(ResultSet rs, String column) throws SQLException {
        Timestamp at = rs.getTimestamp(column);
        return at == null ? null : TIME.format(at.toInstant());
    }

    /** 빈 칸(null)도 담을 수 있는 한 줄. */
    static List<Object> row(Object... values) {
        return new ArrayList<>(Arrays.asList(values));
    }
}
