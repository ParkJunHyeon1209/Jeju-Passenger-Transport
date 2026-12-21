# 시작 안내서

## 개요

처음 온 프론트엔드·백엔드 개발자가 꼭 실행해 보고 읽어 봐야 할 것만 한곳에 정리한 안내서입니다.
정비원이 부품 서류(거래명세서·영수증·정비일지) 사진을 찍어 올리면 AI가 판독해 표준 부품코드로 기록하고, 관리팀이 승인한 서류만 재고에 반영하는 서비스입니다.

명령은 **PowerShell**과 **Git Bash** 둘 다 적었습니다. 두 창에서 똑같으면 블록 하나, 다르면 블록 두 개입니다. 저장소를 받은 뒤에는 창을 저장소 맨 위 폴더에서 엽니다.

## 1. 준비물

먼저 확인 명령을 쳐 보고, 없거나 버전이 낮은 것만 설치 명령으로 설치합니다. 두 명령 모두 PowerShell과 Git Bash에서 같습니다. Git 설치만 PowerShell에서 합니다(Git을 깔아야 Git Bash가 생기므로).

| 프로그램 | 설치 명령 (확인 전) | 확인 명령 | 이렇게 나오면 됩니다 |
|---|---|---|---|
| Git (저장소 받기, Git Bash 포함) | PowerShell에서만: `winget install --id Git.Git -e --source winget` | `git --version` | `git version 2.56.0` (숫자는 달라도 됨) |
| Node.js 22.13 이상 (DB·화면 켜는 명령) | `winget install --id OpenJS.NodeJS.24 -e --source winget` | `node -v` | `v22.13.0`보다 크거나 같음 (예: `v24.22.2`) |
| PostgreSQL 16 이상 (DB) | `winget install --id PostgreSQL.PostgreSQL.16 -e --source winget` | `pg_ctl --version` | `pg_ctl (PostgreSQL) 16.15`처럼 16 이상 |
| JDK 17 (백엔드) | `winget install --id EclipseAdoptium.Temurin.17.JDK -e --source winget` | `java -version` | 첫 줄에 `17`로 시작하는 버전 (예: `"17.0.21"`) |
| Python 3.12 (사진 판독용 OCR 서버) | `winget install --id Python.Python.3.12 -e --source winget` | `py -3.12 --version` | `Python 3.12`로 시작 |
| Cloudflare 계정 ID와 API 키 (AI 판독) | 팀 담당자에게 받기 | - | 채팅이나 GitHub에 올리지 않기 |

- 관리자 권한을 묻는 창이 뜨면 "예"를 누릅니다.
- 설치가 끝나면 창을 닫고 새로 열어야 확인 명령이 됩니다.
- 폴더 위치를 정하고 싶을 때는 설치 명령 끝에 `--location "폴더"`를 붙입니다(PostgreSQL을 `C:\Program Files\PostgreSQL`이 아닌 곳에 깔았다면 `setx PG_BIN "그 폴더\bin"`도 쳐 둡니다). (확인 전)
- PostgreSQL은 `C:\Program Files\PostgreSQL`에 설치되어 있으면 명령을 찾을 수 없다는 글자가 나와도 괜찮습니다. (Git Bash: `command not found`, PowerShell: `인식되지 않습니다`)
- Python 3.12를 설치했는데도 `py -3.12`가 찾지 못하면(예: `No runtime installed that matches 3.12`가 나옴) 괜찮습니다. 2장 `npm run setup`에서 경로를 알려 주는 방법을 적어 두었습니다.

## 2. 실행해 보기

### 저장소 받기

PowerShell · Git Bash 같음

```
git clone https://github.com/ParkJunHyeon1209/Jeju-Passenger-Transport.git
cd Jeju-Passenger-Transport
```

### 처음 한 번만 준비하기

#### 1. 한 번에 준비하기

PowerShell · Git Bash 같음

```
npm run setup
```

- Python 3.12를 못 찾는다고 나오면: 1장대로 설치했는데도 그렇다면 `JEJU_PYTHON` 환경변수에 `python.exe` 경로를 넣고 다시 실행합니다. (PowerShell 예: `$env:JEJU_PYTHON="C:\devtools\python312\python.exe"; npm run setup`, Git Bash 예: `JEJU_PYTHON=/c/devtools/python312/python.exe npm run setup`)

`backend/data/`의 파일에는 비밀번호와 키가 들어 있습니다. 지우거나 GitHub에 올리지 마세요.

#### 2. Cloudflare 연결하기

- 왜: OCR이 읽은 글자를 AI가 거래처 · 품명 · 수량 칸으로 나누도록 Cloudflare 계정을 연결하고, 판독 방식을 시뮬레이션(정해 둔 결과)에서 AI로 바꿈
- 성공하면: `저장했습니다`

백엔드에 설정을 저장하므로, 아래 **켜기**의 창 1(`npm start`)을 먼저 켜 둔 채로 창을 하나 더 열어 실행합니다. 이 명령은 Git Bash로만 돌아가서, PowerShell에서는 Git Bash를 불러 실행합니다.

PowerShell

```powershell
& "C:\Program Files\Git\bin\bash.exe" scripts/ai-setup.sh
```

Git Bash

