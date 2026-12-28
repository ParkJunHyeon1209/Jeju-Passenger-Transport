# 제주여객자동차 정비 부품 재고 관리 — 프론트엔드

정비원이 입고·출고 서류를 사진으로 찍어 올리면 AI가 읽고, 정비원 확인과 관리팀 승인을 거친 문서만 재고에 반영하는 서비스의 웹 화면입니다.

- **정비팀 화면 (휴대폰):** 서류 등록, 판독 결과 확인, 근무조 마감, 재고 조회
- **관리팀 화면 (PC):** 대시보드, 문서 검토·승인, 재고 현황, 정비원별 현황, 장부, DB 관리, 설정(서버 관리자만)

실제 백엔드(Spring)에 연결해 씁니다. 백엔드 없이 화면만 볼 때는 MSW 가짜 서버로 동작시킬 수 있습니다(개발 모드의 기본값).

## 기술 스택

| 구분 | 사용 |
| --- | --- |
| 빌드 | Vite 8, TypeScript 7 (`tsc -b`) |
| UI | React 19, Emotion (`@emotion/styled`) |
| 라우팅 | React Router 7 (`createBrowserRouter`) |
| 서버 상태 | TanStack Query 5 |
| 클라이언트 상태 | Zustand 5 (`persist`로 로그인 정보 저장) |
| 가짜 API | MSW 3 |
| 린트 | oxlint |
| 테스트 | Vitest 5, Testing Library (jsdom) |

## 시작하기

Node.js 22 이상이 필요합니다.

```bash
npm install
npm run dev
```

http://localhost:5173 에서 열립니다.

| 명령 | 하는 일 |
| --- | --- |
| `npm run dev` | 개발 서버 실행 |
| `npm run build` | 타입 검사(`tsc -b`) 후 `dist/`로 빌드 |
| `npm run lint` | oxlint 검사 |
| `npm test` | 자동 테스트 한 번 실행 |
| `npm run test:watch` | 파일을 고칠 때마다 관련 테스트 다시 실행 |
| `npm run preview` | 빌드 결과 미리 보기 |

> 개발 서버는 프로젝트당 하나만 띄울 수 있습니다. `Found another Vite dev process` 오류가 나면 이미 켜진 서버를 먼저 끄세요.

## 환경 변수

| 변수 | `.env.development` | `.env.production` | 설명 |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | `/api` | `/api` | API 기본 주소 |
| `VITE_API_MOCKING` | `enabled` | `disabled` | `enabled`면 MSW 가짜 응답, `disabled`면 실제 백엔드 호출 |

- 개발 중 `/api` 요청은 Vite 프록시를 거쳐 `http://localhost:8080`(Spring)으로 갑니다. 실제 백엔드에 붙이려면 `.env.development.local`에 `VITE_API_MOCKING=disabled`를 넣으세요. `*.local` 파일은 git에 올라가지 않습니다.
- MSW는 개발 모드에서만 켜지며 운영 빌드에는 포함되지 않습니다.
- `VITE_`로 시작하는 값은 브라우저에 그대로 노출됩니다. API 키나 비밀번호는 넣지 마세요.

## 가짜 서버(MSW)로 써 보기

`VITE_API_MOCKING=enabled`일 때는 아래 이메일로 로그인할 수 있습니다. 가짜 서버는 비밀번호를 확인하지 않습니다. 첫 화면의 "정비팀 화면으로", "관리팀 화면으로" 버튼으로 바로 들어갈 수도 있습니다.

| 역할 | 이름 | 이메일 |
| --- | --- | --- |
| 정비원 (주간) | 고동현 | `mech.a@example.com` |
| 정비원 (야간) | 김태훈 | `mech.d@example.com` |
| 관리팀 | 현은지 | `admin.b@example.com` |
| 관리팀 (서버 관리자) | 오상우 | `admin.a@example.com` |

- 데이터는 메모리에만 있어서 새로고침하면 처음 상태로 돌아갑니다.
- 가짜 데이터는 `src/mocks/data/db.ts`, API 응답은 `src/mocks/handlers.ts`에 있습니다. 실제 API와 맞출 때 이 두 파일을 기준으로 비교하면 됩니다.

## 화면 구성

### 공통

| 경로 | 화면 |
| --- | --- |
| `/` | 첫 화면(로그인) |

### 정비팀 `/mechanic` (정비원만 접근)

| 경로 | 화면 |
| --- | --- |
| `/mechanic` | 홈: 확인이 필요한 문서, 오늘 등록 현황 |
| `/mechanic/register/:direction` | 입고(`IN`)·출고(`OUT`) 서류 촬영·등록 |
| `/mechanic/documents/:id` | 판독 결과 확인 (확인 한 번에 관리팀 검토로 넘어감) |
| `/mechanic/closing` | 근무조 마감 |
| `/mechanic/stock` | 재고 조회 |
| `/mechanic/history` | 내 등록 내역 |

