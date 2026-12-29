# 로컬 실행 (개발자 참고)

처음 켜는 순서는 [getting-started.md](getting-started.md)에 있습니다. 이 문서는 명령이 하는 일과 설정값을 모아 둔 참고용입니다.

## 1. 명령

| 명령 | 하는 일 |
|---|---|
| `npm run setup` | 처음 한 번. 개발 DB 만들기 · 화면을 실제 백엔드에 연결 · 초기 데이터와 가상 입출고 기록 넣기 |
| `npm start` | DB를 켜고 백엔드(http://localhost:8080)와 화면(http://localhost:5173)을 같이 켬. `Ctrl+C`로 백엔드·화면이 꺼짐(DB는 켜 둠) |
| `npm run backend` · `npm run front` | 하나만 켜기 |
| `npm run db:setup` · `db:start` · `db:stop` · `db:status` | DB 만들기·켜기·끄기·상태(`db:setup`은 `npm run setup` 안에서도 함) |
| `npm run db:sample` | 지난 7일의 가상 입출고 기록 30건과 근무조 마감을 내 개발 DB에 넣음(아래 설명. `npm run setup` 안에서도 함) |
| `.\scripts\test-backend.ps1` (Git Bash는 `cd backend && ./mvnw test`) | 자동 시험. 내장 DB로 돌아 로컬 DB·Docker 필요 없음 |
| `bash scripts/api-flow.sh` | 화면 없이 API 흐름 한 바퀴(등록 → 판독 → 확인 → 검토 값) |

- `backend/data/`는 Git 제외라 비밀번호가 올라가지 않습니다.
- 초기 데이터(DB v4.3)가 언제 들어가고 어떻게 다시 넣는지는 [database.md](database.md) 5장에 있습니다.
- 개발 DB에서도 비밀번호 5번 틀리면 잠깁니다. 서버 관리자 계정으로 설정 화면에서 풀거나 `POST /api/auth/unlock/{userId}`를 부르면 풀립니다.
- IntelliJ: `backend/pom.xml`을 Maven 프로젝트로 추가하고 `InventoryApplication` ▶ 실행(DB는 `npm run db:start`로 켜 둠).

### 가상 입출고 기록 넣기 (`npm run db:sample`)

재고·결산·정비원별 화면을 숫자가 있는 상태로 확인할 때 씁니다. 개발 DB는 PC마다 따로라서 **각자 한 번씩** 실행합니다.

- 정비원 6명이 5건씩, 입고 15건과 출고 15건입니다. 모두 승인까지 끝난 기록이고, 날짜는 실행한 날의 7일 전부터 1일 전까지입니다.
- 이미 쓰던 DB에도 들어가며 있던 문서와 마감은 그대로입니다. 두 번 실행해도 한 번만 들어갑니다. 백엔드를 켜 둔 채 실행해도 됩니다.
- 사진 자리에는 "시험용 가상 데이터" 그림이 들어갑니다. 실제 서류가 아니므로 다시 판독하지 마세요(품목이 바뀝니다).
- 사람이 확인·승인한 것이 아니라서 수정이력에는 남지 않습니다.
- 다른 문서가 없는 DB라면 넣은 뒤 재고는 정상 162개 · 안전재고 미만 29개 · 음수 1개(사용하지 않는 타이어 1개는 뺌), 승인된 입고 금액은 9,416,796원(부가세 빼면 8,560,727원)입니다.
- 내용은 `backend/src/main/resources/seed/sample_documents.csv`와 `sample_document_items.csv`에 있습니다.

## 2. 설정값

백엔드는 켤 때 `backend/data/postgres.env`, `backend/data/ai.env`를 읽습니다. 같은 이름의 환경변수가 있으면 환경변수가 이깁니다.
운영 서버(`SPRING_PROFILES_ACTIVE=prod`)에는 파일을 두지 않고 환경변수로만 넣습니다.

| 이름 | 기본값 | 설명 |
|---|---|---|
| `DB_URL` · `DB_USERNAME` · `DB_PASSWORD` | 개발 DB · `jeju` · 없음 | DB 접속. 비밀번호는 저장소에 적지 않음 |
| `APP_DEV_LOGIN_ENABLED` | `false` | 가상 계정에 개발용 비밀번호 넣기(개발 전용, `postgres.env`가 켬) |
| `APP_DEV_PASSWORD` | 없음 | 가상 계정이 함께 쓰는 개발용 비밀번호(`postgres.env`에 자동으로 만들어짐). 위 값이 `true`일 때만 씀 |
| `APP_SEED_ENABLED` | `false` | 빈 DB에 초기 데이터 넣기(`postgres.env`가 켬) |
| `APP_BOOTSTRAP_ADMIN_EMAIL` · `_PASSWORD` | 없음 | 관리팀이 한 명도 없을 때 첫 계정 만들기(첫 배포 때만, 첫 로그인 뒤 지움) |
| `APP_ADMIN_RECOVERY_HASH` · `_AT` | 없음 | 서버 관리자가 잠기거나 비밀번호를 잊었을 때 로그인 되살리기(실제 서버용, 2시간만 유효) |
| `APP_PHOTO_STORE` | `local`(운영 `azure`) | 사진 저장 위치 |
| `APP_PHOTO_DIR` | `./data/photos` | `local`일 때 사진 폴더 |
| `APP_PHOTO_AZURE_CONNECTION_STRING` · `_CONTAINER` | 없음 · `photos` | `azure`일 때 Blob 접속 정보 |
| `APP_AI_API_KEY` | 없음 | AI 판독 키(`ai.env`, `scripts/ai-setup.sh`가 넣음) |
| `APP_AI_BASE_URL` · `APP_AI_MODEL` | 없음 | AI 주소와 모델. 넣으면 운영 설정 값보다 먼저 씀(실제 서버용, 개발에서는 비워 둠) |
| `GOOGLE_VISION_API_KEY` | 없음 | 출고 서류를 읽는 구글 Vision 키(`ai.env`). 없으면 출고도 OCR 서버로 읽음 |
| `APP_READING_SCHEDULER_ENABLED` | `true` | 판독 작업·자동 넘김 |
| `PORT` | `8080` | |

AI 판독이 연결됐는지는 `GET /api/system/health`의 `aiBaseUrlSet`, `aiApiKeySet`이 모두 `true`인지로 봅니다.

## 3. OCR과 구글 Vision

판독은 **사진 상태 확인 → OCR이 글자 읽기 → AI가 칸 나누기** 순서입니다. 글자는 입고·출고 모두 **구글 Vision**이 읽습니다(출고 2026-12-18, 입고 2026-12-21). 예전에 입고를 읽던 PaddleOCR(OCR 서버, `npm run ocr`)은 2026-12-21에 뺐습니다. 출고 손글씨 실제 사진 9장에서 구글 36/56칸, PaddleOCR 25/56칸이었습니다.

- 키는 구글 클라우드 콘솔에서 Cloud Vision API를 켜고 만듭니다. "API 제한사항"에서 Cloud Vision API 하나만 쓰게 좁혀 둡니다. 키는 `backend/data/ai.env`의 `GOOGLE_VISION_API_KEY` 줄에 둡니다.
- 구글이 실패하면(한도 초과·인터넷 끊김·키 문제) 다른 OCR로 넘기지 않고 **판독 실패**로 남습니다. 이유는 문서의 판독 실패 문장(`read_error`)에 구글이 알려 준 그대로 남고, 관리팀이 다시 판독합니다.
- 키가 없으면 OCR 없이 예전처럼 AI가 사진만 보고 읽고, 판독 로그(`reading_jobs.ai_raw`)에 `구글_건너뜀`이 남습니다. 읽은 OCR과 그때 기준은 `OCR.엔진` · `OCR.기준_자신감`에 남습니다.
- 입고 서류(거래명세서·영수증)를 구글로 읽은 점수는 아직 없습니다. 지금까지의 입고 점수(120장)는 PaddleOCR 점수입니다.
- 요금: 매달 1,000장까지 무료, 넘으면 1,000장에 1.5달러(2026-12-18 기준). 무료 체험 크레딧은 기간이 끝나면 결제 계정을 정식으로 바꿔야 계속 쓸 수 있습니다.

**관련 설정** (관리자 설정 화면에서 바꿈. `ocr.*`, `photo.*`, `retake.*`, `ai.*`와 판독 모드(`reading.mode`)는 화면에서 빠져 있어, 서버를 켤 때 환경변수 `APP_SETTINGS_SHOW_ALL=true`를 넣어야 보임. 숫자의 근거는 설정 설명에 있음)

| 설정 | 기본값 | 뜻 |
|---|---|---|
| `ocr.timeout_seconds` | 60 | 구글 Vision 응답 기다리는 시간(초) |
| `ocr.google_url` | 구글 주소 | 구글 Vision 주소. 보통 바꾸지 않음 |
| `ocr.min_confidence_percent` | 75 | 구글 평균 자신감이 이보다 낮으면 "글자를 알아보기 어렵습니다" 다시 찍기(입고·출고 같은 기준). 임시값. 이미 쓰던 개발 DB의 86은 V9가 75로 바꿈 |
| `photo.blur_min` · `photo.dark_min` · `photo.min_long_side` | 5 · 35 · 800 | 흐림(선명도) · 어두움(밝기) · 작은 사진(긴 변 px) 기준. 미만이면 다시 찍기 |
| `retake.*` | 안내 문장 | 다시 찍기 때 정비원 화면에 보이는 문장 |
| `ai.ocr_read_prompt` | 코드 기본 문구 | AI가 OCR 글자를 칸에 나누는 규칙. 글자는 OCR 것을 그대로 씀 |

**시험 도구** (`scripts/ocr/`, 판독에는 필요 없음. 쓰는 법은 각 파일 맨 위 설명)

시험 도구용 Python 환경(Python 3.12)은 직접 만듭니다. 예전에 `npm run setup`이 만든 `C:\devtools\paddleocr-venv-test`가 있으면 그대로 써도 됩니다.

```
py -3.12 -m venv C:\devtools\paddleocr-venv-test
C:\devtools\paddleocr-venv-test\Scripts\python.exe -m pip install -r scripts/ocr/requirements.txt
```

| 파일 | 하는 일 |
|---|---|
| `score_ocr.py` | OCR 결과를 정답지(엑셀)와 비교해 채점 |
| `make_condition_samples.py` | 정상 사진을 일부러 어둡게·작게·돌리게·자르게 만듦(기준값 정할 때) |
| `vlm_split.py` | 사진 + OCR 글자를 AI에 보내 칸 나누기 시험(Cloudflare 계정 ID는 환경변수 `CF_ACCOUNT_ID`로만 받음) |
| `google_vision_read.py` | 사진 여러 장을 구글 Vision으로 읽어 사진마다 JSON으로 남김(채점 도구가 읽는 모양). `GOOGLE_COMPARE`로 예전 PaddleOCR 결과 폴더와 나란히 봄 |
| `score_real_photos.py` | 손글씨 실제 사진 9장의 OCR 결과 폴더 여러 개를 같은 정답으로 채점해 나란히 보여 줌 |
