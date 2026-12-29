# 데이터베이스 안내

## 개요

DB에 무엇이 어디에 남는지 보여 주는 지도입니다. 이 문서는 두 가지 질문에 답합니다.

- **화면에서 본 이 값은 DB 어디에 있나?** → 4장 테이블 목록, 6장 이럴 때 여기를 본다
- **이 값을 DB에서 직접 바꿔도 되나?** → 6장, 7장 바꿀 때 주의할 점

칼럼 하나하나의 뜻은 이 문서가 아니라 DB 안 설명에 둡니다(4장).

## 1. DB 정보

| 항목 | 내용 |
|---|---|
| 종류와 버전 | PostgreSQL 16 |
| 주소와 포트 | `127.0.0.1` (내 PC), 포트 `5434` |
| DB 이름 / 계정 | `jeju` / `jeju` |
| 접속 정보 파일 | `backend/data/postgres.env` (`npm run setup`이 자동으로 만듦. 비밀번호는 PC마다 다름) |

## 2. VS Code로 접속하기

VS Code 확장 `PostgreSQL`(만든 곳 Microsoft, 이름 `ms-ossdata.vscode-pgsql`)로 접속합니다. 메뉴 이름은 한국어 화면 · 확장 1.36.0 기준입니다.

**VS Code를 한국어로 바꾸기** (영어 화면일 때만)

| 순서 | 할 일 | 화면에서 보이는 것 |
|---|---|---|
| 1 | `Ctrl+Shift+X` → 검색 칸에 `Korean` → **Korean Language Pack for Visual Studio Code**(만든 곳 Microsoft) **Install** | 오른쪽 아래에 언어를 바꾸고 다시 시작할지 묻는 알림 |
| 2 | 알림의 **Change Language and Restart** (알림을 놓쳤으면 `Ctrl+Shift+P` → `Configure Display Language` → `한국어`) | VS Code가 다시 켜지고 메뉴가 한국어 |

**접속하기**

| 순서 | 할 일 | 화면에서 보이는 것 · 뜻 |
|---|---|---|
| 1 | 저장소 맨 위에서 `npm run db:start` 실행 | `PostgreSQL 준비됨` |
| 2 | VS Code에서 `Ctrl+Shift+X` | 왼쪽에 **확장** 목록 |
| 3 | 검색 칸에 `PostgreSQL` → 만든 곳이 Microsoft인 것을 골라 **설치** | 설치가 끝나면 `Ctrl+Alt+D`로 PostgreSQL 창이 열림 |
| 4 | `Ctrl+Alt+D`로 PostgreSQL 창 열기 → 위쪽 **연결** 제목 줄 오른쪽의 🔌 **새 연결 추가** 아이콘 | 연결 정보 칸이 있는 창 |
| 5 | 창의 칸을 위에서부터 채움<br>**서버 이름** `127.0.0.1`<br>**인증 유형** 암호<br>**사용자 이름** `jeju`<br>**암호** `backend/data/postgres.env`(탐색기 `backend` → `data`)의 `DB_PASSWORD=` 줄에서 `=` 뒤 글자<br>**암호 저장** 체크<br>**데이터베이스 이름** `jeju`<br>**연결 이름** 아무 이름(예: `jeju 개발`)<br>**서버 그룹** 그대로(`서버`)<br>**고급** → **포트** `5434` | 포트는 꼭 `5434`로 바꿔야 함(안 바꾸면 연결이 거부됨)<br>인증 유형의 다른 선택지(Microsoft Entra ID · AWS IAM · No Password)는 클라우드 DB용<br>연결 이름 · 서버 그룹은 왼쪽 목록에 보이는 이름일 뿐 접속에는 안 씀<br>암호는 PC마다 다름. 채팅이나 GitHub에 올리지 않기 |
| 6 | 창 아래 **연결 테스트** | `연결 성공`이 나오면 다음으로. 실패하면 5번의 포트 · 암호 · 데이터베이스 이름을 다시 확인 |
| 7 | **저장 및 연결** | 왼쪽 연결 목록에 서버 그룹 `서버` 아래 5번의 연결 이름 |
| 8 | 연결 이름 → Databases → `jeju` → Schemas → `public` → Tables를 차례로 펼침 | 테이블 목록 (`aliases`, `documents` …) |
| 9 | 행을 보려는 테이블(예: `parts`)에서 마우스 오른쪽 → **상위 1,000개 선택** | 아래에 앞 1,000행 |
| 10 | 값을 표로 보며 고치려면 같은 자리에서 **데이터 편집** | IntelliJ처럼 표로 열림 |

