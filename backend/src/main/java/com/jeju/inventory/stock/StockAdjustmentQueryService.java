package com.jeju.inventory.stock;

import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.Texts;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 재고 수정 이력(모든 품목). 전·후 재고는 다시 계산하지 않고 고칠 때 남긴 값을 그대로 보여 준다. */
@Service
@RequiredArgsConstructor
public class StockAdjustmentQueryService {

    private static final int MAX_SIZE = 200;

    /** 기간은 조정일(한국 시간). 검색어의 %·_가 와일드카드로 쓰이지 않게 LIKE 대신 strpos로 찾는다. */
    private static final String FROM_WHERE = """
            FROM stock_adjustments a JOIN parts p ON p.id = a.part_id
                                     JOIN users u ON u.id = a.adjusted_by
            WHERE a.adjusted_at >= (CAST(:from AS date)::timestamp AT TIME ZONE 'Asia/Seoul')
              AND a.adjusted_at < ((CAST(:to AS date) + 1)::timestamp AT TIME ZONE 'Asia/Seoul')
              AND (:keyword = '' OR strpos(lower(p.code), lower(:keyword)) > 0
                                 OR strpos(lower(p.name), lower(:keyword)) > 0
                                 OR strpos(lower(a.reason), lower(:keyword)) > 0
                                 OR strpos(lower(u.name), lower(:keyword)) > 0)
            """;

    private final JdbcClient jdbc;

    /**
     * @param before   고치기 전 현재고. 옛 기록에서 알 수 없으면 null
     * @param after    고친 현재고. 옛 기록에서 알 수 없으면 null
     * @param quantity 더하거나 뺀 수량(줄었으면 음수)
     */
    public record AdjustmentEntry(Long id, Long partId, String partCode, String partName, String unit,
                                  Instant adjustedAt, BigDecimal before, BigDecimal after, BigDecimal quantity,
                                  String reason, String adjustedBy) {
    }

    /** @param totalCount 이 페이지가 아니라 조건에 맞는 전체 건수 */
    public record AdjustmentPage(LocalDate from, LocalDate to, int totalCount, int page, int size,
                                 List<AdjustmentEntry> entries) {
    }

    @Transactional(readOnly = true)
    public AdjustmentPage find(LocalDate from, LocalDate to, String keyword, int page, int size) {
        if (to.isBefore(from)) {
            throw ApiException.badRequest("INVALID_PERIOD", "기간을 확인하세요(시작일 ≤ 끝일).");
        }
        int pageNo = Math.max(0, page);
        int pageSize = Math.min(Math.max(1, size), MAX_SIZE);
        String search = Texts.isBlank(keyword) ? "" : keyword.trim();
        int total = jdbc.sql("SELECT COUNT(*) " + FROM_WHERE)
                .param("from", from).param("to", to).param("keyword", search).query(Integer.class).single();
        List<AdjustmentEntry> entries = jdbc.sql("""
                        SELECT a.id, a.part_id, p.code, p.name, p.unit, a.adjusted_at, a.before_on_hand, a.after_on_hand,
                               a.quantity, a.reason, u.name AS adjusted_by
                        """ + FROM_WHERE + " ORDER BY a.adjusted_at DESC, a.id DESC LIMIT :size OFFSET :offset")
                .param("from", from).param("to", to).param("keyword", search)
                .param("size", pageSize).param("offset", (long) pageNo * pageSize)
                .query((rs, i) -> new AdjustmentEntry(rs.getLong("id"), rs.getLong("part_id"), rs.getString("code"),
                        rs.getString("name"), rs.getString("unit"), rs.getTimestamp("adjusted_at").toInstant(),
                        rs.getBigDecimal("before_on_hand"), rs.getBigDecimal("after_on_hand"),
                        rs.getBigDecimal("quantity"), rs.getString("reason"), rs.getString("adjusted_by")))
                .list();
        return new AdjustmentPage(from, to, total, pageNo, pageSize, entries);
    }
}
