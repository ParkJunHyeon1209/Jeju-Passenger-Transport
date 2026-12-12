package com.jeju.inventory.document;

import java.math.BigDecimal;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * 직전단가: 그 표준코드의 가장 최근 확정 입고 단가(지금 문서 제외). 확정 입고가 없으면 부품의 초기 직전단가.
 * 부품 표의 직전단가는 초기값으로 두고 고치지 않는다(확정 문서에서 매번 계산).
 */
@Component
@RequiredArgsConstructor
public class ReferencePriceQuery {

    public enum Source { CONFIRMED_IN, INITIAL }

    public record Reference(BigDecimal price, Source source) {
    }

    private final JdbcClient jdbc;

    public Map<Long, Reference> find(Collection<Long> partIds, Long excludeDocumentId) {
        Map<Long, Reference> result = new HashMap<>();
        if (partIds.isEmpty()) {
            return result;
        }
        jdbc.sql("""
                        SELECT DISTINCT ON (di.part_id) di.part_id, di.unit_price
                        FROM document_items di
                                 JOIN documents d ON d.id = di.document_id
                        WHERE d.status = 'CONFIRMED' AND d.direction = 'IN' AND di.not_part = false
                          AND di.unit_price IS NOT NULL AND di.part_id IN (:ids) AND d.id <> :docId
                        ORDER BY di.part_id, COALESCE(d.doc_date, CAST(d.registered_at AS date)) DESC,
                                 d.approved_at DESC, di.id DESC
                        """)
                .param("ids", partIds)
                .param("docId", excludeDocumentId == null ? -1L : excludeDocumentId)
                .query((rs, i) -> Map.entry(rs.getLong(1), rs.getBigDecimal(2)))
                .list()
                .forEach(e -> result.put(e.getKey(), new Reference(e.getValue(), Source.CONFIRMED_IN)));
        jdbc.sql("SELECT id, last_price FROM parts WHERE id IN (:ids) AND last_price IS NOT NULL")
                .param("ids", partIds)
                .query((rs, i) -> Map.entry(rs.getLong(1), rs.getBigDecimal(2)))
                .list()
                .forEach(e -> result.putIfAbsent(e.getKey(), new Reference(e.getValue(), Source.INITIAL)));
        return result;
    }
}
