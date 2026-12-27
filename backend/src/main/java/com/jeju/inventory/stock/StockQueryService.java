package com.jeju.inventory.stock;

import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.document.Direction;
import com.jeju.inventory.document.DocumentAmounts;
import com.jeju.inventory.document.Vat;
import com.jeju.inventory.master.PartScope;
import com.jeju.inventory.master.VehicleRepository;
import com.jeju.inventory.resolve.MasterSnapshot;
import com.jeju.inventory.resolve.MasterSnapshotLoader;
import com.jeju.inventory.resolve.VehicleInfo;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 재고 조회(A-07). 재고는 따로 저장하지 않고 확정 문서로 계산한다(stock_view):
 * 현재고 = 기초재고 + 확정 입고 − 확정 출고 + 재고 조정. 승인 취소하면 바로 되돌아간다.
 */
@Service
@RequiredArgsConstructor
public class StockQueryService {

    private static final int HISTORY_MAX_SIZE = 200;

    /**
     * 품목 하나의 재고가 움직인 줄. 고르는 조건은 stock_view와 같아야 한다(다르면 내역의 끝 재고와 현재고가 어긋남).
     * 같은 시각에 승인된 줄은 문서·줄 순서로 세우고 재고 조정은 그 뒤에 두어, 다시 조회하거나 페이지를 넘겨도 순서와 잔량이 바뀌지 않게 한다.
     */
    private static final String MOVES = "WITH " + DocumentAmounts.AMOUNTS + """
            , moves AS (
                SELECT d.id AS document_id, d.doc_no, d.direction, d.doc_date, d.approved_at, di.line_no,
                       CAST((d.approved_at AT TIME ZONE 'Asia/Seoul') AS date) AS day,
                       v.name AS vendor_name, ve.plate_no, NULL AS reason, NULL AS adjusted_by, di.quantity, di.unit_price,
                       am.vat_included, am.written, am.supply,
                       CASE WHEN d.direction = 'IN' THEN di.quantity ELSE -di.quantity END AS signed
                FROM document_items di JOIN documents d ON d.id = di.document_id
                                       JOIN amounts am ON am.id = di.id
                                       LEFT JOIN vendors v ON v.id = d.vendor_id
                                       LEFT JOIN vehicles ve ON ve.id = d.vehicle_id
                WHERE di.part_id = :partId AND d.status = 'CONFIRMED'
                  AND di.not_part = false AND di.quantity IS NOT NULL
                UNION ALL
                SELECT NULL, NULL, NULL, NULL, a.adjusted_at, a.id,
                       CAST((a.adjusted_at AT TIME ZONE 'Asia/Seoul') AS date),
                       NULL, NULL, a.reason, u.name, a.quantity, NULL, false, NULL, NULL, a.quantity
                FROM stock_adjustments a JOIN users u ON u.id = a.adjusted_by
                WHERE a.part_id = :partId
            )
            """;

    private final JdbcClient jdbc;
    private final MasterSnapshotLoader snapshotLoader;
    private final VehicleRepository vehicleRepository;
    private final DocumentAmounts amounts;
    private final PartVendorQuery partVendors;

    /** @param lastVendorName 마지막으로 입고된 거래처. 구매 기록이 없으면 null */
    public record StockRow(Long partId, String code, String name, String kindName, String partGroup,
                           PartScope scope, String unit, BigDecimal safetyStock, BigDecimal opening,
                           BigDecimal confirmedIn, BigDecimal confirmedOut, BigDecimal adjusted, BigDecimal onHand,
                           StockStatus status,
                           String statusLabel, boolean active, String lastVendorName) {
    }

    /**
     * 부족·음수 품목 하나의 구매 정보(M-07). 정비원이 주문할 곳을 찾는 데 쓴다.
     *
     * @param unit    단가의 기준 단위
     * @param vendors 거래처별 마지막 입고, 최근 순. 기록이 없으면 빈 목록
     */
    public record AlertDetail(Long partId, String code, String name, String unit,
                              List<PartVendorQuery.VendorPurchase> vendors, List<PartVendorQuery.PartNo> partNumbers) {
    }

    /**
     * 입출고 내역 한 줄. 재고 조정이면 문서가 없어 documentId·docNo·direction이 null이고 reason·adjustedBy가 있다.
     *
     * @param approvedAt    재고에 반영된 시각(승인 시각, 재고 조정이면 조정한 시각)
     * @param quantity      입고·출고는 서류의 수량, 재고 조정은 더하거나 뺀 수량(줄었으면 음수)
     * @param unitPrice     입고만. 서류에 적힌 단가 그대로
     * @param vatIncluded   unitPrice에 부가세가 이미 들어 있는지(영수증)
     * @param amountWithVat 입고만. 이 줄의 부가세 포함 금액. 영수증은 적힌 금액 그대로
     * @param balanceAfter  이 줄까지 반영한 재고
     */
    public record HistoryEntry(Long documentId, String docNo, Direction direction, LocalDate docDate,
                               Instant approvedAt, String vendorName, String plateNo, BigDecimal quantity,
                               BigDecimal unitPrice, boolean vatIncluded, BigDecimal amountWithVat,
                               BigDecimal balanceAfter, String reason, String adjustedBy) {
    }

