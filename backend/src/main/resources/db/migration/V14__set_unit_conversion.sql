-- SET로 오는 부품을 낱개(EA)로 환산해 재고에 넣는다(DB v4.2, 2026-12-22 팀 협의).
-- 재고는 항상 낱개로 센다. 휠너트 1SET = 10개면 "휠너트 2SET" 입고는 재고 +20, SET 단가 30,000원은 개당 3,000원으로 비교한다.
-- SET인지 낱개인지 서류만 보고 모르는 줄은 "단위 확인 필요"로 승인을 막고 관리팀이 고른다.

-- 부품의 SET당 개수. 비어 있으면 SET로 관리하지 않는 부품(서류에 "세트"로 와도 적힌 수량 그대로)
ALTER TABLE parts ADD COLUMN units_per_set int CHECK (units_per_set >= 2);
COMMENT ON COLUMN parts.units_per_set IS
    'SET당 개수. 값이 있으면 SET로 적힌 입고·출고 줄을 수량 × 이 값으로 바꿔 재고에 넣는다. 비면 SET로 관리하지 않는 부품';

-- 품목 줄의 단위. 수량·단가는 환산한 뒤의 값(낱개 기준)이라 재고·결산 계산은 바꾸지 않는다
ALTER TABLE document_items ADD COLUMN raw_unit varchar(20);
ALTER TABLE document_items ADD COLUMN unit_kind varchar(3) CHECK (unit_kind IN ('SET', 'EA'));
ALTER TABLE document_items ADD COLUMN units_per_set int;
COMMENT ON COLUMN document_items.raw_unit IS '서류에 적힌 단위 글자 그대로(SET, 세트, BOX, 개 등). 증빙이라 고치지 않는다';
COMMENT ON COLUMN document_items.unit_kind IS
    '이 줄을 SET로 볼지 낱개로 볼지. 적힌 단위로 정하고, 모르면 비워 두고 관리팀이 고른다. SET면 수량·단가가 낱개 기준으로 바뀌어 있다';
COMMENT ON COLUMN document_items.units_per_set IS
    '표준코드를 정한 그때 그 부품의 SET당 개수. 나중에 부품의 값이 바뀌어도 이 줄은 그때 값으로 환산한 것을 보여 준다';

-- 판독 지시문 두 개에 품목의 "단위" 칸을 더한다. 지시문은 처음 켤 때 settings에 저장되어 코드의 기본값만 바꾸면
-- 이미 쓰던 DB에는 반영되지 않는다(V6·V7·V8·V10과 같은 이유). 관리자가 지시문을 고쳐 기준 문장이 없으면 건드리지 않는다.
--   1) 출력 형식의 품목에 "단위":"" 칸(품번 뒤, 수량 앞). V8이 기준으로 삼은 "수량":0,"단가":0 뒤쪽은 건드리지 않는다
--   2) "운반비·공임 같은 줄도 빼지 않습니다." 앞에 단위를 적힌 그대로 옮기라는 문장
--      (V6·V7·V10이 문장을 끼워 넣은 자리와 겹치지 않게)
UPDATE settings
SET value = replace(replace(value,
                            '"품번":"","수량":0,',
                            '"품번":"","단위":"","수량":0,'),
                    '운반비·공임 같은 줄도 빼지 않습니다. ',
                    '수량 바로 뒤나 단위 칸에 적힌 단위(예: SET, 세트, BOX, 개, EA)는 품목의 단위에 적힌 그대로 쓰고, '
                        || '적혀 있지 않으면 빈 문자열로 둡니다. 단위를 짐작해서 채우지 않습니다. '
                        || '운반비·공임 같은 줄도 빼지 않습니다. '),
    updated_at = now()
WHERE key IN ('ai.ocr_read_prompt', 'ai.read_prompt')
  AND value LIKE '%"품번":"","수량":0,%'
  AND value LIKE '%운반비·공임 같은 줄도 빼지 않습니다. %'
  AND value NOT LIKE '%"단위"%';
