package com.jeju.inventory.stock;

import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.master.PartScope;
import com.jeju.inventory.master.VehicleRepository;
import com.jeju.inventory.resolve.MasterSnapshot;
import com.jeju.inventory.resolve.MasterSnapshotLoader;
import com.jeju.inventory.resolve.VehicleInfo;
import java.math.BigDecimal;
import java.util.Comparator;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 재고 조회(A-07). 재고는 따로 저장하지 않고 확정 문서로 계산한다(stock_view):
 * 현재고 = 기초재고 + 확정 입고 − 확정 출고. 승인 취소하면 바로 되돌아간다.
 */
@Service
@RequiredArgsConstructor
public class StockQueryService {

    private final JdbcClient jdbc;
    private final MasterSnapshotLoader snapshotLoader;
    private final VehicleRepository vehicleRepository;

    public record StockRow(Long partId, String code, String name, String kindName, String partGroup,
                           PartScope scope, String unit, BigDecimal safetyStock, BigDecimal opening,
                           BigDecimal confirmedIn, BigDecimal confirmedOut, BigDecimal onHand, StockStatus status,
                           String statusLabel, boolean active) {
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

    private List<StockRow> query(String where) {
        return jdbc.sql("""
                        SELECT p.id, p.code, p.name, k.name AS kind_name, k.part_group, p.scope, p.unit,
                               p.safety_stock, s.opening, s.confirmed_in, s.confirmed_out, s.on_hand, s.status,
                               p.active
                        FROM stock_view s
                                 JOIN parts p ON p.id = s.part_id
                                 JOIN part_kinds k ON k.id = p.part_kind_id
                        %s
                        ORDER BY CASE s.status WHEN 'NEGATIVE' THEN 0 WHEN 'SHORTAGE' THEN 1 ELSE 2 END, p.code
                        """.formatted(where))
                .query((rs, i) -> {
                    StockStatus status = StockStatus.valueOf(rs.getString("status"));
                    return new StockRow(rs.getLong("id"), rs.getString("code"), rs.getString("name"),
                            rs.getString("kind_name"), rs.getString("part_group"),
                            PartScope.valueOf(rs.getString("scope")), rs.getString("unit"),
                            rs.getBigDecimal("safety_stock"), rs.getBigDecimal("opening"),
                            rs.getBigDecimal("confirmed_in"), rs.getBigDecimal("confirmed_out"),
                            rs.getBigDecimal("on_hand"), status, status.label(), rs.getBoolean("active"));
                })
                .list();
    }
}
