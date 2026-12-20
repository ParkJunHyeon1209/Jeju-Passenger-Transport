# 로컬 실행

저장소 맨 위에서 `npm run` 명령만 쓰면 됩니다. 이 문서는 그 명령이 하는 일과 설정값을 정리한 것입니다.

## 1. 준비

- JDK 17, Node.js 20 이상
- PostgreSQL 16 이상 **프로그램**(initdb · pg_ctl · psql). 이미 켜져 있는 다른 PostgreSQL 서버와 그 비밀번호는 쓰지 않습니다.
  프로그램 폴더(`bin`)가 PATH에 없으면 `PG_BIN` 환경변수에 적습니다.

## 2. 명령

| 명령 | 하는 일 |
|---|---|
| `npm run db:setup` | 처음 한 번. `backend/data/postgres/`에 전용 DB를 만들고 켬(포트 5434, 계정·DB `jeju`). 접속 정보는 `backend/data/postgres.env` |
| `npm start` | DB를 켜고 백엔드(http://localhost:8080)와 화면(http://localhost:5173)을 같이 켬. `Ctrl+C`로 같이 꺼짐 |
| `npm run backend` · `npm run front` | 하나만 켜기 |
| `npm run db:start` · `db:stop` · `db:status` | DB 켜기·끄기·상태 |
| `npm run db:sample` | 지난 7일의 가상 입출고 기록 30건과 근무조 마감을 내 개발 DB에 넣음(아래 설명) |
| `.\scripts\test-backend.ps1` (Git Bash는 `cd backend && ./mvnw test`) | 자동 시험. 내장 DB로 돌아 로컬 DB·Docker 필요 없음 |
| `bash scripts/api-flow.sh` | 화면 없이 API 흐름 한 바퀴(등록 → 판독 → 확인 → 검토 값) |

- `backend/data/`는 Git 제외라 비밀번호가 올라가지 않습니다.
- 처음 켜면 Flyway가 표를 만들고 가상 데이터(차량 90대·부품 150개 등)를 넣습니다. 다시 넣으려면 DB를 비우고(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;`) 다시 켭니다.
- IntelliJ: `backend/pom.xml`을 Maven 프로젝트로 추가하고 `InventoryApplication` ▶ 실행(DB는 `npm run db:start`로 켜 둠).

### 가상 입출고 기록 넣기 (`npm run db:sample`)

재고·결산·정비원별 화면을 숫자가 있는 상태로 확인할 때 씁니다. 개발 DB는 PC마다 따로라서 **각자 한 번씩** 실행합니다.

- 정비원 6명이 5건씩, 입고 15건과 출고 15건입니다. 모두 승인까지 끝난 기록이고, 날짜는 실행한 날의 7일 전부터 1일 전까지입니다.
- 이미 쓰던 DB에도 들어가며 있던 문서와 마감은 그대로입니다. 두 번 실행해도 한 번만 들어갑니다. 백엔드를 켜 둔 채 실행해도 됩니다.
- 사진 자리에는 "시험용 가상 데이터" 그림이 들어갑니다. 실제 서류가 아니므로 다시 판독하지 마세요(품목이 바뀝니다).
- 사람이 확인·승인한 것이 아니라서 수정이력에는 남지 않습니다.
- 다른 문서가 없는 DB라면 넣은 뒤 재고는 정상 137개 · 안전재고 미만 12개 · 음수 1개, 승인된 입고 금액은 4,572,590원(부가세 빼면 4,156,900원)입니다.
- 내용은 `backend/src/main/resources/seed/sample_documents.csv`와 `sample_document_items.csv`에 있습니다.

## 3. 로그인 계정 (가상 데이터)

개발 DB에서도 **비밀번호를 넣어야** 들어갑니다. 아래 계정은 모두 같은 개발용 비밀번호를 쓰고, 값은 `backend/data/postgres.env`의 `APP_DEV_PASSWORD` 줄에 있습니다. 운영과 다른 점은 관리팀의 인증 앱 번호를 묻지 않는 것뿐입니다.

- 이 줄이 없으면(예전에 만든 개발 DB) `npm run db:setup`이나 `npm start`가 만들어 넣습니다. 데이터는 그대로입니다.
- 비밀번호가 없는 가상 계정에만 들어갑니다. 화면에서 새로 등록한 사용자는 운영처럼 임시 비밀번호를 받아야 합니다.
- 5번 틀리면 개발 DB에서도 잠깁니다. 다른 관리팀 계정으로 `POST /api/auth/unlock/{userId}`를 부르면 풀립니다.

| 이메일 | 역할 |
|---|---|
| `mech.a` ~ `mech.c@example.com` | 정비원(주간) |
| `mech.d` ~ `mech.f@example.com` | 정비원(야간) |
| `admin.a@example.com` | 관리팀(서버 관리 담당) |
| `admin.b@example.com` | 관리팀 |

## 4. 화면을 실제 백엔드에 붙이기

화면은 기본이 가짜 서버(MSW)입니다. `frontend/.env.development.local`(Git 제외)에 아래 한 줄을 넣고 `npm start` 하면 실제 백엔드를 부릅니다.

```
VITE_API_MOCKING=disabled
```

지금 저장소의 화면은 가짜 서버 기준이라 API 주소가 백엔드와 다릅니다. 화면을 백엔드 주소에 맞추는 일은 프론트 담당과 따로 정합니다.

## 5. 설정값

백엔드는 켤 때 `backend/data/postgres.env`, `backend/data/ai.env`를 읽습니다. 같은 이름의 환경변수가 있으면 환경변수가 이깁니다.
운영 서버(`SPRING_PROFILES_ACTIVE=prod`)에는 파일을 두지 않고 환경변수로만 넣습니다.

| 이름 | 기본값 | 설명 |
|---|---|---|
| `DB_URL` · `DB_USERNAME` · `DB_PASSWORD` | 개발 DB · `jeju` · 없음 | DB 접속. 비밀번호는 저장소에 적지 않음 |
| `APP_DEV_LOGIN_ENABLED` | `false` | 관리팀도 인증 앱 없이 비밀번호만으로 로그인(개발 전용, `postgres.env`가 켬) |
| `APP_DEV_PASSWORD` | 없음 | 가상 계정이 함께 쓰는 개발용 비밀번호(`postgres.env`에 자동으로 만들어짐). 위 값이 `true`일 때만 씀 |
| `APP_SEED_ENABLED` | `false` | 빈 DB에 가상 데이터 넣기(`postgres.env`가 켬) |
| `APP_AUTH_SECRET_KEY` | 없음 | 인증 앱 비밀값 암호화 열쇠(32자 이상). 운영에 꼭 필요. 바꾸면 관리팀이 인증 앱을 다시 등록해야 함 |
| `APP_BOOTSTRAP_ADMIN_EMAIL` · `_PASSWORD` | 없음 | 관리팀이 한 명도 없을 때 첫 계정 만들기(첫 배포 때만, 첫 로그인 뒤 지움) |
| `APP_PHOTO_STORE` | `local`(운영 `azure`) | 사진 저장 위치 |
| `APP_PHOTO_DIR` | `./data/photos` | `local`일 때 사진 폴더 |
| `APP_PHOTO_AZURE_CONNECTION_STRING` · `_CONTAINER` | 없음 · `photos` | `azure`일 때 Blob 접속 정보 |
| `APP_AI_API_KEY` | 없음 | AI 판독 키(`ai.env`) |
| `APP_READING_SCHEDULER_ENABLED` | `true` | 판독 작업·자동 넘김 |
| `PORT` | `8080` | |

## 6. AI 판독 켜기

1. `backend/data/ai.env`에 `APP_AI_API_KEY=받은키` 한 줄을 적고 서버를 켭니다.
2. `admin.a`로 로그인해 설정에서 `ai.base_url`(OpenAI 호환 주소, 예: `https://…/v1`)과 `ai.model`을 넣습니다.
3. `reading.mode`를 `AI`로 바꿉니다. 이후 등록하는 사진부터 AI로 읽습니다.
4. `GET /api/system/health`에서 `aiBaseUrlSet`, `aiApiKeySet`이 모두 `true`인지 확인합니다.

## 7. OCR 서버 켜기 (선택)

판독은 **사진 상태 확인 → OCR이 글자 읽기 → AI가 칸 나누기** 순서입니다. OCR 서버는 PaddleOCR로 글자를 읽어 백엔드에 돌려주는 작은 Python 서버(`scripts/ocr/ocr_server.py`)입니다.
OCR을 시험하지 않을 때는 켜지 않아도 됩니다. 설정 `ocr.base_url`이 비어 있으면(기본값) 백엔드는 예전처럼 AI만으로 읽습니다.

> `ocr.base_url`을 넣어 둔 채 OCR 서버를 끄면 판독이 **판독 실패**로 남습니다. OCR 서버를 안 켤 때는 주소를 비워 두세요.

**처음 한 번: 설치** (Git Bash, 저장소 맨 위에서. Python 3.12 필요, 약 1GB)

```bash
<Python 3.12의 python.exe> -m venv /c/devtools/paddleocr-venv-test
/c/devtools/paddleocr-venv-test/Scripts/python.exe -m pip install -r scripts/ocr/requirements.txt
```

- 첫 줄의 `<Python 3.12의 python.exe>`는 설치한 Python 3.12 경로로 바꿉니다(예: `/c/devtools/python312/python.exe`, Python 설치 프로그램으로 깔았으면 `py -3.12`).
- 환경을 만드는 위치는 자유입니다. 아래 명령의 경로만 같이 바꾸면 됩니다.
- 버전은 `requirements.txt`에 고정되어 있습니다. 특히 paddlepaddle 3.3.1은 CPU 가속에서 오류가 나니 버전을 올리지 마세요.
- 글자 모델(약 120MB)은 처음 켤 때 인터넷에서 받아 `C:\devtools\paddleocr-models`에 둡니다. 다른 곳에 두려면 환경변수 `PADDLE_PDX_CACHE_HOME`에 폴더를 적습니다.

**켜기** (새 Git Bash 창, 저장소 맨 위에서. 창은 켜 둔 채로 둠)

```bash
/c/devtools/paddleocr-venv-test/Scripts/python.exe scripts/ocr/ocr_server.py
```

- 기본 포트는 8866입니다. 다른 포트는 뒤에 숫자를 붙입니다(`… ocr_server.py 8877`).
- 같은 컴퓨터(127.0.0.1)에서 온 요청만 받습니다. 서류 사진이 밖으로 나가지 않게 하려는 것입니다.

**백엔드에 연결**

1. `curl http://127.0.0.1:8866/health`에 `{"ok": true}`가 오는지 확인합니다.
2. `admin.a`로 로그인해 설정에서 `ocr.base_url`에 `http://127.0.0.1:8866`을 넣습니다(서버 관리 담당만 바꿀 수 있음).
3. 이후 등록하는 사진부터 OCR을 거칩니다. 사진이 흐리거나 어두우면 정비원 화면에 "다시 찍어 주세요"가 나옵니다.

**출고 서류는 구글 Vision으로 읽기** (2026-12-18)

출고 정비일지는 손글씨가 많아 PaddleOCR이 약해서 구글 Vision으로 읽습니다(손글씨 실제 사진 9장: 구글 36/56칸, PaddleOCR 25/56칸). 입고는 그대로 OCR 서버가 읽습니다.

1. 구글 클라우드 콘솔에서 Cloud Vision API를 켜고 API 키를 만듭니다. 키는 "API 제한사항"에서 Cloud Vision API 하나만 쓰게 좁혀 둡니다.
2. `backend/data/ai.env`에 한 줄을 더합니다(Git에 올라가지 않는 파일).
   ```
   GOOGLE_VISION_API_KEY=만든 키
   ```
3. 백엔드를 다시 켭니다. 이후 등록하는 출고 사진부터 구글이 읽습니다.

- 키가 없거나 구글이 실패하면(한도 초과·인터넷 끊김 등) OCR 서버로 대신 읽습니다. 그래서 출고만 시험할 때도 OCR 서버는 켜 두는 것이 좋습니다.
- 어느 OCR로 읽었는지, 구글이 왜 실패했는지는 판독 로그(`reading_jobs.ai_raw`)의 `OCR.엔진` · `구글_실패` · `구글_건너뜀`에 남습니다.
- 요금: 매달 1,000장까지 무료, 넘으면 1,000장에 1.5달러(2026-12-18 기준). 무료 체험 크레딧은 기간이 끝나면 결제 계정을 정식으로 바꿔야 계속 쓸 수 있습니다.

**관련 설정** (관리자 설정 화면에서 바꿈. 숫자의 근거는 설정 설명에 있음)

| 설정 | 기본값 | 뜻 |
|---|---|---|
| `ocr.base_url` | 빈값 | OCR 서버 주소. 비면 OCR 없이 AI만으로 읽음 |
| `ocr.timeout_seconds` | 60 | OCR 서버·구글 Vision 응답 기다리는 시간(초) |
| `ocr.outbound_engine` | GOOGLE | 출고 서류를 읽는 OCR. `GOOGLE`(구글 Vision) 또는 `PADDLE`(OCR 서버) |
| `ocr.outbound_min_confidence_percent` | 75 | 구글로 읽은 출고 서류의 "글자를 알아보기 어렵습니다" 다시 찍기 기준(%). 임시값 |
| `ocr.google_url` | 구글 주소 | 구글 Vision 주소. 보통 바꾸지 않음 |
| `ocr.min_confidence_percent` | 86 | OCR 평균 자신감이 이보다 낮으면 사진을 180도, 옆으로 돌려 다시 읽고, 그래도 낮으면 "글자를 알아보기 어렵습니다" 다시 찍기 |
| `photo.blur_min` · `photo.dark_min` · `photo.min_long_side` | 5 · 35 · 800 | 흐림(선명도) · 어두움(밝기) · 작은 사진(긴 변 px) 기준. 미만이면 다시 찍기 |
| `retake.*` | 안내 문장 | 다시 찍기 때 정비원 화면에 보이는 문장 |
| `ai.ocr_read_prompt` | 코드 기본 문구 | AI가 OCR 글자를 칸에 나누는 규칙. 글자는 OCR 것을 그대로 씀 |

**시험 도구** (`scripts/ocr/`, 모두 같은 Python 환경으로 실행. 쓰는 법은 각 파일 맨 위 설명)

| 파일 | 하는 일 |
|---|---|
| `paddle_read.py` | 사진 여러 장을 OCR로 읽어 사진마다 JSON으로 남김 |
| `score_ocr.py` | OCR 결과를 정답지(엑셀)와 비교해 채점 |
| `make_condition_samples.py` | 정상 사진을 일부러 어둡게·작게·돌리게·자르게 만듦(기준값 정할 때) |
| `vlm_split.py` | 사진 + OCR 글자를 AI에 보내 칸 나누기 시험(Cloudflare 계정 ID는 환경변수 `CF_ACCOUNT_ID`로만 받음) |
| `google_vision_read.py` | 사진을 구글 Vision으로 읽어 `paddle_read.py`와 같은 모양의 JSON으로 남김. `GOOGLE_COMPARE`로 PaddleOCR 결과와 나란히 봄 |
| `score_real_photos.py` | 손글씨 실제 사진 9장의 OCR 결과 폴더 여러 개를 같은 정답으로 채점해 나란히 보여 줌 |
