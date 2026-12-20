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
| Python 3.12 (OCR 서버) | `winget install --id Python.Python.3.12 -e --source winget` | `py -3.12 --version` | `Python 3.12`로 시작 |
| Cloudflare 계정 ID와 API 키 (AI 판독) | 팀 담당자에게 받기 | - | 채팅이나 GitHub에 올리지 않기 |

- 관리자 권한을 묻는 창이 뜨면 "예"를 누릅니다.
- 설치가 끝나면 창을 닫고 새로 열어야 확인 명령이 됩니다.
- 폴더 위치를 정하고 싶을 때는 설치 명령 끝에 `--location "폴더"`를 붙입니다(PostgreSQL을 `C:\Program Files\PostgreSQL`이 아닌 곳에 깔았다면 `setx PG_BIN "그 폴더\bin"`도 쳐 둡니다). (확인 전)
- PostgreSQL은 `C:\Program Files\PostgreSQL`에 설치되어 있으면 명령을 찾을 수 없다는 글자가 나와도 괜찮습니다. (Git Bash: `command not found`, PowerShell: `인식되지 않습니다`)
- Python 3.12를 설치했는데도 `py -3.12`가 찾지 못하면(예: `No runtime installed that matches 3.12`가 나옴), 아래 명령의 `py -3.12` 자리에 설치한 `python.exe`의 경로를 넣습니다. (PowerShell 예: `C:\devtools\python312\python.exe`, Git Bash 예: `/c/devtools/python312/python.exe`)

## 2. 실행해 보기

### 저장소 받기

PowerShell · Git Bash 같음

```
git clone https://github.com/ParkJunHyeon1209/Jeju-Passenger-Transport.git
cd Jeju-Passenger-Transport
```

### 처음 한 번만 준비하기

#### 1. 개발 DB 만들기

- 왜: 개발 DB를 만들고 켬
- 성공하면: `PostgreSQL 준비됨`

PowerShell · Git Bash 같음

```
npm run db:setup
```

#### 2. 화면을 실제 백엔드에 연결하기

- 왜: 목데이터를 끄고 실제 백엔드를 쓰게 함
- 성공하면: 아무것도 안 나오면 성공

PowerShell (확인 전)

```powershell
Set-Content frontend/.env.development.local "VITE_API_MOCKING=disabled" -Encoding ascii
```

Git Bash

```bash
echo "VITE_API_MOCKING=disabled" > frontend/.env.development.local
```

#### 3. OCR 전용 Python 환경 만들기

- 왜: OCR 프로그램을 다른 Python과 섞이지 않게 따로 담아 둠
- 성공하면: 아무것도 안 나오면 성공

PowerShell (확인 전)

```powershell
py -3.12 -m venv C:\devtools\paddleocr-venv-test
```

Git Bash

```bash
py -3.12 -m venv /c/devtools/paddleocr-venv-test
```

#### 4. OCR 프로그램 설치하기 (약 1GB)

- 왜: 사진에서 글자를 읽는 프로그램
- 성공하면: `Successfully installed`

PowerShell (확인 전)

```powershell
C:\devtools\paddleocr-venv-test\Scripts\python.exe -m pip install -r scripts/ocr/requirements.txt
```

Git Bash

```bash
/c/devtools/paddleocr-venv-test/Scripts/python.exe -m pip install -r scripts/ocr/requirements.txt
```

`backend/data/`의 파일에는 비밀번호와 키가 들어 있습니다. 지우거나 GitHub에 올리지 마세요.

### 켜기

창을 두 개 열어 하나씩 실행하고, 둘 다 켜 둡니다.

#### 창 1. OCR 서버

- 성공하면: `OCR 서버 준비됨: http://127.0.0.1:8866`

PowerShell (확인 전)

```powershell
C:\devtools\paddleocr-venv-test\Scripts\python.exe scripts/ocr/ocr_server.py
```

Git Bash

```bash
/c/devtools/paddleocr-venv-test/Scripts/python.exe scripts/ocr/ocr_server.py
```

#### 창 2. DB · 백엔드 · 화면 (처음에는 몇 분 걸림)

- 성공하면: `Started InventoryApplication`, `Local: http://localhost:5173/`

PowerShell · Git Bash 같음

```
npm start
```

- **여는 주소:** http://localhost:5173/login
- **연습용 계정:** 아래 표의 이메일 + 개발용 비밀번호
- **자동으로 생기는 파일:** `backend/data/` (개발 DB·비밀번호·키·올린 사진. GitHub에 올리지 않음)
- **끄는 방법:** 두 창에서 각각 `Ctrl+C`

| 이메일 | 들어가는 화면 |
|---|---|
| `mech.a@example.com` | 정비원 |
| `admin.a@example.com` | 관리팀 |

개발용 비밀번호는 `npm run db:setup`이 PC마다 새로 만들어 `backend/data/postgres.env`에 적어 둡니다. 아래 명령으로 봅니다. `=` 뒤의 글자가 비밀번호입니다.

PowerShell (확인 전)

```powershell
Select-String APP_DEV_PASSWORD backend/data/postgres.env
```

Git Bash

```bash
grep APP_DEV_PASSWORD backend/data/postgres.env
```

### 판독 연결하기 (처음 한 번만)

- 왜: AI가 서류 사진을 읽도록 Cloudflare 계정을 연결
- 성공하면: `저장했습니다`

위의 두 창을 켜 둔 채로 창을 하나 더 열어 실행합니다. 이 명령은 Git Bash로만 돌아가서, PowerShell에서는 Git Bash를 불러 실행합니다.

PowerShell (확인 전)

```powershell
& "C:\Program Files\Git\bin\bash.exe" scripts/ai-setup.sh
```

Git Bash

```bash
bash scripts/ai-setup.sh
```

받은 **계정 ID**와 **API 키**를 차례로 붙여 넣고 Enter를 누릅니다. API 키는 붙여 넣어도 화면에 보이지 않습니다.

- 붙여 넣기: PowerShell은 `Ctrl+V`, Git Bash는 마우스 오른쪽 버튼 또는 `Shift+Insert`

`저장했습니다`가 나오면 창 2(`npm start`)를 `Ctrl+C`로 끄고 다시 켭니다.

이제 `mech.a@example.com`으로 서류 사진을 올려, 사진에 적힌 내용이 그대로 나오면 성공입니다.

## 3. 꼭 읽어 볼 문서

| 문서 | 내용 |
|---|---|
| [database.md](database.md) | DB에 접속하는 방법과 테이블·칼럼 설명 |
| [api.md](api.md) | API 주소와 규칙 |
| [flows.md](flows.md) | 누가 어떤 순서로 무엇을 하는지, 잘못됐을 때 어떻게 되는지 |
| [local-dev.md](local-dev.md) | 설정값을 바꾸거나 AI·OCR을 켜는 방법 |
| [spec.md](spec.md) | 서비스가 동작하는 방식 |
