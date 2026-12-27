package com.jeju.inventory.report;

import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.document.Direction;
import com.jeju.inventory.document.DocumentAmounts;
import com.jeju.inventory.document.Vat;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.function.Function;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 기간 정산(A-08). 확정 문서만 센다. 날짜는 서류 일자, 없으면 등록일(Asia/Seoul)로 본다.
 * 기간 안에 확정되지 않은 문서가 있으면 함께 알려 준다(정산 숫자가 바뀔 수 있다는 뜻).
 */
@Service
@RequiredArgsConstructor
public class SettlementService {

    static final String DAY = "COALESCE(d.doc_date, CAST((d.registered_at AT TIME ZONE 'Asia/Seoul') AS date))";

    private final JdbcClient jdbc;
    private final DocumentAmounts amounts;

    /** adjusted: 기간 재고 조정 합계(줄었으면 음수). 서류가 없어 조정한 날로 센다. inAmount: 부가세를 뺀 금액, inAmountWithVat: 부가세 포함 금액. */
    public record PartRow(Long partId, String code, String name, String kindName, String unit, BigDecimal start,
                          BigDecimal in, BigDecimal out, BigDecimal adjusted, BigDecimal end, BigDecimal inAmount,
                          BigDecimal inAmountWithVat) {
    }

    /** amount: 부가세를 뺀 금액, amountWithVat: 부가세 포함 금액. */
    public record VendorRow(Long vendorId, String vendorName, int documentCount, BigDecimal amount,
                            BigDecimal amountWithVat) {
    }

    public record VehicleRow(Long vehicleId, String plateNo, String typeName, int documentCount, int lineCount,
                             BigDecimal quantity) {
    }

    /** vatIncluded: 서류에 적힌 금액에 부가세가 이미 들어 있는지(영수증). */
    public record DocRow(Long id, String docNo, Direction direction, String status, LocalDate day,
                         String vendorName, String plateNo, BigDecimal amount, BigDecimal amountWithVat,
                         boolean vatIncluded, Instant approvedAt) {
    }

    /** 기간 안 재고 조정 한 건(입출고 대장). day: 조정한 날(Asia/Seoul), quantity: 줄었으면 음수. */
    public record AdjustmentRow(Long id, LocalDate day, String partCode, String partName, String unit,
                                BigDecimal quantity, String reason, String adjustedBy) {
    }

    public record Settlement(LocalDate from, LocalDate to, String dateBasis, List<PartRow> byPart,
                             List<VendorRow> byVendor, List<VehicleRow> byVehicle, List<DocRow> documents,
                             BigDecimal totalInAmount, BigDecimal totalInAmountWithVat, int unconfirmedCount,
                             List<DocRow> unconfirmed, List<AdjustmentRow> adjustments) {
    }

