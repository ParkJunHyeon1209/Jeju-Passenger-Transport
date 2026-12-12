package com.jeju.inventory.report;

import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.document.Direction;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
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

    public record PartRow(Long partId, String code, String name, String kindName, String unit, BigDecimal start,
                          BigDecimal in, BigDecimal out, BigDecimal end, BigDecimal inAmount) {
    }

    public record VendorRow(Long vendorId, String vendorName, int documentCount, BigDecimal amount) {
    }

    public record VehicleRow(Long vehicleId, String plateNo, String typeName, int documentCount, int lineCount,
                             BigDecimal quantity) {
    }

    public record DocRow(Long id, String docNo, Direction direction, String status, LocalDate day,
                         String vendorName, String plateNo, BigDecimal amount, Instant approvedAt) {
    }

    public record Settlement(LocalDate from, LocalDate to, String dateBasis, List<PartRow> byPart,
                             List<VendorRow> byVendor, List<VehicleRow> byVehicle, List<DocRow> documents,
                             BigDecimal totalInAmount, int unconfirmedCount, List<DocRow> unconfirmed) {
    }

    @Transactional(readOnly = true)
    public Settlement settle(LocalDate from, LocalDate to) {
        if (from == null || to == null || to.isBefore(from)) {
            throw ApiException.badRequest("INVALID_PERIOD", "기간을 확인하세요(시작일 ≤ 끝일).");
        }
        List<PartRow> byPart = jdbc.sql("""
                        WITH mv AS (
                            SELECT di.part_id,
                                   SUM(CASE WHEN d.direction = 'IN'  AND %1$s <  :from THEN di.quantity ELSE 0 END) AS in_before,
                                   SUM(CASE WHEN d.direction = 'OUT' AND %1$s <  :from THEN di.quantity ELSE 0 END) AS out_before,
                                   SUM(CASE WHEN d.direction = 'IN'  AND %1$s BETWEEN :from AND :to THEN di.quantity ELSE 0 END) AS qty_in,
                                   SUM(CASE WHEN d.direction = 'OUT' AND %1$s BETWEEN :from AND :to THEN di.quantity ELSE 0 END) AS qty_out,
                                   SUM(CASE WHEN d.direction = 'IN'  AND %1$s BETWEEN :from AND :to
                                            THEN di.quantity * COALESCE(di.unit_price, 0) ELSE 0 END) AS in_amount
                            FROM document_items di JOIN documents d ON d.id = di.document_id
                            WHERE d.status = 'CONFIRMED' AND di.not_part = false
                              AND di.part_id IS NOT NULL AND di.quantity IS NOT NULL
                            GROUP BY di.part_id
                        )
                        SELECT p.id, p.code, p.name, k.name AS kind_name, p.unit,
                               p.opening_stock + COALESCE(mv.in_before, 0) - COALESCE(mv.out_before, 0) AS start_qty,
                               COALESCE(mv.qty_in, 0) AS qty_in, COALESCE(mv.qty_out, 0) AS qty_out,
                               COALESCE(mv.in_amount, 0) AS in_amount
                        FROM parts p JOIN part_kinds k ON k.id = p.part_kind_id
                                     LEFT JOIN mv ON mv.part_id = p.id
                        ORDER BY p.code
                        """.formatted(DAY))
                .param("from", from).param("to", to)
                .query((rs, i) -> {
                    BigDecimal start = rs.getBigDecimal("start_qty");
                    BigDecimal in = rs.getBigDecimal("qty_in");
                    BigDecimal out = rs.getBigDecimal("qty_out");
                    return new PartRow(rs.getLong("id"), rs.getString("code"), rs.getString("name"),
                            rs.getString("kind_name"), rs.getString("unit"), start, in, out,
                            start.add(in).subtract(out), rs.getBigDecimal("in_amount"));
                }).list();

        List<VendorRow> byVendor = jdbc.sql("""
                        SELECT v.id, COALESCE(v.name, '(거래처 미등록)') AS name, COUNT(DISTINCT d.id) AS docs,
                               COALESCE(SUM(di.quantity * di.unit_price) FILTER (WHERE di.not_part = false), 0) AS amount
                        FROM documents d LEFT JOIN vendors v ON v.id = d.vendor_id
                                         LEFT JOIN document_items di ON di.document_id = d.id
                        WHERE d.status = 'CONFIRMED' AND d.direction = 'IN' AND %s BETWEEN :from AND :to
                        GROUP BY v.id, v.name ORDER BY amount DESC
                        """.formatted(DAY))
                .param("from", from).param("to", to)
                .query((rs, i) -> new VendorRow((Long) rs.getObject("id"), rs.getString("name"), rs.getInt("docs"),
                        rs.getBigDecimal("amount"))).list();

        List<VehicleRow> byVehicle = jdbc.sql("""
                        SELECT ve.id, ve.plate_no, vt.name AS type_name, COUNT(DISTINCT d.id) AS docs,
                               COUNT(di.id) FILTER (WHERE di.not_part = false) AS lines,
                               COALESCE(SUM(di.quantity) FILTER (WHERE di.not_part = false), 0) AS qty
                        FROM documents d JOIN vehicles ve ON ve.id = d.vehicle_id
                                         JOIN vehicle_types vt ON vt.id = ve.vehicle_type_id
                                         LEFT JOIN document_items di ON di.document_id = d.id
                        WHERE d.status = 'CONFIRMED' AND d.direction = 'OUT' AND %s BETWEEN :from AND :to
                        GROUP BY ve.id, ve.plate_no, vt.name ORDER BY ve.plate_no
                        """.formatted(DAY))
                .param("from", from).param("to", to)
                .query((rs, i) -> new VehicleRow(rs.getLong("id"), rs.getString("plate_no"),
                        rs.getString("type_name"), rs.getInt("docs"), rs.getInt("lines"), rs.getBigDecimal("qty")))
                .list();

        List<DocRow> documents = docs("d.status = 'CONFIRMED'", from, to);
        List<DocRow> unconfirmed = docs("d.status IN ('MECHANIC_PENDING', 'REVIEW_PENDING')", from, to);
        BigDecimal totalIn = byPart.stream().map(PartRow::inAmount).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new Settlement(from, to, "서류 일자(없으면 등록일)", byPart, byVendor, byVehicle, documents, totalIn,
                unconfirmed.size(), unconfirmed);
    }

    private List<DocRow> docs(String statusWhere, LocalDate from, LocalDate to) {
        return jdbc.sql("""
                        SELECT d.id, d.doc_no, d.direction, d.status, %1$s AS day, v.name AS vendor_name,
                               ve.plate_no, d.approved_at,
                               SUM(di.quantity * di.unit_price) FILTER (WHERE di.not_part = false) AS amount
                        FROM documents d LEFT JOIN vendors v ON v.id = d.vendor_id
                                         LEFT JOIN vehicles ve ON ve.id = d.vehicle_id
                                         LEFT JOIN document_items di ON di.document_id = d.id
                        WHERE %2$s AND %1$s BETWEEN :from AND :to
                        GROUP BY d.id, v.name, ve.plate_no
                        ORDER BY day, d.doc_no
                        """.formatted(DAY, statusWhere))
                .param("from", from).param("to", to)
                .query((rs, i) -> new DocRow(rs.getLong("id"), rs.getString("doc_no"),
                        Direction.valueOf(rs.getString("direction")), rs.getString("status"),
                        rs.getObject("day", LocalDate.class), rs.getString("vendor_name"), rs.getString("plate_no"),
                        rs.getBigDecimal("amount"),
                        rs.getTimestamp("approved_at") == null ? null : rs.getTimestamp("approved_at").toInstant()))
                .list();
    }
}
