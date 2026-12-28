-- 용량 환산(DB v4.3, 2026-12-24 기획 결정, 2026-12-27 단위 규칙 확정).
-- 오일류는 드럼·통으로 사 오고 정비일지에는 "26L"처럼 쓴 양을 적는다. 드럼으로 세면 26을 빼 -25드럼이 되므로 재고를 L·KG로 센다.
-- 입고: L·KG로 적힌 줄은 그대로, 통·드럼은 × 용기당 용량, 단위가 없으면 부품의 입고 단위로 본다(부동액 1 → 200L, 요소수 2000 → 2000L).
-- 출고: L·KG로 적힌 줄만 그대로 뺀다. 그 밖은 "단위 확인 필요"로 관리팀이 고른다.

ALTER TABLE parts ADD COLUMN container_capacity numeric(10, 2) CHECK (container_capacity > 0);
ALTER TABLE parts ADD COLUMN container_unit varchar(10);
ALTER TABLE parts ADD CONSTRAINT parts_container_pair CHECK ((container_capacity IS NULL) = (container_unit IS NULL));
COMMENT ON COLUMN parts.container_capacity IS
    '용기당 용량. 통·드럼 하나에 담긴 양(200이면 200L). 값이 있으면 재고를 parts.unit(L 또는 KG)으로 세고, 통·드럼으로 적힌 줄에 이 값을 곱한다. 비면 용량 환산을 하지 않는 부품';
COMMENT ON COLUMN parts.container_unit IS
    '사 오는 단위(통·드럼·L). 입고 서류에 단위가 적혀 있지 않으면 이 단위로 본다. 요소수는 L로 적혀 와서 L이다';

ALTER TABLE document_items ALTER COLUMN unit_kind TYPE varchar(10);
ALTER TABLE document_items DROP CONSTRAINT document_items_unit_kind_check;
ALTER TABLE document_items ADD CONSTRAINT document_items_unit_kind_check
    CHECK (unit_kind IN ('SET', 'EA', 'CONTAINER', 'L', 'KG'));
COMMENT ON COLUMN document_items.unit_kind IS
    '이 줄의 단위. SET·EA(낱개)·CONTAINER(통·드럼)·L·KG. 적힌 단위로 정하고, 모르면 비워 두고 관리팀이 고른다. 수량·단가는 재고 단위(낱개·L·KG) 기준으로 바뀌어 있다';
ALTER TABLE document_items ADD COLUMN unit_confirmed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN document_items.unit_confirmed IS '관리팀이 단위를 직접 골랐는지. false면 서류에 적힌 단위로 정한 것';
ALTER TABLE document_items ADD COLUMN unit_factor numeric(10, 2) NOT NULL DEFAULT 1 CHECK (unit_factor > 0);
COMMENT ON COLUMN document_items.unit_factor IS
    '적힌 수량에 곱해 둔 수(SET당 개수 또는 용기당 용량). 바꾸지 않은 줄은 1. 수량을 이 값으로 나누면 서류에 적힌 수량이다';
ALTER TABLE document_items ADD COLUMN container_capacity numeric(10, 2);
ALTER TABLE document_items ADD COLUMN container_unit varchar(10);
ALTER TABLE document_items ADD COLUMN capacity_unit varchar(2) CHECK (capacity_unit IN ('L', 'KG'));
COMMENT ON COLUMN document_items.container_capacity IS '표준코드를 정한 그때 그 부품의 용기당 용량. 부품의 값이 나중에 바뀌어도 그대로 남는다';
COMMENT ON COLUMN document_items.container_unit IS '표준코드를 정한 그때 그 부품의 사 오는 단위(통·드럼·L)';
COMMENT ON COLUMN document_items.capacity_unit IS '표준코드를 정한 그때 그 부품의 재고 단위(L·KG). 용량 환산 부품이 아니면 비어 있다';
-- 1드럼 1,054,545원은 L당 5,272.725원이다. 소수 둘째 자리로 자르면 되곱했을 때 1원이 어긋나 넷째 자리까지 둔다
ALTER TABLE document_items ALTER COLUMN unit_price TYPE numeric(16, 4);

UPDATE document_items SET unit_factor = units_per_set WHERE unit_kind = 'SET' AND units_per_set IS NOT NULL;
UPDATE document_items di SET unit_confirmed = true
WHERE di.unit_kind IS NOT NULL
  AND EXISTS (SELECT 1 FROM audit_logs a WHERE a.target_type = 'ITEM' AND a.target_id = di.id AND a.field = 'unit');

