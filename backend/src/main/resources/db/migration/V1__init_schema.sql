-- 제주여객 정비 부품 재고 관리 서비스 · 초기 스키마
-- 기준: PRD v0.12 9장 다(테이블 설계 초안). 테이블·열 이름은 영문 snake_case(R-03).
-- 정해진 값(역할·상태·매핑방법 등)은 영문 코드로 저장하고 CHECK 제약으로 지킨다(8장 데이터 정합성, R-25).
-- 화면 표시용 한글 이름은 백엔드 enum 한 곳에서 정의하고 /api/meta/codes 로 내려준다.
-- 시각은 모두 timestamptz, 업무 날짜(서류 일자·근무조 날짜)는 date(Asia/Seoul 기준).

-- ───────────── 사용자 ─────────────
CREATE TABLE users (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name            varchar(50)  NOT NULL,
    -- 등록된 이메일만 로그인(R-01). 대소문자 차이로 중복 등록되지 않게 소문자로만 저장
    email           varchar(200) NOT NULL UNIQUE CHECK (email = lower(email)),
    role            varchar(20)  NOT NULL CHECK (role IN ('MECHANIC', 'ADMIN')),
    is_server_admin boolean      NOT NULL DEFAULT false,
    shift_type      varchar(10)  CHECK (shift_type IN ('DAY', 'NIGHT')),
    active          boolean      NOT NULL DEFAULT true,
    created_at      timestamptz  NOT NULL DEFAULT now()
);

-- ───────────── 기준 정보 ─────────────
CREATE TABLE vehicle_types (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- 표준코드의 "적용" 자리에 쓰는 2글자(E1, D2 등)
    code       varchar(10)  NOT NULL UNIQUE,
    name       varchar(100) NOT NULL UNIQUE,
    powertrain varchar(10)  NOT NULL CHECK (powertrain IN ('ELECTRIC', 'DIESEL')),
    maker      varchar(50),
    segment    varchar(50),
    active     boolean      NOT NULL DEFAULT true
);

CREATE TABLE vehicles (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- 차량번호는 공백을 지운 형태로 저장(79아3100)
    plate_no        varchar(20) NOT NULL UNIQUE CHECK (plate_no !~ '\s'),
    vehicle_type_id bigint      NOT NULL REFERENCES vehicle_types (id),
    model_year      int         NOT NULL,
    active          boolean     NOT NULL DEFAULT true
);

CREATE TABLE vendors (
    id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name   varchar(100) NOT NULL UNIQUE,
    active boolean      NOT NULL DEFAULT true
);

-- 서류에 적히는 거래처 이름의 다른 표기((주)한라부품상사, 한라부품 등)
CREATE TABLE vendor_aliases (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    vendor_id bigint       NOT NULL REFERENCES vendors (id),
    alias     varchar(100) NOT NULL,
    UNIQUE (vendor_id, alias)
);

-- 부품종류(브레이크 패드(전륜) 등). 부품군은 부품종류마다 하나이므로 여기에 둔다(R-04)
CREATE TABLE part_kinds (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name       varchar(100) NOT NULL UNIQUE,
    part_group varchar(50)  NOT NULL
);

-- 표준코드(부품군-적용-번호, 예: BRK-E1-001)
CREATE TABLE parts (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code          varchar(30)   NOT NULL UNIQUE,
    name          varchar(200)  NOT NULL,
    part_kind_id  bigint        NOT NULL REFERENCES part_kinds (id),
    -- 적용범위: ALL 공통, POWERTRAIN 동력원, TYPE 차종, TYPE_YEAR 차종+연식
    scope         varchar(20)   NOT NULL CHECK (scope IN ('ALL', 'POWERTRAIN', 'TYPE', 'TYPE_YEAR')),
    powertrain    varchar(10)   CHECK (powertrain IN ('ELECTRIC', 'DIESEL')),
    year_from     int,
    year_to       int,
    unit          varchar(10)   NOT NULL,
    safety_stock  numeric(12, 2) NOT NULL DEFAULT 0,
    -- 기초재고: 설정 stock.opening_base_date 시점 값. 운영 시작 뒤에는 바꾸지 않는다(7장 바, R-32)
    opening_stock numeric(12, 2) NOT NULL DEFAULT 0,
    -- 초기 직전단가(프로토타입 값). 단가 오차 판단은 "가장 최근 확정 입고 단가"를 조회해 쓰고, 없을 때만 이 값을 쓴다
    last_price    numeric(14, 2),
    active        boolean       NOT NULL DEFAULT true,
    CHECK (scope <> 'POWERTRAIN' OR powertrain IS NOT NULL)
);

