# 시작 안내서

## 개요

처음 온 프론트엔드·백엔드 개발자가 꼭 실행해 보고 읽어 봐야 할 것만 한곳에 정리한 안내서입니다.

## 1. 준비물

명령은 모두 **Git Bash**에서 실행합니다. Windows에서는 Git을 설치하면 같이 깔립니다.

| 프로그램 | 왜 필요한가 | 확인 명령 | 이렇게 나오면 됩니다 |
|---|---|---|---|
| Git (Git Bash 포함) | 저장소를 받고 명령을 실행하기 | `git --version` | `git version 2.56.0` (숫자는 달라도 됨) |
| Node.js 22.13 이상 (LTS) | DB와 화면을 켜는 명령 실행 | `node -v` | `v22.13.0`보다 크거나 같음 (예: `v24.22.2`) |
| PostgreSQL 16 이상 | DB 프로그램 | `pg_ctl --version` | `pg_ctl (PostgreSQL) 16.15`처럼 16 이상 |
| JDK 17 | 백엔드 실행 | `java -version` | 첫 줄에 `17`로 시작하는 버전 (예: `"17.0.21"`) |
| Python 3.12 | OCR 서버 실행 | `py -3.12 --version` | `Python 3.12`로 시작 |
| Cloudflare 계정 ID와 API 키 | AI가 서류 사진을 읽기 | 팀 담당자에게 받기 | 채팅이나 GitHub에 올리지 않기 |

PostgreSQL은 `C:\Program Files\PostgreSQL`에 설치되어 있으면 `command not found`가 나와도 괜찮습니다.

Python 3.12를 설치했는데도 `py -3.12`가 찾지 못하면, 아래 명령의 `py -3.12` 자리에 설치한 `python.exe`의 경로를 넣습니다. (예: `/c/devtools/python312/python.exe`)

## 2. 실행해 보기

먼저 저장소를 받고 그 폴더로 들어갑니다.

    git clone https://github.com/ParkJunHyeon1209/Jeju-Passenger-Transport.git
    cd Jeju-Passenger-Transport

### 처음 한 번만 준비하기

| 순서 | 할 일 | 왜 하나 | 성공하면 보이는 것 |
|---|---|---|---|
| 1 | `npm run db:setup` | 개발 DB를 만들고 켬 | `PostgreSQL 준비됨` |
| 2 | `echo "VITE_API_MOCKING=disabled" > frontend/.env.development.local` | 목데이터를 끄고 실제 백엔드를 쓰게 함 | 아무것도 안 나오면 성공 |
| 3 | `py -3.12 -m venv /c/devtools/paddleocr-venv-test` | OCR 전용 Python 환경을 만듦 | 아무것도 안 나오면 성공 |
| 4 | `/c/devtools/paddleocr-venv-test/Scripts/python.exe -m pip install -r scripts/ocr/requirements.txt` | OCR 프로그램 설치 (약 1GB) | `Successfully installed` |

`backend/data/`의 파일에는 비밀번호와 키가 들어 있습니다. 지우거나 GitHub에 올리지 마세요.

### 켜기

저장소 맨 위에서 Git Bash 창을 두 개 열어 하나씩 실행하고, 둘 다 켜 둡니다.

| 창 | 명령 | 켜지는 것 | 성공하면 보이는 것 |
|---|---|---|---|
| 1 | `/c/devtools/paddleocr-venv-test/Scripts/python.exe scripts/ocr/ocr_server.py` | OCR 서버 | `OCR 서버 준비됨: http://127.0.0.1:8866` |
| 2 | `npm start` | DB, 백엔드, 화면 (처음에는 몇 분 걸림) | `Started InventoryApplication`, `Local: http://localhost:5173/` |

켜지면 http://localhost:5173/login 에서 아래 이메일과 **개발용 비밀번호**로 로그인합니다.

비밀번호는 `npm run db:setup`이 PC마다 새로 만들어 `backend/data/postgres.env`에 적어 둡니다. 아래 명령으로 볼 수 있습니다. `=` 뒤의 글자가 비밀번호입니다.

```bash
grep APP_DEV_PASSWORD backend/data/postgres.env
```

| 이메일 | 들어가는 화면 |
|---|---|
| `mech.a@example.com` | 정비원 |
| `admin.a@example.com` | 관리팀 |

끌 때는 두 창에서 각각 `Ctrl+C`를 누릅니다.

### 판독 연결하기 (처음 한 번만)

위의 두 창을 켜 둔 채로, 저장소 맨 위에서 Git Bash 창을 하나 더 열어 실행합니다.

```bash
bash scripts/ai-setup.sh
```

받은 **계정 ID**와 **API 키**를 차례로 붙여 넣고 Enter를 누릅니다. 붙여 넣기는 마우스 오른쪽 버튼 또는 `Shift+Insert`입니다. API 키는 붙여 넣어도 화면에 보이지 않습니다.

`저장했습니다`가 나오면 `npm start` 창을 `Ctrl+C`로 끄고 다시 켭니다.

이제 `mech.a@example.com`으로 서류 사진을 올려, 사진에 적힌 내용이 그대로 나오면 성공입니다.

## 3. 꼭 읽어 볼 문서

| 문서 | 내용 |
|---|---|
| [flows.md](flows.md) | 누가 어떤 순서로 무엇을 하는지, 잘못됐을 때 어떻게 되는지 |
| [database.md](database.md) | DB에 접속하는 방법과 테이블·칼럼 설명 |
| [local-dev.md](local-dev.md) | 설정값을 바꾸거나 AI·OCR을 켜는 방법 |
| [spec.md](spec.md) | 서비스가 동작하는 방식 |
| [api.md](api.md) | API 주소와 규칙 |