-- 이미 쓰던 DB의 부품과 기록을 L·KG로 바꾼다. 새로 만든 DB는 아직 부품이 없어 건너뛰고, seed(parts.csv)가 같은 값을 넣는다.
-- factor: 지금 재고 숫자에 곱할 수. 이미 L·KG로 세던 부품은 1
CREATE TEMP TABLE capacity_parts ON COMMIT DROP AS
SELECT p.id, v.container_unit, v.capacity, v.capacity_unit,
       CASE WHEN p.unit IN ('통', '드럼') AND v.container_unit <> v.capacity_unit THEN v.capacity ELSE 1 END AS factor
FROM (VALUES ('OIL-IC-001', '드럼', 200.0, 'L'),
             ('OIL-ALL-004', '드럼', 200.0, 'L'),
             ('OIL-EV-001', '통', 20.0, 'L'),
             ('OIL-EV-002', '통', 20.0, 'L'),
             ('OIL-IC-002', '통', 20.0, 'L'),
             ('OIL-ALL-001', '통', 20.0, 'L'),
             ('OIL-ALL-002', '통', 0.8, 'L'),
             ('BDY-ALL-002', '통', 56.0, 'KG'),
             ('EXH-IC-001', 'L', 2000.0, 'L')) AS v(code, container_unit, capacity, capacity_unit)
         JOIN parts p ON p.code = v.code;

UPDATE parts p
SET unit = c.capacity_unit, container_unit = c.container_unit, container_capacity = c.capacity,
    opening_stock = p.opening_stock * c.factor, safety_stock = p.safety_stock * c.factor,
    last_price = CASE WHEN p.code = 'EXH-IC-001' THEN COALESCE(p.last_price, 880) ELSE ROUND(p.last_price / c.factor, 2) END
FROM capacity_parts c WHERE c.id = p.id;

UPDATE stock_adjustments a
SET quantity = a.quantity * c.factor, before_on_hand = a.before_on_hand * c.factor,
    after_on_hand = a.after_on_hand * c.factor
FROM capacity_parts c WHERE c.id = a.part_id AND c.factor <> 1;

UPDATE part_vendors pv SET last_unit_price = ROUND(pv.last_unit_price / c.factor, 2)
FROM capacity_parts c WHERE c.id = pv.part_id AND c.factor <> 1;

-- 품목 줄. 승인한 출고 중 단위가 없는 줄은 정비일지의 쓴 양(L)으로 본다
WITH lines AS (
    SELECT di.id, c.container_unit, c.capacity, c.capacity_unit, c.factor, d.direction, d.status,
           COALESCE(btrim(di.raw_unit), '') = '' AS blank,
           CASE WHEN lower(replace(di.raw_unit, ' ', '')) IN ('통', '말통', '드럼', '드럼통', 'drum') THEN 'CONTAINER'
                WHEN lower(replace(di.raw_unit, ' ', '')) IN ('l', 'ℓ', '리터') THEN 'L'
                WHEN lower(replace(di.raw_unit, ' ', '')) IN ('kg', '㎏', '킬로', '키로') THEN 'KG'
                ELSE di.unit_kind END AS kind
    FROM document_items di
             JOIN documents d ON d.id = di.document_id
             JOIN capacity_parts c ON c.id = di.part_id
), converted AS (
    SELECT l.*,
           CASE WHEN kind = 'CONTAINER' AND (direction = 'IN' OR status = 'CONFIRMED') THEN capacity
                WHEN direction = 'IN' AND blank AND container_unit <> capacity_unit
                    THEN CASE WHEN status = 'CONFIRMED' THEN factor ELSE capacity END
                ELSE 1 END AS f
    FROM lines l
)
UPDATE document_items di
SET unit_kind = v.kind, unit_factor = v.f,
    unit_confirmed = di.unit_confirmed OR (v.status = 'CONFIRMED' AND v.direction = 'OUT' AND COALESCE(v.kind = 'CONTAINER', false)),
    container_capacity = v.capacity, container_unit = v.container_unit, capacity_unit = v.capacity_unit,
    quantity = ROUND(di.quantity * v.f, 2), unit_price = ROUND(di.unit_price / v.f, 4)
FROM converted v WHERE v.id = di.id;

-- 판독 지시문의 단위 예시에 통·드럼·L·KG를 더한다(V14와 같은 이유로 저장된 지시문도 고친다)
UPDATE settings
SET value = replace(value, '(예: SET, 세트, BOX, 개, EA)', '(예: SET, 세트, BOX, 개, EA, 통, 드럼, L, KG)'),
    updated_at = now()
WHERE key IN ('ai.ocr_read_prompt', 'ai.read_prompt')
  AND value LIKE '%(예: SET, 세트, BOX, 개, EA)%';
