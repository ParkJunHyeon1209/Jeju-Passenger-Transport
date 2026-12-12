-- BE-1 로그인: 비밀번호 + 관리팀만 인증 앱(OTP), 여러 번 틀리면 잠금, 복구 코드.
-- 비밀번호·복구 코드는 되돌릴 수 없는 값으로만, 인증 앱 비밀값은 암호화해서만 저장한다(고시 제7조제1항).

ALTER TABLE users
    -- null이면 아직 비밀번호를 받지 못한 사람(관리팀이 임시 비밀번호를 발급해야 들어올 수 있음)
    ADD COLUMN password_hash            varchar(100),
    ADD COLUMN password_temporary       boolean NOT NULL DEFAULT false,
    ADD COLUMN temp_password_expires_at timestamptz,
    ADD COLUMN password_changed_at      timestamptz,
    ADD COLUMN login_fail_count         int     NOT NULL DEFAULT 0,
    -- null이 아니면 잠긴 계정. 시간이 지나도 저절로 풀리지 않는다(안내서 65쪽: 본인 확인 뒤 해제)
    ADD COLUMN locked_at                timestamptz,
    ADD COLUMN otp_secret               varchar(500),
    ADD COLUMN otp_confirmed_at         timestamptz,
    -- 마지막으로 쓴 6자리 번호의 시각 칸. 같은 번호를 두 번 쓰지 못하게 한다
    ADD COLUMN otp_last_step            bigint;

CREATE TABLE recovery_codes (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id   bigint      NOT NULL REFERENCES users (id),
    code_hash varchar(64) NOT NULL,
    used_at   timestamptz,
    UNIQUE (user_id, code_hash)
);