- 테이블 이름을 두 번 누르면 행이 아니라 칼럼 목록만 펼쳐집니다(IntelliJ와 다름). 행은 9번이나 10번으로 봅니다.
- 직접 SQL을 쓰려면 연결 이름에서 마우스 오른쪽 → **새 쿼리** → SQL 입력 → `Ctrl+Shift+E`(쿼리 실행)
- 연결이 거부되면 개발 DB가 꺼져 있거나 포트가 `5434`가 아닌 것입니다. 1번과 포트를 다시 확인합니다.
- 값은 화면에서 바꾸는 것이 원칙입니다(7장). **데이터 편집**은 개발 DB에서만 씁니다.

## 3. 전체 구조

서류 한 장(`documents`)이 중심입니다. 화살표는 "가리킨다"는 뜻입니다.
**재고는 그림에 없습니다.** 재고는 어느 테이블에도 숫자로 저장하지 않고, 볼 때마다 `stock_view`가 계산합니다.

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

## 4. 테이블 목록

칼럼 하나하나의 뜻은 **DB 안 설명(COMMENT)**에 둡니다. DB 도구에서 테이블이나 칼럼에 마우스를 올리면 보이고, 접속하지 않을 때는 `backend/src/main/resources/db/migration/`의 파일에서 `COMMENT ON`을 찾습니다.

화면 이름은 실제 메뉴에 보이는 말입니다. "화면 없음"은 화면에서 보거나 고칠 수 없고 DB에서만 볼 수 있다는 뜻입니다.

| 테이블 | 한글 이름 | 보이는 화면 |
|---|---|---|
| `documents` | 서류 | 정비원 [홈]·[등록 내역], 관리팀 [문서 검토] |
| `document_items` | 품목 줄 | 관리팀 [문서 검토] → 서류 화면의 품목 |
| `photos` | 사진 | 서류 화면의 사진 (사진 파일은 DB 밖에 있음) |
| `reading_jobs` | 판독 작업 | 화면 없음 |
| `doc_no_counters` | 문서번호 순번 | 화면 없음 (문서번호를 만들 때만 씀) |
| `audit_logs` | 수정이력 | 관리팀 [문서 검토] → 서류 화면의 수정이력, 별칭·부품·사용자 등 기준 정보는 [DB 관리] → 변경 이력(최근 200줄 안에서) |
| `stock_view` | 재고 현황 (뷰) | 관리팀 [재고 현황], 정비원 [부족 재고] |
| `shift_closings` | 근무조 마감 | 정비원 [근무조 마감], 관리팀 [정비원별 현황] |
| `aliases` | 별칭 | 관리팀 [DB 관리] → 별칭 |
| `parts` | 부품 | 관리팀 [DB 관리] → 부품목록, [재고 현황] |
| `part_groups` | 부품군과 표준코드 앞 세 글자(BRK 등). 처음 값 11개는 마이그레이션(V21)이 넣으므로 빈 DB에도 있음 | 관리팀 [DB 관리] → 부품목록의 부품 추가 창 |
| `part_kinds` | 부품종류 | 관리팀 [문서 검토] → 서류 화면에서 고를 때, [DB 관리] → 부품목록·별칭의 종류 이름 |
| `part_numbers` | 품번 | 관리팀 [DB 관리] → 부품목록의 품번 칸, 등록·수정·삭제는 부품 수정 창 |
| `part_vendors` | 부품별 구매 거래처의 초기 기록 | 정비원 [부족 재고]의 거래처(앱에서 확정한 입고는 서류에서 계산해 합침) |
| `part_vehicle_types` | 부품의 적용 차종 | 관리팀 [DB 관리] → 부품목록의 부품 수정 창 |
| `synonyms` | 표기묶기규칙(줄임말) | 서버 관리자 [DB 관리] → 기존 기록 정리의 [표기 묶기 규칙] (거기서 표기를 묶을 때 씀) |
| `vehicles` | 차량 | 관리팀 [DB 관리] → 차량 관리(차종을 누르거나 차량번호로 검색) |
| `vehicle_types` | 차종 | 관리팀 [DB 관리] → 차량 관리의 차종 목록(수정·사용 중지). 새 차종은 여기서 추가하거나 차량 추가·수정 창의 차종 목록 맨 위 [목록에 없는 차종 추가] |
| `vendors` | 거래처 | 관리팀 [DB 관리] → 거래처 |
| `vendor_aliases` | 거래처 다른 표기 | 관리팀 [DB 관리] → 거래처 |
| `import_candidates` | 기존 기록 정리 후보 | 서버 관리자 [DB 관리] → 기존 기록 정리 |
| `users` | 사용자 | 서버 관리자 [설정] → 사용자 |
| `settings` | 설정 | 서버 관리자 [설정] → 운영 설정 |
| `stock_adjustments` | 재고 조정(고친 차이·고칠 때의 전·후 재고·사유·고친 사람) | 서버 관리자 [재고 현황] → 현재고 옆 연필. 모아 보기는 관리팀 [재고 현황] → 수정 이력 |
| `login_history` | 접속기록 | 화면 없음 |

