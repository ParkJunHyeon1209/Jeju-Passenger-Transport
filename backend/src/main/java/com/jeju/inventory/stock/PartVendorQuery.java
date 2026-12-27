package com.jeju.inventory.stock;

import com.jeju.inventory.document.DocumentAmounts;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * 부품을 어느 거래처에서 사 왔는지(M-07). 확정한 입고 문서와 앱을 쓰기 전 기록(part_vendors)을 합쳐 매번 계산한다.
 * 따로 저장하지 않으므로 승인을 취소하면 바로 빠진다. 거래처가 정해지지 않은 입고는 셀 수 없어 뺀다.
 */
@Component
@RequiredArgsConstructor
public class PartVendorQuery {

    /** 최근 순. 같은 날이면 나중에 승인한 문서가 먼저, 초기 기록은 그 뒤 */
    private static final String LATEST = "in_date DESC, approved_at DESC NULLS LAST, item_id DESC NULLS LAST, vendor_id";

    /**
     * 부품·거래처별 구매 기록. 일자는 서류 일자, 없으면 등록일(결산과 같음).
     * 단가는 직전단가(ReferencePriceQuery)와 같이 부가세를 뺀 값이다. :vatIncludedNames가 필요하다.
     */
    private static final String PURCHASES = """
            purchases AS (
                SELECT di.part_id, d.vendor_id, d.approved_at, di.id AS item_id,
                       COALESCE(d.doc_date, CAST((d.registered_at AT TIME ZONE 'Asia/Seoul') AS date)) AS in_date,
                       CASE WHEN %s THEN di.unit_price - FLOOR(di.unit_price / 11) ELSE di.unit_price END AS price
                FROM document_items di JOIN documents d ON d.id = di.document_id
                WHERE d.status = 'CONFIRMED' AND d.direction = 'IN' AND d.vendor_id IS NOT NULL
                  AND di.not_part = false AND di.part_id IS NOT NULL AND di.quantity IS NOT NULL
                UNION ALL
                SELECT part_id, vendor_id, NULL, NULL, last_in_date, last_unit_price FROM part_vendors
            )""".formatted(DocumentAmounts.VAT_INCLUDED.formatted("d"));

    /** 부품마다 마지막으로 입고된 거래처 한 곳: last_vendors(part_id, vendor_name) */
    static final String LAST_VENDORS = PURCHASES + """
            , last_vendors AS (
                SELECT DISTINCT ON (p.part_id) p.part_id, v.name AS vendor_name
                FROM purchases p JOIN vendors v ON v.id = p.vendor_id
                ORDER BY p.part_id, %s
            )""".formatted(LATEST);

    /**
     * @param lastInDate    마지막 입고일(서류 일자)
     * @param lastUnitPrice 마지막으로 적힌 단가. 부가세를 뺀 값, 부품 단위당. 단가 기록이 없으면 null
     */
    public record VendorPurchase(String vendorName, LocalDate lastInDate, BigDecimal lastUnitPrice) {
    }

    /** @param vendorName 그 거래처에서만 쓰는 품번이면 거래처 이름, 아니면 null */
    public record PartNo(String partNo, String vendorName) {
    }

    private final JdbcClient jdbc;
    private final DocumentAmounts amounts;

    /** 거래처별 마지막 입고, 최근 순 */
    public List<VendorPurchase> vendors(Long partId) {
        return jdbc.sql("WITH " + PURCHASES + """
                        , ranked AS (
                            SELECT p.*, ROW_NUMBER() OVER (PARTITION BY vendor_id ORDER BY %1$s) AS rn,
                                   FIRST_VALUE(price) OVER (PARTITION BY vendor_id
                                                            ORDER BY (price IS NULL), %1$s) AS last_price
                            FROM purchases p WHERE part_id = :partId
                        )
                        SELECT v.name, r.in_date, r.last_price
                        FROM ranked r JOIN vendors v ON v.id = r.vendor_id
                        WHERE r.rn = 1
                        ORDER BY %1$s
                        """.formatted(LATEST))
                .param("partId", partId).param("vatIncludedNames", amounts.vatIncludedNames())
                .query((rs, i) -> new VendorPurchase(rs.getString("name"), rs.getObject("in_date", LocalDate.class),
                        rs.getBigDecimal("last_price")))
                .list();
    }

    public List<PartNo> partNumbers(Long partId) {
        return jdbc.sql("""
                        SELECT n.part_no, v.name FROM part_numbers n LEFT JOIN vendors v ON v.id = n.vendor_id
                        WHERE n.part_id = :partId ORDER BY n.id
                        """)
                .param("partId", partId)
                .query((rs, i) -> new PartNo(rs.getString("part_no"), rs.getString("name"))).list();
    }
}
