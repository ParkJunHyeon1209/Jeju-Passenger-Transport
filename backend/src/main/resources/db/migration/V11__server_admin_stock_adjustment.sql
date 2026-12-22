-- 서버 관리자를 관리팀에 붙이는 표시(is_server_admin)에서 별도 역할(SERVER_ADMIN)로 바꾸고,
-- 서버 관리자가 재고 수량을 맞추는 재고 조정을 더한다(2026-12-22).

-- ───────────── 역할 ─────────────
ALTER TABLE users DROP CONSTRAINT users_role_check;
-- 지금 담당을 새 역할로 옮긴다. 들어와 있던 로그인은 예전 역할을 들고 있으므로 끝낸다
UPDATE users
SET role            = 'SERVER_ADMIN',
    session_version = session_version + 1
WHERE is_server_admin
  AND role = 'ADMIN';
ALTER TABLE users
    ADD CONSTRAINT users_role_check CHECK (role IN ('MECHANIC', 'ADMIN', 'SERVER_ADMIN')),
    DROP COLUMN is_server_admin;
COMMENT ON COLUMN users.role IS
    '역할. MECHANIC 정비원, ADMIN 관리팀, SERVER_ADMIN 서버 관리자(관리팀 업무 + AI 설정·서버 상태·재고 조정, 1명)';

-- ───────────── 재고 조정 ─────────────
-- 재고 숫자를 덮어쓰지 않고 차이만 한 줄로 쌓는다. 조정한 시각부터만 바뀌므로 지난 재고와 결산은 그대로다
CREATE TABLE stock_adjustments (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    part_id     bigint         NOT NULL REFERENCES parts (id),
    quantity    numeric(12, 2) NOT NULL CHECK (quantity <> 0),
    reason      text           NOT NULL,
    adjusted_by bigint         NOT NULL REFERENCES users (id),
    adjusted_at timestamptz    NOT NULL
);
CREATE INDEX ix_stock_adjustments_part ON stock_adjustments (part_id, adjusted_at);
COMMENT ON TABLE stock_adjustments IS '재고 조정. 서버 관리자가 재고 현황에서 현재고를 고친 기록. 고치거나 지우지 않고 다시 조정한다';
COMMENT ON COLUMN stock_adjustments.quantity IS '더하거나 뺀 수량(고친 현재고 − 고치기 전 현재고). 줄었으면 음수';
COMMENT ON COLUMN stock_adjustments.reason IS '조정한 사유';
COMMENT ON COLUMN stock_adjustments.adjusted_by IS '조정한 사용자';
COMMENT ON COLUMN stock_adjustments.adjusted_at IS '조정한 시각. 이때부터 재고에 반영';

-- 현재고 = 기초재고 + 확정 입고 합 − 확정 출고 합 + 재고 조정 합. 뷰 교체는 열을 맨 뒤에만 더할 수 있다
CREATE OR REPLACE VIEW stock_view AS
WITH moves AS (
    SELECT di.part_id,
           SUM(CASE WHEN d.direction = 'IN'  THEN di.quantity ELSE 0 END) AS qty_in,
           SUM(CASE WHEN d.direction = 'OUT' THEN di.quantity ELSE 0 END) AS qty_out
    FROM document_items di
             JOIN documents d ON d.id = di.document_id
    WHERE d.status = 'CONFIRMED'
      AND di.not_part = false
      AND di.part_id IS NOT NULL
      AND di.quantity IS NOT NULL
    GROUP BY di.part_id
), adjustments AS (
    SELECT part_id, SUM(quantity) AS qty FROM stock_adjustments GROUP BY part_id
), stock AS (
    SELECT p.id                    AS part_id,
           p.opening_stock         AS opening,
           p.safety_stock,
           COALESCE(m.qty_in, 0)   AS confirmed_in,
           COALESCE(m.qty_out, 0)  AS confirmed_out,
           COALESCE(a.qty, 0)      AS adjusted,
           p.opening_stock + COALESCE(m.qty_in, 0) - COALESCE(m.qty_out, 0) + COALESCE(a.qty, 0) AS on_hand
    FROM parts p
             LEFT JOIN moves m ON m.part_id = p.id
             LEFT JOIN adjustments a ON a.part_id = p.id
)
SELECT part_id,
       opening,
       confirmed_in,
       confirmed_out,
       on_hand,
       CASE
           WHEN on_hand < 0 THEN 'NEGATIVE'
           WHEN on_hand < safety_stock THEN 'SHORTAGE'
           ELSE 'NORMAL'
           END AS status,
       adjusted
FROM stock;
