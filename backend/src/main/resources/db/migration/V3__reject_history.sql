-- 문서 반려(BE-5), 접속기록·로그인 끊기(BE-11), 기존 기록 정리(BE-9)에 쓰는 칸.

-- ───────────── 문서 반려(A-05, M-08, R-38) ─────────────
ALTER TABLE documents DROP CONSTRAINT documents_status_check;
ALTER TABLE documents
    ADD CONSTRAINT documents_status_check CHECK (status IN
        ('MECHANIC_PENDING', 'MECHANIC_CANCELLED', 'REVIEW_PENDING', 'CONFIRMED', 'REJECTED')),
    ADD COLUMN rejected_by        bigint      REFERENCES users (id),
    ADD COLUMN rejected_at        timestamptz,
    ADD COLUMN reject_reason      text,
    -- 정비원이 반려 문서를 어떻게 처리했는지. null이면 아직 처리하지 않은 것(근무조 마감을 막는다)
    ADD COLUMN reject_resolution  varchar(20) CHECK (reject_resolution IN ('RESHOT', 'WITHDRAWN')),
    ADD COLUMN reject_resolved_at timestamptz,
    -- 다시 찍은 새 문서가 가리키는 반려 문서
    ADD COLUMN reshoot_of         bigint      REFERENCES documents (id);

-- 확인 기한을 등록 때가 아니라 판독이 끝날 때 정한다(판독 뒤 3분, R-37). 판독 전에는 기한이 없다
ALTER TABLE documents ALTER COLUMN mechanic_deadline_at DROP NOT NULL;

-- ───────────── 로그인 끊기·접속기록(BE-11) ─────────────
-- 사용 중지·비밀번호 변경·역할 변경 때 1씩 올린다. 로그인할 때 값과 다르면 이미 들어와 있던 로그인을 끝낸다
ALTER TABLE users ADD COLUMN session_version int NOT NULL DEFAULT 0;

-- 누가 언제 어디서 들어왔는지(고시 제8조, 1년 이상 보관). 입력한 비밀번호·번호·등록 안 된 이메일은 남기지 않는다
CREATE TABLE login_history (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at         timestamptz NOT NULL,
    user_id    bigint      REFERENCES users (id),
    event      varchar(30) NOT NULL,
    ip         varchar(45),
    user_agent varchar(300)
);
CREATE INDEX ix_login_history_at ON login_history (at DESC);

-- ───────────── 기존 기록 정리(A-09) ─────────────
-- 올린 파일은 보관하지 않고, 정리할 표기만 한 줄씩 남긴다
ALTER TABLE import_candidates
    ADD COLUMN normalized_text varchar(300) NOT NULL DEFAULT '',
    ADD COLUMN part_kind_id    bigint       REFERENCES part_kinds (id),
    ADD COLUMN created_by      bigint       REFERENCES users (id),
    ADD COLUMN created_at      timestamptz  NOT NULL DEFAULT now(),
    ADD CONSTRAINT import_candidates_status_check CHECK (status IN ('PENDING', 'REGISTERED', 'EXCLUDED'));
CREATE UNIQUE INDEX ux_import_candidates_text ON import_candidates (normalized_text);
