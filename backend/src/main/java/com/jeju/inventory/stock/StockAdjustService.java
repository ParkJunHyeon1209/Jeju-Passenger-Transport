package com.jeju.inventory.stock;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 재고 조정(서버 관리자만, SecurityConfig). 받은 현재고를 저장하지 않고 지금 재고와의 차이를 한 줄 쌓는다.
 * 조정한 시각부터만 재고가 달라지므로 지난 재고와 결산은 바뀌지 않는다.
 * 고칠 때의 전·후 재고도 이력용으로 함께 남긴다(재고 계산에는 쓰지 않음).
 */
@Service
@RequiredArgsConstructor
public class StockAdjustService {

    /** stock_adjustments.quantity가 numeric(12, 2)라 담을 수 있는 가장 큰 값보다 넉넉히 작게 둔다. */
    private static final BigDecimal MAX = new BigDecimal("1000000");

    private final JdbcClient jdbc;
    private final StockQueryService stockQueryService;
    private final AuditService audit;
    private final SettingService settings;
    private final Clock clock;

    /**
     * @param onHand         맞출 현재고
     * @param expectedOnHand 화면이 보고 있던 현재고. 그사이 승인·조정으로 달라졌으면 저장하지 않는다
     */
    public record AdjustRequest(BigDecimal onHand, BigDecimal expectedOnHand, String reason) {
    }

    @Transactional
    public StockQueryService.StockRow adjust(LoginUser me, Long partId, AdjustRequest request) {
        save(me, partId, request);
        return stockQueryService.get(partId);
    }

    /** 파일 불러오기에서 확인한 품목 하나. 뜻은 {@link AdjustRequest}와 같다. */
    public record BulkItem(Long partId, BigDecimal onHand, BigDecimal expectedOnHand, String reason) {
    }

    public record BulkRequest(List<BulkItem> items) {
    }

    public record BulkResult(int adjusted) {
    }

    /** 여러 품목을 한꺼번에 조정한다. 하나라도 저장할 수 없으면 아무것도 저장하지 않는다. */
    @Transactional
    public BulkResult adjustAll(LoginUser me, BulkRequest request) {
        List<BulkItem> items = request.items();
        if (items == null || items.isEmpty()
                || items.stream().anyMatch(i -> i == null || i.partId() == null)) {
            throw ApiException.badRequest("INVALID_INPUT", "반영할 품목이 없습니다.");
        }
        int max = settings.getInt(SettingKey.IMPORT_MAX_ROWS);
        if (items.size() > max) {
            throw ApiException.badRequest("TOO_MANY_ROWS", "한 번에 " + max + "개까지 반영할 수 있습니다.");
        }
        // 동시에 두 번 반영해도 서로 기다리다 멈추지 않게 늘 같은 순서로 부품 줄을 잠근다
        items.stream().sorted(Comparator.comparing(BulkItem::partId)).forEach(i -> {
            try {
                save(me, i.partId(), new AdjustRequest(i.onHand(), i.expectedOnHand(), i.reason()));
            } catch (ApiException e) {
                String code = jdbc.sql("SELECT code FROM parts WHERE id = :id").param("id", i.partId())
                        .query(String.class).optional().orElse("번호 " + i.partId());
                throw new ApiException(e.getStatus(), e.getCode(), code + ": " + e.getMessage());
            }
        });
        return new BulkResult(items.size());
    }

    /** 맞출 수 있는 현재고인지. 파일 미리보기도 같은 기준을 쓴다. */
    static void checkQuantity(BigDecimal onHand) {
        if (onHand.signum() < 0) {
            throw ApiException.badRequest("NEGATIVE_VALUE", "수량은 0 이상으로 입력하세요.");
        }
        if (onHand.stripTrailingZeros().scale() > 2 || onHand.compareTo(MAX) > 0) {
            throw ApiException.badRequest("INVALID_INPUT", "수량은 1,000,000 이하, 소수 둘째 자리까지 입력하세요.");
        }
    }

    private void save(LoginUser me, Long partId, AdjustRequest request) {
        if (request.onHand() == null || request.expectedOnHand() == null) {
            throw ApiException.badRequest("INVALID_INPUT", "수량을 입력하세요.");
        }
        checkQuantity(request.onHand());
        if (Texts.isBlank(request.reason())) {
            throw ApiException.badRequest("REASON_REQUIRED", "재고를 수정하는 사유를 입력하세요.");
        }
        // 같은 부품을 동시에 조정해 차이가 두 번 더해지지 않게 부품 줄을 잠근 뒤 지금 재고를 읽는다
        String code = jdbc.sql("SELECT code FROM parts WHERE id = :id FOR UPDATE").param("id", partId)
                .query(String.class).optional().orElseThrow(() -> ApiException.notFound("표준코드"));
        BigDecimal before = jdbc.sql("SELECT on_hand FROM stock_view WHERE part_id = :id").param("id", partId)
                .query(BigDecimal.class).single();
        if (before.compareTo(request.expectedOnHand()) != 0) {
            throw ApiException.conflict("STOCK_CHANGED", "그사이 재고가 " + before.stripTrailingZeros().toPlainString()
                    + "(으)로 바뀌었습니다. 새 재고를 확인한 뒤 다시 시도하세요.");
        }
        BigDecimal quantity = request.onHand().subtract(before);
        if (quantity.signum() == 0) {
            throw ApiException.badRequest("SAME_QUANTITY", "지금 재고와 같은 수량입니다.");
        }
        String reason = request.reason().trim();
        jdbc.sql("""
                        INSERT INTO stock_adjustments (part_id, quantity, before_on_hand, after_on_hand, reason,
                                                       adjusted_by, adjusted_at)
                        VALUES (:partId, :quantity, :before, :after, :reason, :by, :at)""")
                .param("partId", partId).param("quantity", quantity)
                .param("before", before).param("after", request.onHand()).param("reason", reason)
                .param("by", me.id()).param("at", Timestamp.from(Instant.now(clock))).update();
        audit.entry(AuditAction.STOCK_ADJUST, AuditTarget.PART, partId).label(code)
                .field("onHand", before, request.onHand()).reason(reason).by(me.id()).save();
    }
}
