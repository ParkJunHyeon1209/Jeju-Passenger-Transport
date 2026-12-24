-- 출고 방식과 공용소모품(DB v4.3, 2026-12-24 결정).
-- 부동액은 드럼으로 세는데 정비일지에는 "10L"로 적힌다. 적힌 숫자를 그대로 빼면 1드럼에서 10을 빼 -9가 되므로,
-- 쓴 양은 차량 기록만 남기고 통·드럼을 다 썼다고 적은 줄만 뺀다.
-- 차량번호 없이 출고해도 되는지는 scope(어느 차에 맞는 부품인가)로 대신 보던 것을 칼럼으로 나눈다.
-- scope로 보면 타이어·부동액까지 차량 없이 승인되었다.

ALTER TABLE parts ADD COLUMN out_method varchar(10) NOT NULL DEFAULT 'NORMAL'
    CHECK (out_method IN ('NORMAL', 'CONTAINER'));
COMMENT ON COLUMN parts.out_method IS
    '출고 방식. NORMAL(일반)은 적힌 수량만큼 재고에서 빼고, CONTAINER(용기 소진)는 통·드럼을 다 썼다고 적은 줄만 뺀다(10L 같은 쓴 양은 기록만)';
ALTER TABLE parts ADD COLUMN shared_consumable boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN parts.shared_consumable IS
    '공용소모품인지. true면 차량번호가 없는 출고도 승인할 수 있다. 한 서류에 false인 부품이 하나라도 있으면 차량번호가 있어야 한다';

-- 품목 줄의 단위에 통(CONTAINER)과 쓴 양(AMOUNT)을 더한다
ALTER TABLE document_items ALTER COLUMN unit_kind TYPE varchar(10);
ALTER TABLE document_items DROP CONSTRAINT document_items_unit_kind_check;
ALTER TABLE document_items ADD CONSTRAINT document_items_unit_kind_check
    CHECK (unit_kind IN ('SET', 'EA', 'CONTAINER', 'AMOUNT'));
COMMENT ON COLUMN document_items.unit_kind IS
    '이 줄의 단위. SET·EA(낱개)·CONTAINER(통·드럼)·AMOUNT(L·KG 같은 쓴 양). 적힌 단위로 정하고, 모르면 비워 두고 관리팀이 고른다. SET면 수량·단가가 낱개 기준으로 바뀌어 있다';
ALTER TABLE document_items ADD COLUMN out_method varchar(10) CHECK (out_method IN ('NORMAL', 'CONTAINER'));
COMMENT ON COLUMN document_items.out_method IS
    '표준코드를 정한 그때 그 부품의 출고 방식. 나중에 부품의 값이 바뀌어도 승인한 줄의 재고는 달라지지 않는다';
-- 두 칼럼에서 DB가 직접 계산한다. 재고·결산 SQL이 모두 이 값 하나만 보게 하여 화면마다 숫자가 달라지지 않게 한다
ALTER TABLE document_items ADD COLUMN stock_applied boolean NOT NULL GENERATED ALWAYS AS (
    NOT (out_method IS NOT DISTINCT FROM 'CONTAINER' AND unit_kind IS NOT DISTINCT FROM 'AMOUNT')) STORED;
COMMENT ON COLUMN document_items.stock_applied IS
    '승인하면 재고에 반영하는 줄인지(자동 계산). 용기 소진 부품의 쓴 양(L·KG)이면 false이고 기록만 남는다';

-- 재고 계산: 쓴 양만 적은 줄을 뺀 것 말고는 V11과 같다
CREATE OR REPLACE VIEW stock_view AS
WITH moves AS (
    SELECT di.part_id,
           SUM(CASE WHEN d.direction = 'IN'  THEN di.quantity ELSE 0 END) AS qty_in,
           SUM(CASE WHEN d.direction = 'OUT' THEN di.quantity ELSE 0 END) AS qty_out
    FROM document_items di
             JOIN documents d ON d.id = di.document_id
    WHERE d.status = 'CONFIRMED'
      AND di.not_part = false
      AND di.stock_applied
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

-- 이미 쓰던 DB의 부품. 새로 만든 DB는 parts.csv의 값이 들어간다.
UPDATE parts SET shared_consumable = true WHERE code IN ('BDY-ALL-004', 'BDY-ALL-005');
-- 단위가 아직 L인 예전 부동액·엔진오일을 용기 소진으로 바꾸면 리터로 센 재고에서 1만 빠지므로, 통·드럼으로 세는 것만 바꾼다
UPDATE parts SET out_method = 'CONTAINER'
WHERE code IN ('OIL-IC-001', 'OIL-IC-002', 'OIL-ALL-001', 'OIL-ALL-004', 'EXH-IC-001')
  AND unit IN ('통', '드럼');
-- 모터오일·에어컴프 오일·에어컨 가스는 L·KG로 적혀 있었다. 재고가 한 번도 움직이지 않았을 때만 통으로 바꾼다
UPDATE parts p SET out_method = 'CONTAINER', unit = '통'
WHERE p.code IN ('OIL-EV-001', 'OIL-EV-002', 'BDY-ALL-002')
  AND p.opening_stock = 0
  AND NOT EXISTS (SELECT 1 FROM stock_adjustments a WHERE a.part_id = p.id)
  AND NOT EXISTS (SELECT 1 FROM document_items di JOIN documents d ON d.id = di.document_id
                  WHERE di.part_id = p.id AND d.status = 'CONFIRMED');
-- 아직 승인하지 않은 줄은 새 규칙으로 본다. 승인한 줄은 비워 두어 그때 뺀 재고 그대로 둔다
UPDATE document_items di SET out_method = p.out_method
FROM parts p, documents d
WHERE p.id = di.part_id AND d.id = di.document_id AND d.status <> 'CONFIRMED';

-- 판독 지시문의 단위 예시에 통·드럼·L·KG를 더한다(V14와 같은 이유로 저장된 지시문도 고친다)
UPDATE settings
SET value = replace(value, '(예: SET, 세트, BOX, 개, EA)', '(예: SET, 세트, BOX, 개, EA, 통, 드럼, L, KG)'),
    updated_at = now()
WHERE key IN ('ai.ocr_read_prompt', 'ai.read_prompt')
  AND value LIKE '%(예: SET, 세트, BOX, 개, EA)%';
