# 데이터베이스 안내

## 1. DB 정보

| 항목 | 내용 |
|---|---|
| 종류와 버전 | PostgreSQL 16 |
| 주소와 포트 | `127.0.0.1` (내 PC), 포트 `5434` |
| DB 이름 / 계정 | `jeju` / `jeju` |
| 접속 정보 파일 | `backend/data/postgres.env` (`npm run db:setup`이 자동으로 만듦. 비밀번호는 PC마다 다름) |

## 2. VS Code로 접속하기

| 순서 | 할 일 | 성공하면 보이는 것 |
|---|---|---|
| 1 | Git Bash에서 `npm run db:start` 실행 | `PostgreSQL 준비됨` |
| 2 | VS Code 확장에서 `PostgreSQL`(만든 곳 Microsoft) 설치 | 왼쪽에 PostgreSQL 아이콘 (확인 전) |
| 3 | `backend/data/postgres.env`를 열어 `DB_PASSWORD=` 뒤의 값 복사 | - |
| 4 | PostgreSQL 아이콘 → 새 연결에 주소 · 포트 · DB 이름 · 계정 · 비밀번호 입력 | 연결 목록에 `jeju` (확인 전) |
| 5 | 새 쿼리 창에서 `SELECT code, name FROM parts LIMIT 10;` 실행 | 부품 코드와 이름 10행 (확인 전) |

## 3. 전체 구조

서류 한 장(`documents`)이 중심입니다. 화살표는 "가리킨다"는 뜻입니다.

```mermaid
flowchart LR
    documents["documents<br/>서류"] --> photos["photos<br/>사진"]
    documents --> users["users<br/>사용자"]
    documents --> vendors["vendors<br/>거래처"]
    documents --> vehicles["vehicles<br/>차량"]
    vehicles --> vehicle_types["vehicle_types<br/>차종"]
    document_items["document_items<br/>서류의 품목 줄"] --> documents
    document_items --> parts["parts<br/>부품"]
    parts --> part_kinds["part_kinds<br/>부품종류"]
    reading_jobs["reading_jobs<br/>판독 작업"] --> documents
    shift_closings["shift_closings<br/>근무조 마감"] --> users
```

## 4. 테이블 설명

| 테이블 | 한글 이름 | 1행은 무엇인가 |
|---|---|---|
| `users` | 사용자 | 로그인할 수 있는 정비원 또는 관리팀 1명 |
| `recovery_codes` | 복구 코드 | 인증 앱을 못 쓸 때 쓰는 코드 1개 (되돌릴 수 없는 값으로 저장) |
| `login_history` | 접속기록 | 누가 언제 어디서 들어왔는지 1건 |
| `documents` | 서류 | 정비원이 등록한 서류 1장 |
| `document_items` | 품목 줄 | 서류에 적힌 품목 1줄 |
| `photos` | 사진 | 올린 서류 사진 1장 (사진 파일은 DB 밖에 있음) |
| `doc_no_counters` | 문서번호 순번 | 하루 1행. 그날 마지막으로 쓴 번호 |
| `reading_jobs` | 판독 작업 | 사진 판독 또는 AI 추천 작업 1건 |
| `vehicle_types` | 차종 | 차종 1개 |
| `vehicles` | 차량 | 버스 1대 |
| `vendors` | 거래처 | 거래처 1곳 |
| `vendor_aliases` | 거래처 다른 표기 | 서류에 적히는 거래처 이름의 다른 표기 1개 |
| `part_kinds` | 부품종류 | 같은 기능의 부품 묶음 1개 (예: 브레이크 패드(전륜)) |
| `parts` | 부품 | 표준코드 1개 (예: `BRK-E1-001`) |
| `part_vehicle_types` | 부품의 적용 차종 | 부품 하나가 맞는 차종 1개 |
| `part_numbers` | 품번 | 부품에 붙은 품번 1개. 부품 하나에 여러 개일 수 있음 |
| `aliases` | 별칭 | 서류에 적힌 품명 표기 1개와 그 부품종류 |
| `synonyms` | 줄임말 | 글자를 바꾸는 규칙 1개 |
| `import_candidates` | 기존 기록 정리 후보 | 예전 엑셀 대장에서 뽑은 정리할 표기 1개 |
| `shift_closings` | 근무조 마감 | 정비원 1명의 하루 근무조 마감 1건 |
| `audit_logs` | 수정이력 | 누가 언제 무엇을 바꿨는지 1건 |
| `settings` | 설정 | 관리자 화면에서 바꾸는 설정값 1개 |
| `stock_view` | 재고 현황 (뷰) | 부품 1개의 현재 재고. 저장하지 않고 볼 때마다 계산함 |

## 5. 칼럼 설명

### photos 사진

| 칼럼 | 뜻 | 비어 있으면 |
|---|---|---|
| `id` | 사진 번호 (자동). `documents.photo_id`가 이 값을 가리킴 | - |
| `storage_key` | 사진 파일 위치. 개발은 `backend/data/photos/` 아래, 운영은 Azure Blob에서 이 이름으로 찾음 | - |
| `content_type` | 파일 종류 (예: `image/jpeg`) | - |
| `size_bytes` | 파일 크기 (바이트) | - |
| `uploaded_by` | 올린 정비원 (`users.id`) | - |
| `uploaded_at` | 올린 시각 | - |

(나머지 테이블은 양식을 정한 뒤 작성 예정)

## 6. 바꿀 때 주의할 점

- **구조를 바꿀 때는 새 파일을 추가합니다.** `backend/src/main/resources/db/migration/`에 다음 번호로 만듭니다(지금 마지막은 `V4`이니 `V5__설명.sql`). 이미 있는 `V1`~`V4`를 고치면 백엔드가 켜지지 않습니다.
- **DB에서 값을 직접 고치지 않습니다.** 화면에서 바꿔야 수정이력(`audit_logs`)이 남습니다.
- **재고 숫자를 고치는 칸은 없습니다.** 재고는 `stock_view`가 기초재고와 승인된 서류로 계산합니다. 재고가 틀리면 서류를 확인합니다.