    @Transactional(readOnly = true)
    public Settlement settle(LocalDate from, LocalDate to) {
        if (from == null || to == null || to.isBefore(from)) {
            throw ApiException.badRequest("INVALID_PERIOD", "기간을 확인하세요(시작일 ≤ 끝일).");
        }
        String vatIncludedNames = amounts.vatIncludedNames();
        List<PartRow> byPart = jdbc.sql("""
                        WITH %2$s, mv AS (
                            SELECT di.part_id,
                                   SUM(CASE WHEN d.direction = 'IN'  AND %1$s <  :from THEN di.quantity ELSE 0 END) AS in_before,
                                   SUM(CASE WHEN d.direction = 'OUT' AND %1$s <  :from THEN di.quantity ELSE 0 END) AS out_before,
                                   SUM(CASE WHEN d.direction = 'IN'  AND %1$s BETWEEN :from AND :to THEN di.quantity ELSE 0 END) AS qty_in,
                                   SUM(CASE WHEN d.direction = 'OUT' AND %1$s BETWEEN :from AND :to THEN di.quantity ELSE 0 END) AS qty_out,
                                   SUM(CASE WHEN d.direction = 'IN'  AND %1$s BETWEEN :from AND :to
                                            THEN COALESCE(am.supply, 0) ELSE 0 END) AS in_amount,
                                   SUM(CASE WHEN d.direction = 'IN'  AND %1$s BETWEEN :from AND :to AND NOT am.vat_included
                                            THEN COALESCE(am.supply, 0) ELSE 0 END) AS excluded_supply,
                                   SUM(CASE WHEN d.direction = 'IN'  AND %1$s BETWEEN :from AND :to AND am.vat_included
                                            THEN COALESCE(am.written, 0) ELSE 0 END) AS included_written
                            FROM document_items di JOIN documents d ON d.id = di.document_id
                                                   JOIN amounts am ON am.id = di.id
                            WHERE d.status = 'CONFIRMED' AND di.not_part = false
                              AND di.part_id IS NOT NULL AND di.quantity IS NOT NULL
                            GROUP BY di.part_id
                        ), adj AS (
                            SELECT part_id, SUM(quantity) FILTER (WHERE day < :from) AS before,
                                   SUM(quantity) FILTER (WHERE day BETWEEN :from AND :to) AS during
                            FROM (SELECT part_id, quantity,
                                         CAST((adjusted_at AT TIME ZONE 'Asia/Seoul') AS date) AS day
                                  FROM stock_adjustments) a
                            GROUP BY part_id
                        )
                        SELECT p.id, p.code, p.name, k.name AS kind_name, p.unit,
                               p.opening_stock + COALESCE(mv.in_before, 0) - COALESCE(mv.out_before, 0)
                                   + COALESCE(adj.before, 0) AS start_qty,
                               COALESCE(mv.qty_in, 0) AS qty_in, COALESCE(mv.qty_out, 0) AS qty_out,
                               COALESCE(adj.during, 0) AS adjusted,
                               COALESCE(mv.in_amount, 0) AS in_amount,
                               COALESCE(mv.excluded_supply, 0) AS excluded_supply,
                               COALESCE(mv.included_written, 0) AS included_written
                        FROM parts p JOIN part_kinds k ON k.id = p.part_kind_id
                                     LEFT JOIN mv ON mv.part_id = p.id
                                     LEFT JOIN adj ON adj.part_id = p.id
                        ORDER BY p.code
                        """.formatted(DAY, DocumentAmounts.AMOUNTS))
                .param("from", from).param("to", to).param("vatIncludedNames", vatIncludedNames)
                .query((rs, i) -> {
                    BigDecimal start = rs.getBigDecimal("start_qty");
                    BigDecimal in = rs.getBigDecimal("qty_in");
                    BigDecimal out = rs.getBigDecimal("qty_out");
                    BigDecimal adjusted = rs.getBigDecimal("adjusted");
                    return new PartRow(rs.getLong("id"), rs.getString("code"), rs.getString("name"),
                            rs.getString("kind_name"), rs.getString("unit"), start, in, out, adjusted,
                            start.add(in).subtract(out).add(adjusted), rs.getBigDecimal("in_amount"),
                            Vat.add(rs.getBigDecimal("excluded_supply")).add(rs.getBigDecimal("included_written")));
                }).list();

        List<VendorRow> byVendor = jdbc.sql("""
                        WITH %2$s
                        SELECT v.id, COALESCE(v.name, '(거래처 미등록)') AS name, COUNT(DISTINCT d.id) AS docs,
                               COALESCE(SUM(am.supply), 0) AS amount,
                               COALESCE(SUM(am.supply) FILTER (WHERE NOT am.vat_included), 0) AS excluded_supply,
                               COALESCE(SUM(am.written) FILTER (WHERE am.vat_included), 0) AS included_written
                        FROM documents d LEFT JOIN vendors v ON v.id = d.vendor_id
                                         LEFT JOIN amounts am ON am.document_id = d.id
                        WHERE d.status = 'CONFIRMED' AND d.direction = 'IN' AND %1$s BETWEEN :from AND :to
                        GROUP BY v.id, v.name ORDER BY amount DESC
                        """.formatted(DAY, DocumentAmounts.AMOUNTS))
                .param("from", from).param("to", to).param("vatIncludedNames", vatIncludedNames)
                .query((rs, i) -> new VendorRow((Long) rs.getObject("id"), rs.getString("name"), rs.getInt("docs"),
                        rs.getBigDecimal("amount"),
                        Vat.add(rs.getBigDecimal("excluded_supply")).add(rs.getBigDecimal("included_written"))))
                .list();

        List<VehicleRow> byVehicle = jdbc.sql("""
                        SELECT ve.id, ve.plate_no, vt.name AS type_name, COUNT(DISTINCT d.id) AS docs,
                               COUNT(di.id) FILTER (WHERE di.not_part = false) AS lines,
                               COALESCE(SUM(di.quantity) FILTER (WHERE di.not_part = false), 0) AS qty
                        FROM documents d LEFT JOIN vehicles ve ON ve.id = d.vehicle_id
                                         LEFT JOIN vehicle_types vt ON vt.id = ve.vehicle_type_id
                                         LEFT JOIN document_items di ON di.document_id = d.id
                        WHERE d.status = 'CONFIRMED' AND d.direction = 'OUT' AND %s BETWEEN :from AND :to
                        GROUP BY ve.id, ve.plate_no, vt.name ORDER BY ve.plate_no
                        """.formatted(DAY))
                .param("from", from).param("to", to)
                // 차량 없이 승인된 공용소모품 출고도 빠지지 않게 차량 없는 행(차량 id·번호 null) 하나로 모은다(2026-12-21)
                .query((rs, i) -> new VehicleRow((Long) rs.getObject("id"), rs.getString("plate_no"),
                        rs.getString("type_name"), rs.getInt("docs"), rs.getInt("lines"), rs.getBigDecimal("qty")))
                .list();

        List<DocRow> documents = docs("d.status = 'CONFIRMED'", from, to);
        List<DocRow> unconfirmed = docs("d.status IN ('MECHANIC_PENDING', 'REVIEW_PENDING')", from, to);
        BigDecimal totalIn = byPart.stream().map(PartRow::inAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        // 거래명세서는 합계에 부가세를 한 번 더하고(문서마다 버린 1원 미만이 쌓이지 않게), 영수증은 적힌 금액을 그대로 더한다
        BigDecimal includedSupply = sumIncluded(documents, DocRow::amount);
        BigDecimal totalWithVat = Vat.add(totalIn.subtract(includedSupply))
                .add(sumIncluded(documents, DocRow::amountWithVat));
        return new Settlement(from, to, "서류 일자(없으면 등록일)", byPart, byVendor, byVehicle, documents, totalIn,
                totalWithVat,
                unconfirmed.size(), unconfirmed, adjustments(from, to));
    }

    private List<AdjustmentRow> adjustments(LocalDate from, LocalDate to) {
        return jdbc.sql("""
                        SELECT a.id, CAST((a.adjusted_at AT TIME ZONE 'Asia/Seoul') AS date) AS day, p.code, p.name,
                               p.unit, a.quantity, a.reason, u.name AS adjusted_by
                        FROM stock_adjustments a JOIN parts p ON p.id = a.part_id
                                                 JOIN users u ON u.id = a.adjusted_by
                        WHERE CAST((a.adjusted_at AT TIME ZONE 'Asia/Seoul') AS date) BETWEEN :from AND :to
                        ORDER BY a.adjusted_at, a.id
                        """)
                .param("from", from).param("to", to)
                .query((rs, i) -> new AdjustmentRow(rs.getLong("id"), rs.getObject("day", LocalDate.class),
                        rs.getString("code"), rs.getString("name"), rs.getString("unit"),
                        rs.getBigDecimal("quantity"), rs.getString("reason"), rs.getString("adjusted_by")))
                .list();
    }

    private List<DocRow> docs(String statusWhere, LocalDate from, LocalDate to) {
        return jdbc.sql("""
                        WITH %3$s
                        SELECT d.id, d.doc_no, d.direction, d.status, %1$s AS day, v.name AS vendor_name,
                               ve.plate_no, d.approved_at,
                               SUM(am.supply) AS amount, SUM(am.written) AS written,
                               COALESCE(BOOL_OR(am.vat_included), false) AS vat_included
                        FROM documents d LEFT JOIN vendors v ON v.id = d.vendor_id
                                         LEFT JOIN vehicles ve ON ve.id = d.vehicle_id
                                         LEFT JOIN amounts am ON am.document_id = d.id
                        WHERE %2$s AND %1$s BETWEEN :from AND :to
                        GROUP BY d.id, v.name, ve.plate_no
                        ORDER BY day, d.doc_no
                        """.formatted(DAY, statusWhere, DocumentAmounts.AMOUNTS))
                .param("from", from).param("to", to).param("vatIncludedNames", amounts.vatIncludedNames())
                .query((rs, i) -> new DocRow(rs.getLong("id"), rs.getString("doc_no"),
                        Direction.valueOf(rs.getString("direction")), rs.getString("status"),
                        rs.getObject("day", LocalDate.class), rs.getString("vendor_name"), rs.getString("plate_no"),
                        rs.getBigDecimal("amount"),
                        rs.getBoolean("vat_included") ? rs.getBigDecimal("written")
                                : Vat.add(rs.getBigDecimal("amount")),
                        rs.getBoolean("vat_included"),
                        rs.getTimestamp("approved_at") == null ? null : rs.getTimestamp("approved_at").toInstant()))
                .list();
    }

    private static BigDecimal sumIncluded(List<DocRow> documents, Function<DocRow, BigDecimal> amount) {
        return documents.stream().filter(d -> d.direction() == Direction.IN && d.vatIncluded()).map(amount)
                .filter(Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add);
    }
}