    /**
     * 품목 하나의 기간별 입출고 내역. 합계와 재고는 이 페이지가 아니라 기간 전체 값이다.
     *
     * @param startBalance 기간 시작 직전 재고
     * @param endBalance   기간 끝 재고
     * @param adjustedQuantity 기간 재고 조정 합계(줄었으면 음수)
     * @param inAmount     기간 입고 금액 합계, 부가세를 뺀 금액(결산의 코드별 금액과 같은 계산)
     * @param inAmountWithVat 기간 입고 금액 합계, 부가세 포함
     */
    public record StockHistory(Long partId, String code, String name, String unit, LocalDate from, LocalDate to,
                               BigDecimal startBalance, BigDecimal endBalance, BigDecimal inQuantity,
                               BigDecimal outQuantity, BigDecimal adjustedQuantity, BigDecimal inAmount,
                               BigDecimal inAmountWithVat,
                               int totalCount, int page, int size,
                               List<HistoryEntry> entries) {
    }

    /** 전체 재고. vehicleId를 주면 그 차량에 맞는 코드만(차량별 부품 찾기). */
    @Transactional(readOnly = true)
    public List<StockRow> list(Long vehicleId) {
        List<StockRow> rows = query("");
        if (vehicleId == null) {
            return rows;
        }
        var vehicle = vehicleRepository.findById(vehicleId).orElseThrow(() -> ApiException.notFound("차량"));
        VehicleInfo info = MasterSnapshotLoader.toInfo(vehicle);
        MasterSnapshot snapshot = snapshotLoader.load();
        return rows.stream()
                .filter(r -> snapshot.part(r.partId()).map(p -> p.fits(info)).orElse(false))
                .toList();
    }

    /** 재고 경고: 음수 재고·안전재고 미만(사용 중인 코드만). 안전재고보다 많이 모자란 것부터(A-10). */
    @Transactional(readOnly = true)
    public List<StockRow> alerts() {
        return query("WHERE p.active AND s.status <> 'NORMAL'").stream()
                .sorted(Comparator.comparing((StockRow r) -> r.onHand().subtract(r.safetyStock()))
                        .thenComparing(StockRow::code)).toList();
    }

    /** 부족·음수 품목의 구매 정보. 정비원에게는 부족·음수 품목만 보이므로 그 밖의 품목은 주지 않는다(R-37). */
    @Transactional(readOnly = true)
    public AlertDetail alertDetail(Long partId) {
        StockRow row = get(partId);
        if (!row.active() || row.status() == StockStatus.NORMAL) {
            throw new ApiException(HttpStatus.NOT_FOUND, "NOT_IN_ALERTS", "지금은 부족·음수 재고가 아닌 품목입니다.");
        }
        return new AlertDetail(row.partId(), row.code(), row.name(), row.unit(), partVendors.vendors(partId),
                partVendors.partNumbers(partId));
    }

    @Transactional(readOnly = true)
    public StockRow get(Long partId) {
        return query("WHERE p.id = " + partId.longValue()).stream().findFirst()
                .orElseThrow(() -> ApiException.notFound("표준코드"));
    }

