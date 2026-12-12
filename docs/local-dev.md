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
| `.\scripts\test-backend.ps1` (Git Bash는 `cd backend && ./mvnw test`) | 자동 시험. 내장 DB로 돌아 로컬 DB·Docker 필요 없음 |
| `bash scripts/api-flow.sh` | 화면 없이 API 흐름 한 바퀴(등록 → 판독 → 확인 → 검토 값) |

- `backend/data/`는 Git 제외라 비밀번호가 올라가지 않습니다.
- 처음 켜면 Flyway가 표를 만들고 가상 데이터(차량 90대·부품 150개 등)를 넣습니다. 다시 넣으려면 DB를 비우고(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;`) 다시 켭니다.
- IntelliJ: `backend/pom.xml`을 Maven 프로젝트로 추가하고 `InventoryApplication` ▶ 실행(DB는 `npm run db:start`로 켜 둠).

## 3. 로그인 계정 (가상 데이터)

개발 DB에서는 **비밀번호 칸을 비우고** 이메일만으로 들어갑니다.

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
| `APP_DEV_LOGIN_ENABLED` | `false` | 비밀번호 없이 이메일만으로 로그인(개발 전용, `postgres.env`가 켬) |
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
