-- 단가 오차 기준을 30%에서 11%로 바꾼다(PRD v0.27·v0.28 7장 마-2). 30%로 두면 11~30% 차이가 표시되지 않는다.
-- 기준은 처음 켤 때 settings에 저장되어 코드의 기본값만 바꾸면 이미 쓰던 DB에는 반영되지 않는다(V10과 같은 이유).
-- 서버 관리자가 설정 화면에서 직접 정한 값(updated_by가 있음)은 30이어도 건드리지 않는다.
UPDATE settings
SET value = '11',
    description = '단가 오차 기준(%). 입고 단가가 직전단가와 이 비율보다 많이 다르면 단가 오차로 표시(승인은 막지 않음)',
    updated_at = now()
WHERE key = 'price.tolerance_percent'
  AND value = '30'
  AND updated_by IS NULL;
