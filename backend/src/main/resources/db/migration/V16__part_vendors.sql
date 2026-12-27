-- 부품별로 사 온 거래처의 초기 기록(DB v4.3 구매거래처 탭: 2026년 입출고 대장·정비일지의 구입처, 2026-12-27).
-- 정비원 부족·음수 재고(M-07)에서 주문할 거래처를 보여 주는 데 쓴다.
-- 앱에서 확정한 입고는 여기에 옮겨 적지 않고 조회할 때 확정 문서에서 함께 계산한다(PartVendorQuery). 승인을 취소하면 저절로 빠진다.
CREATE TABLE part_vendors (
    part_id         bigint NOT NULL REFERENCES parts (id),
    vendor_id       bigint NOT NULL REFERENCES vendors (id),
    last_in_date    date   NOT NULL,
    last_unit_price numeric(14, 2),
    PRIMARY KEY (part_id, vendor_id)
);
COMMENT ON TABLE part_vendors IS '부품별 구매 거래처의 초기 기록(앱을 쓰기 전). 앱에서 확정한 입고는 문서에서 계산하므로 여기에 없다';
COMMENT ON COLUMN part_vendors.part_id IS '부품';
COMMENT ON COLUMN part_vendors.vendor_id IS '사 온 거래처';
COMMENT ON COLUMN part_vendors.last_in_date IS '마지막으로 사 온 날(대장·정비일지 일자)';
COMMENT ON COLUMN part_vendors.last_unit_price IS '마지막 단가. 부가세를 뺀 공급가액, 부품 단위(parts.unit)당. 모르면 비어 있음(정비일지에만 있는 거래처)';
