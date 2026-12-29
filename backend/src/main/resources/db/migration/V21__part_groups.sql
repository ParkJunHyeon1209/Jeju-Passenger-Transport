-- 표준코드의 앞 세 글자(BRK 등)를 부품군과 이어 둔다(2026-12-29). 전에는 부품군 이름만 part_kinds에 있어, 부품을 추가할 때 코드를 외워 적어야 했다.
-- 빈 DB에서 시작해도 고를 수 있도록 지금 표준코드에 쓰는 11개를 처음 값으로 넣는다.
CREATE TABLE part_groups (
    id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code varchar(3)  NOT NULL UNIQUE CHECK (code ~ '^[A-Z]{3}$'),
    name varchar(50) NOT NULL UNIQUE
);
COMMENT ON TABLE part_groups IS '부품군. 부품종류의 part_group이 name을, 표준코드의 앞 세 글자가 code를 가리킨다';
COMMENT ON COLUMN part_groups.code IS '표준코드 앞 세 글자(영문 대문자). 이미 만든 표준코드에 들어 있으므로 바꾸지 않는다';

INSERT INTO part_groups (code, name)
VALUES ('BRK', '브레이크'),
       ('DRV', '동력전달'),
       ('OIL', '오일·윤활'),
       ('FLT', '필터'),
       ('ENG', '엔진'),
       ('EXH', '배기·후처리'),
       ('SUS', '현가·조향'),
       ('ELC', '전기·등화'),
       ('EVP', '전기버스 전용'),
       ('AIR', '공압·에어'),
       ('BDY', '차체·기타');
