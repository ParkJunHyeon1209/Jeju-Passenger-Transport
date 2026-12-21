-- 입고·출고 서류를 모두 구글 Vision으로 읽고 PaddleOCR(OCR 서버)은 쓰지 않기로 해서(2026-12-21),
-- 글자 못 읽음 기준을 입고·출고 같은 값 하나(ocr.min_confidence_percent)로 합친다.
-- 설정은 처음 켤 때 settings에 저장되어 코드의 기본값만 바꾸면 이미 쓰던 DB에는 반영되지 않는다(V5~V8과 같은 이유).
-- 표 구조는 바꾸지 않는다.

-- 예전 PaddleOCR 기준(86)이 그대로 남아 있으면 구글 기준으로 바꾼다. 관리자가 구글 기준(출고)을 고쳐 두었으면 그 값을,
-- 아니면 75를 쓴다. 관리자가 86이 아닌 값으로 고친 기준은 건드리지 않는다.
UPDATE settings
SET value      = COALESCE((SELECT NULLIF(trim(o.value), '')
                           FROM settings o
                           WHERE o.key = 'ocr.outbound_min_confidence_percent'), '75'),
    updated_at = now()
WHERE key = 'ocr.min_confidence_percent'
  AND trim(value) = '86';

-- 더는 쓰지 않는 설정 줄: OCR 서버 주소, 출고 OCR 고르기, 출고만의 구글 기준(위에서 합침).
-- 바꾼 이력은 수정이력(audit_logs)에 그때 값으로 남아 있어 지워도 예전 판단 근거는 그대로 보인다.
DELETE FROM settings
WHERE key IN ('ocr.base_url', 'ocr.outbound_engine', 'ocr.outbound_min_confidence_percent');
