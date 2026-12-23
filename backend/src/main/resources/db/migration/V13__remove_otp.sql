-- 인증 앱(OTP)을 없앤다(2026-12-23 합의). 관리팀도 이메일·비밀번호만으로 들어온다.
-- 인증 앱을 다시 등록하는 데만 쓰던 복구 코드도 함께 없앤다. 예전 수정이력·접속기록의 줄은 그대로 둔다.
DROP TABLE recovery_codes;

ALTER TABLE users
    DROP COLUMN otp_secret,
    DROP COLUMN otp_confirmed_at,
    DROP COLUMN otp_last_step;