-- 적용범위가 차종 또는 차종+연식인 코드의 적용 차종(R-06)
CREATE TABLE part_vehicle_types (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    part_id         bigint NOT NULL REFERENCES parts (id),
    vehicle_type_id bigint NOT NULL REFERENCES vehicle_types (id),
    UNIQUE (part_id, vehicle_type_id)
);

-- 품번: 표준코드와 1대 다(2026-12-10 결정). vendor_id가 있으면 그 거래처 명세서에서만 연결
CREATE TABLE part_numbers (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    part_id   bigint      NOT NULL REFERENCES parts (id),
    part_no   varchar(50) NOT NULL,
    vendor_id bigint      REFERENCES vendors (id)
);
-- 같은 품번이 두 코드에 붙지 않게: 공백·대소문자를 무시하고 (품번, 거래처) 유일. 거래처 없음끼리도 같다고 본다
CREATE UNIQUE INDEX ux_part_numbers_no_vendor
    ON part_numbers (upper(regexp_replace(part_no, '\s', '', 'g')), vendor_id) NULLS NOT DISTINCT;

-- 별칭(표기 사전): 원문 품명 표기 → 부품종류. 고정코드가 있으면 그 코드로 바로 정함
CREATE TABLE aliases (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    alias_text      varchar(200) NOT NULL,
    -- 공백을 지우고 영문을 대문자로 맞춘 값(7장 라). 비교는 이 값으로만 한다
    normalized_text varchar(200) NOT NULL,
    part_kind_id    bigint       NOT NULL REFERENCES part_kinds (id),
    fixed_part_id   bigint       REFERENCES parts (id),
    fixed_vendor_id bigint       REFERENCES vendors (id),
    source          varchar(20)  NOT NULL CHECK (source IN ('INITIAL', 'OPERATION')),
    active          boolean      NOT NULL DEFAULT true,
    created_by      bigint       REFERENCES users (id),
    created_at      timestamptz  NOT NULL DEFAULT now(),
    -- 같은 표기라도 일반 별칭과 거래처 고정 별칭은 함께 둘 수 있다
    CONSTRAINT ux_aliases_text_vendor UNIQUE NULLS NOT DISTINCT (normalized_text, fixed_vendor_id)
);

-- 줄임말: 기존 기록 정리 때 표기를 묶는 바꾸기 규칙(위에서부터 차례로)
CREATE TABLE synonyms (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    from_text  varchar(50)  NOT NULL,
    to_text    varchar(50)  NOT NULL,
    sort_order int          NOT NULL,
    note       varchar(200)
);

-- ───────────── 문서 ─────────────
CREATE TABLE photos (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    storage_key  varchar(300) NOT NULL UNIQUE,
    content_type varchar(100) NOT NULL,
    size_bytes   bigint       NOT NULL,
    uploaded_by  bigint       NOT NULL REFERENCES users (id),
    uploaded_at  timestamptz  NOT NULL DEFAULT now()
);

-- 문서번호 일련번호. 날짜 행을 잠가(upsert) 다음 번호를 매겨 중복을 막는다(R-12)
CREATE TABLE doc_no_counters (
    day      date PRIMARY KEY,
    last_seq int  NOT NULL
);

