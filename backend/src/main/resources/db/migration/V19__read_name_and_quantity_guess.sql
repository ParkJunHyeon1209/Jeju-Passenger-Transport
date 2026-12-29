-- 출고 판독에서 서버가 고친 품명과 확인이 필요한 수량을 줄마다 남긴다(2026-12-29, 출고 줄 정확도 개선).
-- 예전 줄은 고친 적이 없으므로 비워 두고 false로 둔다.
ALTER TABLE document_items ADD COLUMN read_name varchar(300);
COMMENT ON COLUMN document_items.read_name IS
    '사진에서 읽은 품명 글자 그대로(챙바). 등록된 이름과 아주 비슷해 raw_name을 그 이름(챔바)으로 고친 줄에만 있다. 고치지 않았으면 비어 있다';
ALTER TABLE document_items ADD COLUMN quantity_guessed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN document_items.quantity_guessed IS
    '수량을 OCR이 읽지 못해 AI가 사진에서 읽은 값만 있는지. true면 사진과 대조해야 하고, 관리팀이 수량을 저장하면 false가 된다';