아래 칼럼은 아직 화면에서 고칠 수 없습니다. SET와 오일류 용량, 부가세 계산에 쓰입니다.

| 칼럼 | 뜻 |
|---|---|
| `parts.units_per_set` | 1SET에 든 개수(휠너트 10). 비어 있으면 SET로 관리하지 않는 부품 |
| `parts.container_capacity` | 드럼·통 하나에 든 양(엔진오일 200, 에어컨 가스 56). 값이 있으면 재고를 `parts.unit`(L·KG)으로 셈. 비어 있으면 용량으로 환산하지 않는 부품 |
| `parts.container_unit` | 사 오는 단위(드럼·통·L). 입고 서류에 단위가 없으면 이 단위로 봄 |
| `document_items.raw_unit` | 서류에 적힌 단위 글자 그대로 |
| `document_items.unit_kind` | `SET`·`EA`(낱개)·`CONTAINER`(통·드럼)·`L`·`KG`. 비어 있으면 모름 |
| `document_items.unit_confirmed` | 관리팀이 단위를 직접 정했는지 |
| `document_items.unit_factor` | 적힌 수량에 곱해 둔 수(SET당 개수나 용기당 용량). 안 바꿨으면 1 |
| `document_items.container_capacity`·`container_unit`·`capacity_unit` | 코드를 정한 그때의 용기당 용량·사 오는 단위·재고 단위(L·KG) |
| `document_items.units_per_set` | 코드를 정한 그때의 SET당 개수. 부품의 값이 나중에 바뀌어도 그대로 |
| `vendors.vat_included` | 거래처가 단가에 부가세를 넣어 적는지. 비어 있으면 모름 |

`document_items`의 `quantity`·`unit_price`는 **재고 단위(낱개·L·KG)로 바꾼 값**입니다. "휠너트 2SET, 30,000원"은 `20`과 `3000`, "부동액 1드럼, 663,636원"은 `200`과 `3318.18`로 들어갑니다.

## 5. 초기 데이터

개발 DB를 처음 켤 때 들어가는 차종 · 차량 · 거래처 · 부품 · 별칭 같은 기준 정보입니다.

| 항목 | 내용 |
|---|---|
| 어디서 오나 | 기획의 **DB v4.3**(실제 입출고 대장 · 정비일지 · 명세표에서 옮긴 값)를 `backend/src/main/resources/seed/`의 CSV로 둠 |
| 언제 들어가나 | 백엔드가 켜질 때 `vehicle_types`가 **비어 있을 때만** 들어감. 이미 데이터가 있으면 다시 넣지 않음. 구매 거래처(`part_vendors`)는 나중에 더한 표라 그 표가 비어 있으면 따로 들어감 |
| 개수 | 차종 10 · 차량 90 · 거래처 49 · 부품종류 92 · 표준코드 193 · 품번 125 · 별칭 302 · 구매 거래처 247 · 표기묶기규칙 34 · 사용자 8 |
| 가상 입출고 기록 | 승인까지 끝난 가상 서류 30장은 따로 넣음(`npm run setup` 또는 `npm run db:sample`) |
| 운영 서버 | 넣지 않음(초기 데이터 넣기는 개발용 설정에서만 켜짐: `backend/data/postgres.env`의 `APP_SEED_ENABLED=true` 또는 `local` 프로필) |
| 다시 넣으려면 | 개발 DB를 비우고 다시 켬([getting-started.md](getting-started.md) 3장). 개발 DB의 서류 기록은 모두 지워짐 |