```bash
bash scripts/ai-setup.sh
```

받은 **계정 ID**와 **API 키**를 차례로 붙여 넣고 Enter를 누릅니다. API 키는 붙여 넣어도 화면에 보이지 않습니다.

- 붙여 넣기: PowerShell은 `Ctrl+V`, Git Bash는 마우스 오른쪽 버튼 또는 `Shift+Insert`

`저장했습니다`가 나오면 창 1(`npm start`)을 `Ctrl+C`로 끄고 다시 켭니다.

#### 3. 출고 서류용 구글 Vision 키 넣기 (키를 받았을 때)

- 왜: 출고 정비일지는 손글씨가 많아 구글 Vision으로 읽음. 키가 없으면 출고도 OCR 서버로 읽음
- 넣는 곳: `backend/data/ai.env`에 한 줄 `GOOGLE_VISION_API_KEY=받은 키`를 더하고 창 1(`npm start`)을 다시 켬
- 키는 팀 담당자에게 받고, 채팅이나 GitHub에 올리지 않습니다.

### 켜기

창을 두 개 열어 하나씩 실행하고, 둘 다 켜 둡니다. 끌 때는 각 창에서 `Ctrl+C`를 누릅니다(개발 DB는 계속 켜져 있음. DB까지 끄려면 `npm run db:stop`).

#### 창 1. DB · 백엔드 · 화면

- 성공하면: `Started InventoryApplication`, `Local: http://localhost:5173/`

PowerShell · Git Bash 같음

```
npm start
```

#### 창 2. OCR 서버

- 왜: 사진에서 글자를 읽음
- 성공하면: `OCR 서버 준비됨: http://127.0.0.1:8866`
- Git Bash에서 글자를 복사할 때는 마우스로 드래그만 합니다. `Ctrl+C`는 복사가 아니라 OCR 서버를 끕니다.

PowerShell · Git Bash 같음

```
npm run ocr
```

#### 로그인

- **여는 주소:** http://localhost:5173/login
- **연습용 계정:** 아래 표의 이메일 + 개발용 비밀번호
- **자동으로 생기는 파일:** `backend/data/` (개발 DB·비밀번호·키·올린 사진. GitHub에 올리지 않음)

| 이메일 | 들어가는 화면 |
|---|---|
| `mech.a@example.com` | 정비원 |
| `admin.a@example.com` | 관리팀 |

개발용 비밀번호는 `npm run setup`(그 안의 개발 DB 만들기)이 PC마다 새로 만들어 `backend/data/postgres.env`에 적어 둡니다. 아래 명령으로 봅니다. `=` 뒤의 글자가 비밀번호입니다.

PowerShell (확인 전)

```powershell
Select-String APP_DEV_PASSWORD backend/data/postgres.env
```

Git Bash

```bash
grep APP_DEV_PASSWORD backend/data/postgres.env
```

### 화면에서 해 보기

1. `mech.a@example.com`으로 로그인 → 홈의 **입고 등록** → 거래명세서 사진 올리기
2. 판독 결과가 사진에 적힌 거래처 · 품명 · 수량 · 단가와 같으면 **확인**
3. 시크릿 창(`Ctrl+Shift+N`)을 열어 `admin.a@example.com`으로 로그인 → 왼쪽 메뉴 **검토** → 방금 올린 문서 열기
4. 빨간 줄이 있으면 처리하고 **저장**: 후보가 여럿이면 하나 고르기, 부품이 아닌 줄(운반비 등)은 줄을 펼쳐 **부품 아님**
5. **승인** → 왼쪽 메뉴 **재고 현황**에서 그 부품 숫자가 늘었는지 확인

장부 · 대시보드 · 정비원별 현황에는 `npm run setup`이 넣은 가상 입출고 기록 30장이 이미 보입니다.

## 3. 이미 쓰던 개발 DB에 새 초기 데이터 넣기

- 왜: 초기 데이터는 **빈 DB에만** 들어감. 초기 데이터가 바뀌기 전(2026-12-21 DB v4 이전)에 만든 개발 DB는 예전 값 그대로
- 주의: 개발 DB의 서류 · 별칭 등 기록이 모두 지워지고 되살릴 수 없음

1. 창 1(`npm start`)에서 `Ctrl+C`로 끄기 (개발 DB는 켜 둠. 꺼져 있으면 `npm run db:start`)
2. DB 도구로 접속([database.md](database.md) 2장)해서 아래 두 줄을 차례로 실행
3. `npm run setup` → `npm start` (빈 DB에 새 초기 데이터와 가상 입출고 기록이 다시 들어감)

```sql
DROP SCHEMA public CASCADE;
CREATE SCHEMA public;
```

## 4. 꼭 읽어 볼 문서

| 문서 | 내용 |
|---|---|
| [database.md](database.md) | DB에 접속하는 방법과 테이블·칼럼 설명 |
| [api.md](api.md) | API 주소와 규칙 |
| [flows.md](flows.md) | 누가 어떤 순서로 무엇을 하는지, 잘못됐을 때 어떻게 되는지 |
| [local-dev.md](local-dev.md) | 명령 · 설정값 · OCR과 구글 Vision 참고 |
| [spec.md](spec.md) | 서비스가 동작하는 방식 |
