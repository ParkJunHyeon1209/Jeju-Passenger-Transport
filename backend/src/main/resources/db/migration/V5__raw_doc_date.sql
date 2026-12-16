-- 서류에 적힌 일자 글자. 연도가 없는 일자("12/3")는 서버가 연도를 붙여 doc_date에 넣으므로, 무엇을 보고 붙였는지와
-- 왜 빈칸인지("17월30일")를 판독 원문(1년 뒤 지움)과 상관없이 남긴다. 이 칼럼이 생기기 전 문서는 비어 있다.
ALTER TABLE documents ADD COLUMN raw_doc_date text;

COMMENT ON COLUMN documents.raw_doc_date IS
    '서류에 적힌 일자 글자 그대로(예: 12/3). 날짜로 바꾼 값은 doc_date. 읽은 글자가 없거나 예전 문서면 비어 있음';

-- 판독 지시문은 처음 켤 때 settings에 저장되어 코드의 기본값만 바꾸면 이미 쓰던 DB에는 반영되지 않는다.
-- 일자를 YYYY-MM-DD로 쓰라고 하면 AI가 없는 연도를 지어낼 수 있어, 저장된 지시문에서도 그 부분만 바꾼다.
UPDATE settings
SET value = replace(replace(value, '"일자":"YYYY-MM-DD"', '"일자":""'),
                    '공급받는자(제주여객) 칸은 거래처가 아닙니다. ',
                    '공급받는자(제주여객) 칸은 거래처가 아닙니다. '
                        || '일자는 서류에 적힌 글자 그대로 씁니다(예: 12/3, 2026.12.03). 적혀 있지 않은 연도는 붙이지 않습니다. '),
    updated_at = now()
WHERE key IN ('ai.read_prompt', 'ai.ocr_read_prompt')
  AND value LIKE '%"일자":"YYYY-MM-DD"%';