CSV에는 다른 테이블을 가리킬 때 번호(id) 대신 이름이나 코드를 적습니다(예: 차량의 차종은 `E1`). 서버가 넣으면서 번호로 바꾸고, 가리키는 이름이 없으면 멈추고 어느 값인지 알려 줍니다.

## 6. 이럴 때 여기를 본다

| 이럴 때 | 볼 테이블 | DB에서 직접 고쳐도 되나 |
|---|---|---|
| 재고 숫자가 이상하다 | `stock_view`, 승인된 `documents`·`document_items` | 안 됨. [문서 검토] 서류 화면에서 승인 취소 → 고치고 저장 → 다시 승인 ([flows.md](flows.md) 시나리오 8~10번) |
| 서류를 누가 언제 고쳤는지 알고 싶다 | `audit_logs` | 안 됨. 일어난 일의 기록이라 고치지 않음 |
| 서류 사진 파일이 어디 있는지 알고 싶다 | `photos`의 `storage_key` | 안 됨 |
| AI가 서류를 왜 이렇게 읽었는지 알고 싶다 | `reading_jobs`의 `ai_raw` (판독 로그) | 안 됨. 기록이라 고치지 않음 |
| 서류에 적힌 품명이 왜 이 부품으로 정해졌는지 알고 싶다 | `aliases`, `part_numbers`, `vendor_aliases` | 별칭·거래처 표기·품번은 [DB 관리]에서 바꿈 |
| 기존 기록 정리에서 서로 다른 표기가 왜 한 묶음이 됐는지 알고 싶다 | `synonyms` (예: `L/R` 지우기, `휠터` → `필터`) | 서버 관리자 [DB 관리] → 기존 기록 정리의 [표기 묶기 규칙]에서 바꿈 |
| 설정값을 확인하거나 바꾸고 싶다 | `settings` | 안 됨. [설정] → 운영 설정에서 바꿔야 수정이력에 남음 |
| 마감을 안 한 정비원을 찾고 싶다 | `shift_closings` | 안 됨. 관리팀 [정비원별 현황]에서 봄 |
| 누가 언제 로그인했는지 알고 싶다 | `login_history` | 안 됨. 화면이 없어 DB에서만 봄 |

## 7. 바꿀 때 주의할 점

- **구조를 바꿀 때는 새 파일을 추가합니다.** `backend/src/main/resources/db/migration/`에서 가장 큰 번호 다음 번호로 만듭니다(예: 가장 큰 것이 `V8`이면 `V9__설명.sql`). 이미 있는 파일을 고치면 백엔드가 켜지지 않습니다.
- **칼럼을 더할 때는 같은 파일에 설명도 넣습니다.** `COMMENT ON COLUMN 테이블.칼럼 IS '뜻';`을 같이 적습니다(V4·V5처럼). 빠뜨리면 그 칼럼만 설명 없이 남습니다.
- **DB에서 값을 직접 고치지 않습니다.** 화면에서 바꿔야 수정이력(`audit_logs`)이 남습니다.
- **재고 숫자를 저장하는 칸은 없습니다.** 재고는 `stock_view`가 기초재고, 승인된 서류, 재고 조정(`stock_adjustments`)으로 계산합니다. 재고가 틀리면 먼저 서류를 확인하고, 실물과 다르면 서버 관리자가 [재고 현황]에서 수량을 고칩니다. `stock_adjustments`의 `before_on_hand`·`after_on_hand`는 고칠 때 값을 남긴 이력일 뿐 재고 계산에는 쓰지 않습니다.
- **지우지 않고 남기는 것이 있습니다.** 서류는 취소·반려되어도 지우지 않고 "정비원 취소"·"반려"로 남습니다. 차종·차량·부품·별칭·거래처는 지우지 않고 "사용 중지"로 둡니다.