CREATE TABLE documents (
    id                    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- 업무 번호: D + 등록일 YYMMDD + - + 하루 일련번호 3자리(D261124-003)
    doc_no                varchar(20)  NOT NULL UNIQUE,
    direction             varchar(3)   NOT NULL CHECK (direction IN ('IN', 'OUT')),
    -- 판독한 문서종류 원문(거래명세서, 정비일지 등). 구분 오류 판단에 씀
    doc_type              varchar(50),
    vendor_id             bigint       REFERENCES vendors (id),
    raw_vendor            varchar(200),
    vehicle_id            bigint       REFERENCES vehicles (id),
    raw_plate             varchar(50),
    doc_date              date,
    -- 출고 문서의 근무조 날짜(마감·확인 기한 계산용)
    shift_date            date,
    photo_id              bigint       NOT NULL REFERENCES photos (id),
    registered_by         bigint       NOT NULL REFERENCES users (id),
    registered_at         timestamptz  NOT NULL,
    status                varchar(20)  NOT NULL CHECK (status IN ('MECHANIC_PENDING', 'MECHANIC_CANCELLED', 'REVIEW_PENDING', 'CONFIRMED')),
    read_status           varchar(10)  NOT NULL CHECK (read_status IN ('WAITING', 'READING', 'DONE', 'FAILED')),
    read_error            text,
    -- 정비원 확인 기한. 등록 순간의 설정값으로 계산해 둔다(나중에 설정이 바뀌어도 이 문서의 기한은 그대로)
    mechanic_deadline_at  timestamptz  NOT NULL,
    mechanic_confirmed_at timestamptz,
    -- 기한이 지나 자동으로 넘어간 문서(정비원 미확인 표시)
    auto_forwarded        boolean      NOT NULL DEFAULT false,
    approved_by           bigint       REFERENCES users (id),
    approved_at           timestamptz,
    cancel_reason         text,
    updated_at            timestamptz  NOT NULL DEFAULT now(),
    -- 낙관적 잠금: 같은 문서를 두 사람이 고치면 나중 저장을 거부(8장 신뢰성)
    version               bigint       NOT NULL DEFAULT 0
);
CREATE INDEX ix_documents_status ON documents (status);
CREATE INDEX ix_documents_registered_by ON documents (registered_by, registered_at DESC);
CREATE INDEX ix_documents_shift ON documents (registered_by, shift_date);

CREATE TABLE document_items (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id     bigint        NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    line_no         int           NOT NULL,
    -- 원문품명은 증빙이므로 고치지 않는다
    raw_name        varchar(300)  NOT NULL,
    raw_part_no     varchar(100),
    part_kind_id    bigint        REFERENCES part_kinds (id),
    part_id         bigint        REFERENCES parts (id),
    mapping_method  varchar(30)   NOT NULL CHECK (mapping_method IN (
        'PART_NO_MATCH', 'REGISTERED_MATCH', 'REGISTERED_WITH_VEHICLE', 'AI_APPROVED', 'MANAGER_SELECTED',
        'CANDIDATE_REQUIRED', 'AI_RECOMMENDED', 'NO_RECOMMENDATION', 'UNREGISTERED',
        'VEHICLE_UNKNOWN', 'NO_TYPE_CODE', 'READ_FAILED')),
    -- AI 추천 부품종류 이름 1~3개(JSON 배열)
    recommendations jsonb,
    quantity        numeric(12, 2),
    unit_price      numeric(14, 2),
    not_part        boolean       NOT NULL DEFAULT false,
    UNIQUE (document_id, line_no)
);
CREATE INDEX ix_document_items_part ON document_items (part_id);

-- 비동기 판독 작업과 판독 로그(AI 응답 원문 보존)
CREATE TABLE reading_jobs (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id  bigint      NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    kind         varchar(10) NOT NULL CHECK (kind IN ('READ', 'RECOMMEND')),
    mode         varchar(12) NOT NULL CHECK (mode IN ('AI', 'SIMULATION')),
    status       varchar(10) NOT NULL CHECK (status IN ('PENDING', 'RUNNING', 'DONE', 'FAILED')),
    attempts     int         NOT NULL DEFAULT 0,
    requested_by bigint      REFERENCES users (id),
    created_at   timestamptz NOT NULL DEFAULT now(),
    started_at   timestamptz,
    finished_at  timestamptz,
    error        text,
    ai_raw       jsonb
);
CREATE INDEX ix_reading_jobs_pending ON reading_jobs (status, created_at);
CREATE INDEX ix_reading_jobs_document ON reading_jobs (document_id);

