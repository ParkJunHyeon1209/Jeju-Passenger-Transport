-- 재고 수정 이력을 따로 관리한다(2026-12-22). 고칠 때의 전·후 재고를 조정 줄에 함께 남겨,
-- 나중에 지난 문서의 승인이 취소되어도 그때 본 숫자가 바뀌지 않게 한다. 현재고 계산(stock_view)에는 쓰지 않는다.
ALTER TABLE stock_adjustments
    ADD COLUMN before_on_hand numeric(14, 2),
    ADD COLUMN after_on_hand  numeric(14, 2);

-- 이미 쌓인 조정은 같은 때 남긴 수정이력(STOCK_ADJUST)에서 옮긴다. 짝이 없으면 비워 둔다
UPDATE stock_adjustments s
SET before_on_hand = m.before_on_hand,
    after_on_hand  = m.after_on_hand
FROM (SELECT DISTINCT ON (a.id) a.id,
                                l.before_value::numeric AS before_on_hand,
                                l.after_value::numeric  AS after_on_hand
      FROM stock_adjustments a
               JOIN audit_logs l ON l.action = 'STOCK_ADJUST' AND l.target_type = 'PART' AND l.field = 'onHand'
          AND l.target_id = a.part_id AND l.user_id = a.adjusted_by AND l.reason = a.reason
          AND l.after_value::numeric - l.before_value::numeric = a.quantity
          AND l.at BETWEEN a.adjusted_at - interval '1 minute' AND a.adjusted_at + interval '1 minute'
      ORDER BY a.id, abs(extract(epoch FROM l.at - a.adjusted_at)), l.id) m
WHERE m.id = s.id;

ALTER TABLE stock_adjustments
    ADD CONSTRAINT stock_adjustments_before_after_check CHECK (after_on_hand - before_on_hand = quantity);
CREATE INDEX ix_stock_adjustments_at ON stock_adjustments (adjusted_at DESC, id DESC);
COMMENT ON COLUMN stock_adjustments.before_on_hand IS '고치기 전 현재고(그때 값 그대로). 짝이 되는 수정이력이 없던 옛 줄만 비어 있음';
COMMENT ON COLUMN stock_adjustments.after_on_hand IS '고친 현재고(그때 값 그대로)';