### 관리팀 `/admin` (관리팀만 접근)

| 경로 | 화면 |
| --- | --- |
| `/admin` | 대시보드 |
| `/admin/review` | 문서 검토 목록 |
| `/admin/review/:id` | 문서 검토·수정·승인 |
| `/admin/stock` | 재고 현황 |
| `/admin/stock/:partId` | 품목별 입출고 내역 |
| `/admin/stock/adjustments` | 재고 수정 이력 |
| `/admin/mechanics` | 정비원별 현황 (마감 현황 / 입출고 기록) |
| `/admin/books` | 장부 (월 결산, 입출고 대장, 정비일지, 증빙 문서). 옛 주소 `/admin/settlement`도 여기로 옴 |
| `/admin/db` | DB 관리 (부품 별칭, 부품 목록과 품번, 차종별 차량, 거래처, 변경 이력, 기존 기록 정리와 표기 묶기 규칙) |
| `/admin/db/vehicles/:typeId` | 차종별 차량 |
| `/admin/settings` | 설정 (서버 관리자만) |

## 문서 상태 흐름

```
사진 등록 → AI 판독 → 정비원 확인 → 관리팀 검토·승인 → 재고 반영
           (WAITING/READING)  (MECHANIC_PENDING)  (REVIEW_PENDING)   (CONFIRMED)
```

- 재고에는 **승인된(`CONFIRMED`) 문서만** 반영됩니다.
- 정비원이 취소하면 `MECHANIC_CANCELLED`가 되고 다시 촬영합니다. 관리팀이 반려하면 `REJECTED`가 됩니다.

## 폴더 구조

```
src/
├── api/          # fetch 클라이언트, TanStack Query 훅(queries.ts), QueryClient
├── components/
│   ├── ui/       # Button, Badge, Dialog, Table, Tabs, Toast 등 공통 UI
│   ├── layout/   # 정비팀·관리팀·공개 레이아웃, RequireRole(권한 확인)
│   ├── domain/   # 재고 표, 통계 카드 등 업무 컴포넌트
│   └── charts/   # 대시보드 차트
├── hooks/        # useSession (로그인·로그아웃)
├── lib/          # 문서 규칙, 날짜·숫자 형식, 이미지 처리
├── mocks/        # MSW 핸들러와 가짜 데이터
├── pages/        # 화면 (admin/, mechanic/, 공통)
├── router/       # 라우트 정의
├── stores/       # Zustand 저장소 (useAuthStore)
├── styles/       # 테마, 전역 스타일
├── test/         # 테스트 공통 설정, 시험용 기본 데이터(fixtures.ts), 테마를 씌워 그리는 함수(render.tsx), 페이지 테스트 도구(app.ts)
└── types/        # 도메인 타입
```

`@/`는 `src/`를 가리킵니다. (예: `import { Button } from '@/components/ui/Button'`)

## 테스트

- 테스트 파일은 대상 파일 옆에 `이름.test.ts`(화면은 `.test.tsx`)로 둡니다. (예: `src/lib/ledger.ts` → `src/lib/ledger.test.ts`)
- 데이터는 `src/test/fixtures.ts`의 기본값에서 확인하려는 값만 바꿔 씁니다. 화면은 `renderWithTheme`으로 그립니다.
- 페이지 테스트는 `src/test/app.ts`의 `openPage(주소, 계정)`으로 실제 앱(라우터·권한 확인 포함)을 그립니다. 서버는 목업 서버(`src/mocks/handlers.ts`)가 대신하고, 테스트마다 데이터가 처음으로 돌아갑니다. 시각은 2026-12-10 13:30으로 고정되어 있고 `setNow`로 바꿉니다.
- 백엔드나 개발 서버를 켜지 않아도 됩니다. 서버와 실제로 맞물리는지는 이 테스트로 확인되지 않으므로 실제 백엔드에 붙여 따로 봅니다.
- 날짜는 한국 시간으로 고정되어 있습니다(`vite.config.ts`).

## 개발 규칙

- **Emotion 커스텀 속성은 `$`로 시작합니다.** (`$tone`, `$active` 등) HTML 태그에 넘어가지 않게 하기 위해서입니다. `styled(Link)`처럼 다른 컴포넌트를 감쌀 때는 `shouldForwardProp`을 지정합니다.
- **색과 간격은 `src/styles/theme.ts`의 값을 씁니다.** 상태 배지 색은 화면에서 직접 정하지 않고 `Badge`의 속성으로 정합니다.
- **서버 데이터는 TanStack Query 훅(`src/api/queries.ts`)으로만 가져옵니다.** 컴포넌트에서 직접 fetch하지 않습니다.
- **로그인 정보만 브라우저에 저장합니다.** `useAuthStore`는 `partialize`로 `user`만 저장합니다. 로그아웃하면 Query 캐시도 함께 비웁니다.
- **커밋 전에 `npm run build`와 `npm run lint`를 통과시킵니다.**