-- ───────────── 근무조 마감 ─────────────
CREATE TABLE shift_closings (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id      bigint      NOT NULL REFERENCES users (id),
    shift_date   date        NOT NULL,
    shift_type   varchar(10) NOT NULL CHECK (shift_type IN ('DAY', 'NIGHT')),
    -- 정비원: REGISTERED_ALL 등록 완료 / NO_USAGE 사용 없음, 관리팀: DAY_OFF 휴무 / ADMIN_CONFIRMED 관리팀 확인
    result       varchar(20) NOT NULL CHECK (result IN ('REGISTERED_ALL', 'NO_USAGE', 'DAY_OFF', 'ADMIN_CONFIRMED')),
    -- 마감 순간의 출고 건수(사실 기록)
    out_count    int         NOT NULL DEFAULT 0,
    closed_at    timestamptz NOT NULL,
    processed_by bigint      REFERENCES users (id),
    note         text,
    UNIQUE (user_id, shift_date)
);

-- ───────────── 수정이력 ─────────────
CREATE TABLE audit_logs (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    at           timestamptz  NOT NULL DEFAULT now(),
    action       varchar(40)  NOT NULL,
    target_type  varchar(30)  NOT NULL,
    target_id    bigint,
    -- 화면에서 펼치기 전에 무엇에 대한 줄인지 알아보게 하는 이름(문서번호, 별칭 표기 등)
    target_label varchar(200),
    -- 문서·품목 이력을 문서 단위로 모아 보기 위한 열(A-12)
    document_id  bigint,
    field        varchar(50),
    before_value text,
    after_value  text,
    reason       text,
    detail       jsonb,
    -- null이면 시스템(자동 넘김 등)
    user_id      bigint REFERENCES users (id)
);
CREATE INDEX ix_audit_logs_document ON audit_logs (document_id, at);
CREATE INDEX ix_audit_logs_target ON audit_logs (target_type, target_id, at);

-- ───────────── 기존 기록 정리(A-09, 2순위. 기능은 다음 단계) ─────────────
CREATE TABLE import_candidates (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    group_key      varchar(200) NOT NULL,
    type           varchar(20)  NOT NULL,
    source_name    varchar(200),
    raw_text       varchar(300) NOT NULL,
    raw_part_no    varchar(100),
    count          int          NOT NULL DEFAULT 1,
    suggested_kind varchar(100),
    status         varchar(20)  NOT NULL,
    exclude_reason text,
    processed_by   bigint       REFERENCES users (id),
    processed_at   timestamptz
);

-- ───────────── 설정 ─────────────
-- 비밀값(API 키)은 넣지 않고 환경변수로 둔다(R-19)
CREATE TABLE settings (
    key         varchar(100) PRIMARY KEY,
    value       text,
    description text,
    updated_by  bigint REFERENCES users (id),
    updated_at  timestamptz NOT NULL DEFAULT now()
);

-- ───────────── 재고 현황(뷰) ─────────────
-- 현재고 = 기초재고 + 확정 입고 합 − 확정 출고 합. 확정 문서만, 부품 아님 줄 제외(7장 마 1).
-- 재고를 따로 차감·복원하지 않고 매번 계산하므로 승인 취소된 문서는 자동으로 빠진다(R-14).
CREATE VIEW stock_view AS
WITH moves AS (
    SELECT di.part_id,
           SUM(CASE WHEN d.direction = 'IN'  THEN di.quantity ELSE 0 END) AS qty_in,
           SUM(CASE WHEN d.direction = 'OUT' THEN di.quantity ELSE 0 END) AS qty_out
    FROM document_items di
             JOIN documents d ON d.id = di.document_id
    WHERE d.status = 'CONFIRMED'
      AND di.not_part = false
      AND di.part_id IS NOT NULL
      AND di.quantity IS NOT NULL
    GROUP BY di.part_id
)
SELECT p.id                                                         AS part_id,
       p.opening_stock                                              AS opening,
       COALESCE(m.qty_in, 0)                                        AS confirmed_in,
       COALESCE(m.qty_out, 0)                                       AS confirmed_out,
       p.opening_stock + COALESCE(m.qty_in, 0) - COALESCE(m.qty_out, 0) AS on_hand,
       CASE
           WHEN p.opening_stock + COALESCE(m.qty_in, 0) - COALESCE(m.qty_out, 0) < 0 THEN 'NEGATIVE'
           WHEN p.opening_stock + COALESCE(m.qty_in, 0) - COALESCE(m.qty_out, 0) < p.safety_stock THEN 'SHORTAGE'
           ELSE 'NORMAL'
           END                                                      AS status
FROM parts p
         LEFT JOIN moves m ON m.part_id = p.id;
