-- 용기당 용량(2026-12-24 결정). 부동액은 드럼으로 세는데 거래명세서에 "400L"로 적혀 오면 몇 드럼인지 몰라 승인을 막았다.
-- 한 드럼에 몇 L인지 적어 두면 입고 수량·단가를 드럼 기준으로 바꾼다. SET당 개수(V14)와 같은 방식이다.
-- 이미 쓰던 DB의 부품은 비워 둔다. 용량이 틀리면 입고할 때마다 재고가 틀어지므로 확인한 값만 넣고, 비어 있으면 전처럼 막힌다.

ALTER TABLE parts ADD COLUMN container_capacity numeric(10, 2) CHECK (container_capacity > 0);
COMMENT ON COLUMN parts.container_capacity IS
    '용기당 용량. 통·드럼 하나에 담긴 양(20이면 20L). 입고 서류에 L·KG로 적힌 줄을 통·드럼 수로 바꿀 때 나눈다. 비어 있으면 바꾸지 않고 승인을 막는다';
ALTER TABLE parts ADD COLUMN capacity_unit varchar(2) CHECK (capacity_unit IN ('L', 'KG'));
COMMENT ON COLUMN parts.capacity_unit IS '용기당 용량의 단위(L 또는 KG). 서류에 적힌 단위와 같을 때만 바꾼다';
ALTER TABLE parts ADD CONSTRAINT parts_capacity_with_unit
    CHECK ((container_capacity IS NULL) = (capacity_unit IS NULL));

ALTER TABLE document_items ADD COLUMN container_capacity numeric(10, 2);
COMMENT ON COLUMN document_items.container_capacity IS
    '입고 줄의 L·KG를 통·드럼 수로 바꿀 때 쓴 용기당 용량. 비어 있으면 바꾸지 않은 줄. 값이 있으면 수량·단가는 통·드럼 기준이고, 수량에 이 값을 곱하면 서류에 적힌 양이다. 부품의 용량이 나중에 바뀌어도 그대로 남는다';