    /** 품목 하나의 입출고 내역. 승인한 문서와 재고 조정만, 최근에 승인한 것부터. 승인을 취소하면 내역에서도 바로 빠진다. */
    @Transactional(readOnly = true)
    public StockHistory history(Long partId, LocalDate from, LocalDate to, int page, int size) {
        if (to.isBefore(from)) {
            throw ApiException.badRequest("INVALID_PERIOD", "기간을 확인하세요(시작일 ≤ 끝일).");
        }
        int pageNo = Math.max(0, page);
        int pageSize = Math.min(Math.max(1, size), HISTORY_MAX_SIZE);
        // 재고는 기간 밖 줄까지 더해야 나오므로, 잔량을 먼저 다 계산한 뒤에 기간과 페이지로 자른다
        List<HistoryEntry> entries = jdbc.sql(MOVES + """
                        , balanced AS (
                            SELECT m.*, (SELECT opening_stock FROM parts WHERE id = :partId)
                                       + SUM(m.signed) OVER (ORDER BY m.approved_at, m.document_id NULLS LAST, m.line_no) AS balance
                            FROM moves m
                        )
                        SELECT * FROM balanced WHERE day BETWEEN :from AND :to
                        ORDER BY approved_at DESC, document_id DESC NULLS FIRST, line_no DESC
                        LIMIT :size OFFSET :offset
                        """)
                .param("partId", partId).param("from", from).param("to", to)
                .param("vatIncludedNames", amounts.vatIncludedNames())
                .param("size", pageSize).param("offset", (long) pageNo * pageSize)
                .query((rs, i) -> {
                    String directionCode = rs.getString("direction");
                    Direction direction = directionCode == null ? null : Direction.valueOf(directionCode);
                    boolean in = direction == Direction.IN;
                    boolean vatIncluded = in && rs.getBoolean("vat_included");
                    return new HistoryEntry(rs.getObject("document_id", Long.class), rs.getString("doc_no"), direction,
                            rs.getObject("doc_date", LocalDate.class), rs.getTimestamp("approved_at").toInstant(),
                            rs.getString("vendor_name"), rs.getString("plate_no"), rs.getBigDecimal("quantity"),
                            in ? rs.getBigDecimal("unit_price") : null, vatIncluded,
                            !in ? null : vatIncluded ? rs.getBigDecimal("written") : Vat.add(rs.getBigDecimal("supply")),
                            rs.getBigDecimal("balance"), rs.getString("reason"), rs.getString("adjusted_by"));
                }).list();
        return jdbc.sql(MOVES + """
                        SELECT p.id, p.code, p.name, p.unit,
                               p.opening_stock + COALESCE(SUM(m.signed) FILTER (WHERE m.day < :from), 0) AS start_qty,
                               COALESCE(SUM(m.quantity) FILTER (WHERE m.direction = 'IN' AND m.day BETWEEN :from AND :to), 0) AS qty_in,
                               COALESCE(SUM(m.quantity) FILTER (WHERE m.direction = 'OUT' AND m.day BETWEEN :from AND :to), 0) AS qty_out,
                               COALESCE(SUM(m.signed) FILTER (WHERE m.direction IS NULL AND m.day BETWEEN :from AND :to), 0) AS qty_adjusted,
                               COALESCE(SUM(m.supply)
                                        FILTER (WHERE m.direction = 'IN' AND m.day BETWEEN :from AND :to), 0) AS in_amount,
                               COALESCE(SUM(m.supply) FILTER (WHERE m.direction = 'IN' AND NOT m.vat_included
                                                                AND m.day BETWEEN :from AND :to), 0) AS excluded_supply,
                               COALESCE(SUM(m.written) FILTER (WHERE m.direction = 'IN' AND m.vat_included
                                                                 AND m.day BETWEEN :from AND :to), 0) AS included_written,
                               COUNT(m.signed) FILTER (WHERE m.day BETWEEN :from AND :to) AS total
                        FROM parts p LEFT JOIN moves m ON true
                        WHERE p.id = :partId
                        GROUP BY p.id
                        """)
                .param("partId", partId).param("from", from).param("to", to)
                .param("vatIncludedNames", amounts.vatIncludedNames())
                .query((rs, i) -> {
                    BigDecimal start = rs.getBigDecimal("start_qty");
                    BigDecimal in = rs.getBigDecimal("qty_in");
                    BigDecimal out = rs.getBigDecimal("qty_out");
                    BigDecimal adjusted = rs.getBigDecimal("qty_adjusted");
                    return new StockHistory(rs.getLong("id"), rs.getString("code"), rs.getString("name"),
                            rs.getString("unit"), from, to, start, start.add(in).subtract(out).add(adjusted), in, out,
                            adjusted,
                            rs.getBigDecimal("in_amount"),
                            Vat.add(rs.getBigDecimal("excluded_supply")).add(rs.getBigDecimal("included_written")),
                            rs.getInt("total"), pageNo, pageSize, entries);
                }).optional().orElseThrow(() -> ApiException.notFound("표준코드"));
    }

    private List<StockRow> query(String where) {
        return jdbc.sql("WITH " + PartVendorQuery.LAST_VENDORS + """
                        SELECT p.id, p.code, p.name, k.name AS kind_name, k.part_group, p.scope, p.unit,
                               p.safety_stock, s.opening, s.confirmed_in, s.confirmed_out, s.adjusted, s.on_hand, s.status,
                               p.active, lv.vendor_name AS last_vendor_name
                        FROM stock_view s
                                 JOIN parts p ON p.id = s.part_id
                                 JOIN part_kinds k ON k.id = p.part_kind_id
                                 LEFT JOIN last_vendors lv ON lv.part_id = p.id
                        %s
                        ORDER BY CASE s.status WHEN 'NEGATIVE' THEN 0 WHEN 'SHORTAGE' THEN 1 ELSE 2 END, p.code
                        """.formatted(where))
                .param("vatIncludedNames", amounts.vatIncludedNames())
                .query((rs, i) -> {
                    StockStatus status = StockStatus.valueOf(rs.getString("status"));
                    return new StockRow(rs.getLong("id"), rs.getString("code"), rs.getString("name"),
                            rs.getString("kind_name"), rs.getString("part_group"),
                            PartScope.valueOf(rs.getString("scope")), rs.getString("unit"),
                            rs.getBigDecimal("safety_stock"), rs.getBigDecimal("opening"),
                            rs.getBigDecimal("confirmed_in"), rs.getBigDecimal("confirmed_out"),
                            rs.getBigDecimal("adjusted"), rs.getBigDecimal("on_hand"), status, status.label(), rs.getBoolean("active"),
                            rs.getString("last_vendor_name"));
                })
                .list();
    }
}
