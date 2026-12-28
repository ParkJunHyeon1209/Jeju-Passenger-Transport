-- V17을 2026-12-28에 고쳤다(#159). 한 번 적용한 파일이 바뀌면 Flyway가 "파일이 바뀌었다"며 서버를 켜지 않으므로,
-- 고치기 전 V17을 이미 적용한 DB(staging, 개발 PC)는 적혀 있는 V17의 지문(checksum)만 새 값으로 맞춘다.
-- 단위 없이 승인된 오일류 출고가 있으면 unit_confirmed에 빈 값이 들어가 실패하던 것을 COALESCE로 고쳤다.
-- 고친 곳은 예전 V17이라면 실패했을 줄에만 영향을 주어, 이미 적용된 DB의 결과는 고치기 전과 같다.
-- 지문이 고치기 전 값과 정확히 같을 때만 바꾸므로, 다른 파일이나 다르게 고친 V17은 전처럼 막힌다.
DO $$
BEGIN
    IF to_regclass('flyway_schema_history') IS NOT NULL THEN
        UPDATE flyway_schema_history SET checksum = 1106607752 WHERE version = '17' AND checksum = -68785413;
    END IF;
END $$;
