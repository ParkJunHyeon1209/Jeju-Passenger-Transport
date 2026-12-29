# Jeju-Passenger-Transport

미래내일 일경험 · 제주여객자동차 정비 부품 재고 관리 서비스

정비원이 부품 서류(거래명세서·영수증·정비일지) 사진만 찍어 올리면 AI가 판독해 차종에 맞는 표준 부품코드로 기록하고, 관리팀이 검토·승인한 문서만 재고에 반영합니다.

## 무엇을 해결하나요

- **출고 누락:** 정비일지를 쓰고도 재고 기록을 빠뜨리는 일을 줄입니다. 정비원별 마감 현황과 입출고 기록으로 관리팀이 바로 확인합니다.
- **수기 입력 부담:** 서류를 손으로 옮겨 적지 않고 사진 한 장으로 등록합니다.
- **부품 이름 표기 차이:** 같은 부품도 "B패드 앞", "브레이크 패드(전륜)"처럼 다르게 적힙니다. 품번·별칭·차량의 차종과 연식으로 표준코드를 정하고, 관리팀이 한 번 고친 표기는 기억해 다음 서류부터 자동으로 연결합니다.
- **결산 증빙:** 승인된 문서와 원본 사진을 기간별로 모아 결산 자료로 씁니다.

## 사용자

| 사용자 | 기기 | 주요 업무 |
| --- | --- | --- |
| 정비팀 (정비원) | 휴대폰 | 입고·출고 서류 촬영·등록, 판독 결과 확인, 근무조 마감, 재고 조회 |
| 관리팀 | PC | 문서 검토·수정·승인, 재고 현황, 정비원별 현황, 장부, 기준 정보 관리 |

## 문서 처리 흐름

```
사진 등록 → AI 판독 → 정비원 확인 → 관리팀 검토·승인 → 재고 반영
```

재고에는 관리팀이 **승인한 문서만** 반영됩니다. 판독 중이거나 확인·검토 대기 중인 문서는 재고 수량에 들어가지 않습니다.

## 저장소 구성

| 폴더 | 내용 | 기술 |
| --- | --- | --- |
| [`frontend/`](frontend/) | 웹 화면. 실제 백엔드에 연결해 쓰고, 백엔드 없이 볼 때는 가짜 서버(MSW)로 동작 | React 19, TypeScript, Vite, Emotion, TanStack Query, Zustand, MSW |
| [`backend/`](backend/) | API 서버 | Spring Boot 3.5(Spring Framework 6.2), Java 17, PostgreSQL 16 |
| [`docs/`](docs/) | 업무 흐름, API, 코드 구조, 실행 방법, 정한 것 | |
| [`scripts/`](scripts/) | 서버 켜기, 개발 DB, 시험 | |

배포는 Azure(서버 + 관리형 DB, 사진은 Blob Storage)를 사용합니다.

## 실행해 보기

**화면만(가짜 서버):** `cd frontend` → `npm install` → `npm run dev` → http://localhost:5173 . 계정은 [frontend/README.md](frontend/README.md)를 보세요.

**백엔드:** JDK 17, Node.js 20, PostgreSQL 16 프로그램이 필요합니다. 저장소 맨 위에서:

```bash
npm run db:setup   # 처음 한 번: 개발 DB 만들기
npm start          # 개발 DB + 백엔드(8080) + 화면(5173)
```

개발 DB에서는 `mech.a@example.com`(정비원), `admin.a@example.com`(관리팀)으로 들어갑니다. 비밀번호는 `backend/data/postgres.env`의 `APP_DEV_PASSWORD` 줄에 있습니다. 판독은 기본이 시뮬레이션이라 AI 서버 없이도 흐름 전체를 볼 수 있습니다. 자세한 내용은 [docs/local-dev.md](docs/local-dev.md).

## 문서

| 문서 | 내용 |
|---|---|
| [docs/flows.md](docs/flows.md) | 사용자 흐름: 누가 어떤 순서로 무엇을 하는지, 문서 상태, 잘 안 됐을 때 |
| [docs/api.md](docs/api.md) | API 주소와 공통 규칙 |
| [docs/architecture.md](docs/architecture.md) | 코드 구조와 지킬 원칙 |
| [docs/local-dev.md](docs/local-dev.md) | 로컬 실행, 설정값, AI 판독 켜기 |
| [docs/decisions.md](docs/decisions.md) | 정한 것, 아직 정할 것, 남은 일 |
| [docs/테이블정의서.xlsx](docs/테이블정의서.xlsx) | DB 테이블과 칼럼의 뜻 |
| [docs/인수인계/](docs/인수인계/) | 역할별 매뉴얼(정비원·관리팀·서버 관리자, Word) |

## 일정

2026년 12월 9일(화)부터 12월 30일(수)까지, 평일 15일 (12월 25일 제외)

| 마일스톤 | 날짜 | 내용 |
| --- | --- | --- |
| M1 | 12/10 | 착수·범위 확정 |
| M2 | 12/11 | 설계 확정 (화면 목록·시안, DB·API 설계) |
| M3 | 12/15 | 공통 기반 (로그인·역할, 초기 데이터, 사진 업로드, 코드 결정) |
| M4 | 12/18 | 1순위 기능 완료 · 중간 점검 |
| M5 | 12/24 | 기능 동결 |
| M6 | 12/30 | 최종 발표 |

## 협업 규칙

- 비밀값(API 키, DB 비밀번호)은 커밋하지 않습니다. 백엔드는 `backend/data/`(Git 제외), 화면은 `*.local` 파일(예: `frontend/.env.development.local`)에 둡니다. AI 서버 주소도 저장소에 넣지 않고 설정 화면에서 넣습니다.
- 수정이력에는 그때 일어난 일과 판단 근거(기준값·숫자·시각)만 남기고, 비밀값은 남기지 않습니다.
- 커밋 전에 프론트엔드는 `npm run build`와 `npm run lint`, 백엔드는 `.\scripts\test-backend.ps1`을 통과시킵니다.
