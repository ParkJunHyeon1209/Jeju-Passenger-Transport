-- 정비원이 찍은 원본 사진도 증빙으로 보관한다(2026-12-29, PRD R-11). 화면과 판독은 지금처럼 줄인 사진(storage_key)을 쓴다.
-- 예전 사진은 화면에서 줄인 것만 올라와 원본이 없으므로 비워 둔다.
ALTER TABLE photos ADD COLUMN original_key varchar(300) UNIQUE;
COMMENT ON COLUMN photos.original_key IS
    '정비원이 찍은 원본 사진이 사진 저장소(photos 컨테이너)에 저장된 위치(original/2026/12/29/….jpg). 증빙으로 보관만 하고 화면과 판독에는 쓰지 않는다. 비어 있으면 원본 없이 줄인 사진만 있는 서류다';
