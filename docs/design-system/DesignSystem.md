# 제주여객 정비 부품 재고 디자인시스템

정비팀 휴대폰 화면과 관리팀 PC 화면이 같은 서비스처럼 보이도록 정한 **색 · 글꼴 · 크기 · 부품 · 문구 규칙**입니다. 디자인을 정하거나, 화면을 고치거나, 새 화면을 만들 때 먼저 봅니다.

> **한눈에**: 정비 일지장처럼 차분하게. 종이 같은 바탕, 읽히는 글자, 필요한 곳에만 색.
> 넓은 면은 흰색·연회색이 차지하고, 브랜드 남색은 헤더·GNB와 포인트에만, 상태색은 의미대로만 씁니다.

- 기준: 2026-12-21 `frontend/src` 코드. 색 값은 기획 시안에 맞춰 새로 정했습니다([2026-12-21 색 변경](#2026-12-21-색-변경-기획-시안)).
- 값이 이 문서와 [`theme.ts`](../../frontend/src/styles/theme.ts) 사이에 다르면 **`theme.ts`가 맞습니다.** 문서를 고쳐 주세요.
- 이 폴더(`docs/design-system/`)는 화면 배포 묶음에 들어가지 않습니다.

## 차례

1. [읽기 전에](#읽기-전에)
2. [색](#색)
3. [글꼴](#글꼴)
4. [크기 · 간격 · 모양](#크기--간격--모양)
5. [화면 폭](#화면-폭)
6. [아이콘 · 모션 · 레이어](#아이콘--모션--레이어)
7. [부품](#부품)
8. [빈 화면 · 오류](#빈-화면--오류)
9. [말투와 문구](#말투와-문구)
10. [누구나 쓰기 편하게](#누구나-쓰기-편하게)
11. [고칠 때](#고칠-때)
12. [2026-12-16 색 변경](#2026-12-16-색-변경)

## 읽기 전에

| 말 | 뜻 |
| --- | --- |
| 디자인 값 | 색 · 크기에 붙인 이름입니다. `theme.colors.primary`처럼 씁니다. 화면은 값을 직접 쓰지 않고 이 이름을 씁니다. 그래서 `theme.ts` 한 곳만 바꾸면 모든 화면이 같이 바뀝니다. |
| 부품 | 버튼 · 카드 · 뱃지처럼 화면을 이루는 조각입니다. `frontend/src/components/`에 있습니다. |
| px | 화면 크기 단위입니다. 휴대폰 화면 폭이 보통 360–430px, 노트북은 1280–1440px입니다. |
| 대비 `4.5 : 1` | 글자색과 바탕색의 밝기 차이입니다. 작은 글자는 **4.5 : 1 이상**, 큰 글자(18px 이상 또는 14px 굵게)·선·막대처럼 글자가 아닌 표시는 **3 : 1 이상**이어야 잘 보입니다(WCAG 2.1 AA). |
| 정비원 화면 / 관리팀 화면 | 정비원은 휴대폰(`MechanicLayout`), 관리팀은 PC(`AdminLayout`)로 씁니다. |

## 색

모든 색 값은 [`theme.ts`](../../frontend/src/styles/theme.ts)에 있습니다. 화면 코드에 색 값(`#…`)을 직접 쓰지 않습니다. 예외는 [사진 보기 화면 · 결산 인쇄물](#직접-쓰는-색-예외)뿐입니다.

### 브랜드 색

| 이름 | 값 | 쓰는 곳 |
| --- | --- | --- |
| 남색 `colors.primary` | `#14274E` | 관리팀 왼쪽 메뉴 바탕, 정비원 상단 띠, 주요 버튼, 선택된 탭·메뉴, 체크박스, 포커스 링(2px, 흰 바탕 14.7 : 1) |
| 진한 남색 `colors.primaryDark` | `#0C1A36` | 주요 버튼에 마우스를 올렸을 때 |
| 옅은 남색 `colors.primarySoft` | `#E7EBF3` | 선택된 줄 바탕, 열린 드롭다운 표시. 포커스 링으로는 쓰지 않습니다 |
| 노랑 `colors.accent` | `#E3C25E` | 막대. 흰 바탕 위 글자로 쓰지 않습니다(1.7 : 1) |
| 메뉴 글자 `colors.sidebarText` | `#F2F0EA` | 남색 위 글자·아이콘(관리팀 왼쪽 메뉴, 정비원 상단 띠). 12.9 : 1 |
| 메뉴 보통 글자 `colors.navText` | `#B3BDD3` | 관리팀 왼쪽 메뉴에서 선택되지 않은 메뉴. 남색 위 7.8 : 1 |
| 선택 메뉴 바탕 `colors.navActiveBg` | `#1B326D` | 관리팀 왼쪽 메뉴에서 선택된 메뉴 바탕. 흰 글자 12.2 : 1 |
| 파랑 포인트 `colors.point` | `#265BFF` | 대시보드 큰 숫자, 차량별 막대, 마감률 막대, 카드 머리 이동 링크(재고 부족·음수 카드의 링크는 빨강 `status.danger.fg`). 흰 바탕 5.2 : 1 |
| 옅은 파랑 `colors.pointSoft` · `pointBorder` · `pointMuted` | `#E8EEFF` · `#D3DEFB` · `#4E5F93` | 대시보드 오늘 처리할 일 상자의 바탕 · 선 · 보조 글자(5.4 : 1). `pointSoft`는 마감률 막대 빈 칸에도 씁니다(채운 칸과 4.5 : 1) |
| 마감률 100% `colors.closingFull` | `#16A34A` | 마감률 막대가 100%일 때. 100% 미만은 `colors.point`. 흰 바탕 3.3 : 1이라 막대에만 씁니다 |

대시보드 본문은 글자 · 선 · 상태 색이 아래 표와 다릅니다. [2026-12-24 대시보드 색 변경](#2026-12-24-대시보드-색-변경-시안)을 봅니다.

### 글자 색

| 이름 | 값 | 흰 바탕 대비 | 쓰는 곳 |
| --- | --- | --- | --- |
글자 색은 **3단계만** 씁니다. 중요한 글일수록 진하게, 덜 중요할수록 색을 뺍니다.

| 단계 | 이름 | 값 | 흰 바탕 대비 | 쓰는 곳 |
| --- | --- | --- | --- | --- |
| 1 제목 | `colors.text` | `#141414` | 18.4 : 1 | 페이지·카드·목록 줄 제목, 요약 타일 값, 판단 근거 제목. `h1`~`h4`는 전역으로 이 색 |
| 2 본문 | `colors.textBody` | `#141414` | 18.4 : 1 | 표 칸, 입력칸, 설명·안내 문장, 라벨, 뒤로 가기 링크. `body` 기본 색. 제목과 같은 색이라 굵기로 나눕니다 |
| 3 부가 | `colors.textMuted` | `#55524C` | 7.8 : 1 (회색 바탕 6.3 : 1) | 날짜·시각·작성자·개수, 표 머리, 캡션, 차트 축, 단위 |

- 작은 글자 크기(`caption`·`tag`·`micro`)의 회색 글은 `textMuted`, 그보다 큰 설명은 `textBody`를 씁니다. `#767676`처럼 더 옅은 회색은 회색 바탕에서 4.5 : 1이 안 나와 쓰지 않습니다.
- 판단 근거, 수량, 금액처럼 **판단에 쓰는 정보**는 `text`나 `textBody`로 씁니다. `textMuted`로 쓰지 않습니다.
- 크기를 키울 자리가 없으면 **굵기(700 vs 400)와 색 단계**로만 위계를 나눕니다. 예: 목록 줄 = 제목 `rowTitle`+`text`, 덧붙임 `caption`+`textMuted`.
- 같은 모양은 같은 위계를 씁니다.
  - 페이지 머리: 제목 `pageTitle`, 설명 `body`+`textBody`, 사이 4px.
  - 카드 머리: 제목 `cardTitle`, 설명 `bodySub`+`textBody`.
  - 요약 타일: 라벨 `bodySub`+`textBody`(굵지 않게), 값 굵게+`text`. 페이지 맨 위 흰 타일의 값은 `pageTitle`, 회색 칸 안은 `sectionTitle`.
- 소제목 위쪽 여백은 소제목과 본문 사이 여백의 약 2배로 둡니다(예: 구역 사이 18px, 소제목–본문 8px).
- 포인트 색(브랜드 파랑) 글자는 한 화면에서 가장 먼저 눌러야 할 것 하나에만 씁니다.
- 파랑·색 바탕 위 글자는 흰색(`#fff`)을 투명도 없이 씁니다. `rgba(255,255,255,.78)`처럼 흐리게 하면 대비가 떨어집니다.

### 바탕 · 선

| 이름 | 값 | 쓰는 곳 |
| --- | --- | --- |
| 종이 `colors.background` | `#FFFFFF` | 카드, 패널, 입력칸, 표 |
| 회색 종이 `colors.surface` | `#E8E8E6` | PC에서 정비원 화면 바깥 바탕, 탭 묶음 바탕, 표 머리, 대시보드 오늘 할 일 건수 칸 |
| 옅은 회색 `colors.surfaceSoft` | `#EFEEEB` | 정비원 홈 숫자 상자 바탕 |
| 책상 `colors.canvas` | `#F7F7F6` | 관리팀 본문 바탕, 정비원 화면 바탕 |
| 줄 `colors.border` | `#CFCBC2` | 카드 테두리, 표 줄, 목록 구분선 |
| 진한 줄 `colors.borderStrong` | `#8F8A80` | 입력칸 · 보조 버튼 테두리처럼 **경계가 기능인 선**. 3.4 : 1 |

`border`는 장식선입니다. 입력칸 · 선택 칩처럼 어디까지 누르는지 보여야 하는 곳은 `borderStrong`을 씁니다.

### 상태 색

상태는 **색 + 글자(필요하면 아이콘)** 로 보여 줍니다. 색만으로 구분하지 않습니다.

| 상태 | 글자 `fg` | 바탕 `bg` | 테두리 `border` | 막대 `solid` | 쓰는 곳 |
| --- | --- | --- | --- | --- | --- |
| 성공 `success` | `#2F6B3F` | `#E4EFE6` | `#B9D5BD` | `#3D7A4C` | 확정, 판독 완료, 승인 가능, 마감 완료 |
| 경고 `warning` | `#86672E` | `#F8F1DD` | `#E3C25E` | `#86672E` | 검토 대기, 부족 재고, 마감 전, **다시 찍기**(반려 문서 · 다시 찍을 문서 · 사유), 판독 실패 안내 |
| 위험 `danger` | `#A4493D` | `#F7E4E1` | `#E2B3AB` | `#A4493D` | 음수 재고, 막음, 미확인, 오류 |
| 안내 `info` | `#2E59B1` | `#E7EDF8` | `#B5C6E8` | `#2E59B1` | 정비원 확인 대기, 판독 중 |
| 중립 `neutral` | `#55524C` | `#DEDBD4` | `#CFCBC2` | `#55524C` | 취소, 대기 |

- `fg`는 `bg` 위에서 4.5 : 1 이상입니다. 흰 바탕에 바로 글자로 써도 됩니다.
- `solid`는 진한 뱃지 바탕처럼 **면으로 칠하는 곳**에 씁니다. 흰 바탕과 3 : 1 이상입니다.
- 상태색을 장식으로 쓰지 않습니다. 빨강은 "문제가 있다"는 뜻일 때만 씁니다.
- **다시 찍기는 경고(주황)입니다.** 오류가 아니라 정비원이 할 일이기 때문입니다. 빨강은 음수 재고 · 막음 · 오류와 등록 취소 같은 되돌리기 어려운 버튼에만 씁니다.

### 입고 · 출고 색

| 이름 | 값 | 쓰는 곳 |
| --- | --- | --- |
| 입고 `chart.in` | `#2E59B1` | 차트 막대, 입고 수량 글자, 정비원 홈 입고 버튼 바탕(흰 글자 6.6 : 1) |
| 입고 점 `chart.inDot` | `#3B6BFF` | 입고 표시 점(표·필터·열 머리). 흰 바탕 4.4 : 1, 표 머리 회색 위 3.6 : 1이라 작은 글자로는 쓰지 않습니다 |
| 출고 `chart.out` | `#E3C25E` | 차트 막대, 정비원 홈 출고 버튼 바탕. 흰 바탕 1.7 : 1이라 **글자로 쓰지 않습니다** |
| 출고 점 `chart.outDot` | `#F59E0B` | 출고 표시 점(표·필터·열 머리). 흰 바탕 2.15 : 1로 3 : 1에 못 미치지만, 늘 '출고' 글자와 함께 써서 예외로 둡니다 |
| 출고 글자 `chart.outText` | `#A06000` | 출고 수량 글자(재고 현황). 흰 바탕 5.0 : 1 |
| 진한 출고 `chart.outStrong` | `#86672E` | 근무조 마감 화면 카드. 흰 글자 5.3 : 1 |
| 진한 출고 올림 `chart.outStrongHover` | `#6F5525` | 출고 면에 마우스를 올렸을 때. 흰 글자 7.0 : 1 |
| 옅은 출고 `chart.outSoft` | `#F8F1DD` | 마감 카드 마우스 올림 바탕. 진한 출고 글자 4.7 : 1 |
| 차트 격자 `chart.grid` | `#DEDBD4` | 차트 격자선 |
| 차트 축 `chart.axis` | `#55524C` | 차트 축 글자 |

입고·출고 색은 **항목을 따라갑니다.** 모든 화면과 차트에서 입고는 파랑, 출고는 노랑(표시 점은 더 선명한 주황)입니다. 출고 노랑은 흰 바탕에서 옅어 막대·면에만 쓰고, 수량 글자는 `outText`, 흰 글자를 올리는 면은 진한 출고(`outStrong`)를 씁니다. 차트에는 범례를, 표시 점에는 글자(입고 · 출고)를 꼭 함께 둡니다. 출고에 빨강 계열은 쓰지 않습니다.

### 색 쓰는 규칙

- **브랜드 남색은 헤더 · GNB와 포인트에만 씁니다.** 정비원 상단 띠와 관리팀 왼쪽 메뉴는 남색입니다. 본문에서는 주요 버튼, 선택 상태, 포커스에만 쓰고, 큰 배경 · 카드 · 상태바를 남색으로 칠하지 않습니다.
- **한 화면의 주요 버튼(남색 채움)은 하나**입니다. 나머지는 보조 버튼(흰 바탕 + 진한 줄)입니다.
- **정비원 홈의 입고 · 출고 버튼은 입고 · 출고 색**으로 칠합니다. 입고는 파랑 + 흰 글자, 출고는 노랑 + 먹색 글자(10.7 : 1)입니다. 노랑 위에 흰 글자를 쓰지 않습니다.
- **정비원 홈 근무조 마감 버튼**은 `출고 등록 모두 완료` = 남색 채움, `쓴 부품 없음` = 흰 바탕 + 남색 테두리입니다. 고를 수 없는 이유는 버튼 아래에 쓰고, 정비원이 처리할 일(반려 · 재촬영)이면 경고색 + 아이콘, 아니면 옅은 글자입니다. 마감한 결과는 성공 초록으로 보여 줍니다.
- **꼭 필요하지 않은 뱃지는 붙이지 않습니다.** 뱃지는 상태를 알려야 할 때만 씁니다. 같은 상태를 글자와 뱃지로 두 번 보여 주지 않습니다.
- 흰색은 하나(`#fff`)입니다. 카드 면, 입력칸, 색 바탕 위 글자에 씁니다.

### 직접 쓰는 색 (예외)

| 곳 | 값 | 이유 |
| --- | --- | --- |
| 사진 보기 · 다시 찍기 화면 바탕 | `#000`, `#3D4248`, `#4A3F37` | 사진이 잘 보이도록 어두운 바탕 |
| 결산 인쇄물(`SettlementReport`) | `#111`, `#444`, `#555`, `#BBB` 등 | 흑백 인쇄용 |
| 짧은 안내(`Toast`) | 바탕 `#1F2933`, 상태 글자 `#FF9C9C` · `#FFD27A` · `#8FE3A4` | 어두운 바탕 위 상태색 |
| 첫 화면(`LandingPage`) | 파랑 그라데이션 | 소개용 화면 |

<details>
<summary>복사용 색 값 표</summary>

| 이름 | 값 |
| --- | --- |
| `colors.primary` | `#14274E` |
| `colors.primaryDark` | `#0C1A36` |
| `colors.primarySoft` | `#E7EBF3` |
| `colors.accent` | `#E3C25E` |
| `colors.text` | `#141414` |
| `colors.textBody` | `#141414` |
| `colors.textMuted` | `#55524C` |
| `colors.border` | `#CFCBC2` |
| `colors.borderStrong` | `#8F8A80` |
| `colors.background` | `#FFFFFF` |
| `colors.surface` | `#E8E8E6` |
| `colors.surfaceSoft` | `#EFEEEB` |
| `colors.canvas` | `#F7F7F6` |
| `colors.sidebarText` | `#F2F0EA` |
| `colors.navText` / `colors.navActiveBg` | `#B3BDD3` / `#1B326D` |
| `colors.point` / `pointSoft` / `pointBorder` / `pointMuted` | `#265BFF` / `#E8EEFF` / `#D3DEFB` / `#4E5F93` |
| `colors.danger` | `#A4493D` |
| `colors.warning` | `#86672E` |
| `status.success` | fg `#2F6B3F` · bg `#E4EFE6` · border `#B9D5BD` · solid `#3D7A4C` |
| `status.warning` | fg `#86672E` · bg `#F8F1DD` · border `#E3C25E` · solid `#86672E` |
| `status.danger` | fg `#A4493D` · bg `#F7E4E1` · border `#E2B3AB` · solid `#A4493D` |
| `status.info` | fg `#2E59B1` · bg `#E7EDF8` · border `#B5C6E8` · solid `#2E59B1` |
| `status.neutral` | fg `#55524C` · bg `#DEDBD4` · border `#CFCBC2` · solid `#55524C` |
| `chart.in` / `chart.out` / `chart.outStrong` | `#2E59B1` / `#E3C25E` / `#86672E` |
| `chart.inDot` / `chart.outDot` / `chart.outText` | `#3B6BFF` / `#F59E0B` / `#A06000` |
| `chart.outStrongHover` / `chart.outSoft` | `#6F5525` / `#F8F1DD` |
| `chart.grid` / `chart.axis` | `#DEDBD4` / `#55524C` |

</details>

## 글꼴

| 글꼴 | 쓰는 곳 |
| --- | --- |
| Pretendard | 기본 글꼴로 지정 |
| Apple SD Gothic Neo · 맑은 고딕 | Pretendard가 없을 때 쓰는 시스템 글꼴 |

지금은 Pretendard 파일을 따로 불러오지 않아서 대부분 기기에서 시스템 글꼴로 보입니다. Pretendard로 통일하려면 글꼴 파일을 `frontend/public`에 두고 불러오는 코드를 추가해야 합니다(정할 것).

### 글씨 위계

글씨는 [`theme.ts`](../../frontend/src/styles/theme.ts)의 `typography`에 정한 **14단계**만 씁니다. 화면 코드에 `font-size` · `font-weight` · `line-height`를 직접 쓰지 않습니다. 크기 · 굵기 · 행간 · 자간이 한 묶음으로 들어갑니다.

```tsx
const Title = styled.h2`
  ${({ theme }) => theme.typography.cardTitle}
  color: ${({ theme }) => theme.colors.text};
`
```

| 위계 `typography.*` | 크기 · 굵기 · 행간 · 자간 | 관리팀 크기 | 쓰는 곳 |
| --- | --- | --- | --- |
| `display` | 36px · 800 · 1.2 · -0.02em | 40px | 대시보드 큰 숫자, 첫 화면 큰 제목 |
| `pageTitle` | 24px · 800 · 1.3 · -0.02em | 26px | 관리팀 페이지 제목(`PageHeader`), 로그인 제목, 결산 숫자 칸 |
| `mobileTitle` | 22px · 800 · 1.3 · -0.02em | - | 정비원 화면 제목(`MobileTitle`), 문서 화면 부품 이름 |
| `sectionTitle` | 18px · 700 · 1.4 · -0.01em | 20px | 대화상자 제목, 구역 제목, 정비원 홈 입고·출고 버튼, 강조 수치 |
| `cardTitle` | 16px · 700 · 1.4 | 18px | 카드 · 패널 제목, 큰(lg) 버튼 |
| `rowTitle` | 15px · 700 · 1.4 | 16px | 정비원 목록 줄 제목, 정비원 화면 강조 값, 로고 글자(800) |
| `bodyLarge` | 15px · 400 · 1.6 | 16px | 정비원 안내 문장, 첫 화면 설명 |
| `bodyStrong` | 14px · 600 · 1.5 | 15px | 기본(md) 버튼, 선택 칩, 표 안 강조 |
| `body` | 14px · 400 · 1.5 | 15px | 표, 입력칸, 일반 글. **페이지 기본값**(`body`) |
| `label` | 13px · 600 · 1.4 | 14px | 입력칸 라벨, 작은(sm) 버튼, 입고 · 출고 표시 |
| `bodySub` | 13px · 400 · 1.5 | 14px | 설명, 안내 |
| `tag` | 12px · 600 · 1.4 | 13px | 뱃지, 표 머리, 개수 표시 |
| `caption` | 12px · 400 · 1.4 | 13px | 시각 · 작성자 같은 덧붙임 정보 |
| `micro` | 11px · 600 · 1.3 | 12px | 정비원 탭바, 차트 축, 관리팀의 촘촘한 표 칸에만 |

- **위에서 아래로 중요한 순서**입니다. 제목과 그 아래 설명은 한 단계 이상 떨어뜨립니다(예: `cardTitle` 아래 `bodySub`).
- **굵기는 400 · 600 · 700 · 800 네 가지**만 씁니다. 500은 쓰지 않습니다.
- 같은 위계 안에서 **굵기만 바꿀 때**(선택된 탭 · 드롭다운 항목, 현재 단계)는 위계 뒤에 `font-weight`를 덧붙입니다. 크기를 바꾸고 싶으면 다른 위계를 고릅니다.
- 여러 줄 코드 · 설정값(`pre`, 고정폭 입력칸)은 위계 뒤에 `line-height`만 덧붙여도 됩니다. 개수 알약처럼 높이를 맞추는 `line-height: 20px`도 됩니다.
- **정비원 화면의 읽어야 하는 글은 `body`(14px) 이상**입니다. `caption`(12px)은 시각처럼 덧붙임 정보에만, `micro`(11px)는 탭바에만 씁니다.
- SVG 차트처럼 CSS 묶음을 못 쓰는 곳은 숫자 값 `theme.typeScale.micro.size`를 씁니다. `!important`가 필요한 곳도 같습니다.
- **관리팀 화면은 한 단계 큰 크기**(표의 '관리팀 크기')를 씁니다. 관리팀 글씨가 전체적으로 작다는 의견을 받아 본문급은 1px, 제목급은 2px(큰 숫자는 4px) 키웠습니다. 굵기 · 행간 · 자간은 같습니다. `AdminLayout`이 `adminTheme`으로 테마를 덮어쓰므로 화면 코드는 똑같이 `theme.typography.*`만 쓰면 되고, 대화상자 · 드롭다운도 따라 커집니다. 정비원 · 첫 화면 · 로그인은 기본 크기입니다.
- 표의 날짜 · 시각 칸은 `className="muted nowrap"`으로 부가 색 + 한 줄로 둡니다.
- 예외: 결산 인쇄물(`SettlementReport`)은 인쇄용 `pt` 단위를 따로 씁니다.

한글은 단어가 중간에 끊기지 않게 줄을 바꿉니다(`word-break: keep-all`). 정비원 화면은 실제 휴대폰 폭에서 줄바꿈을 확인합니다.

## 크기 · 간격 · 모양

| 무엇 | 값 | 디자인 값 |
| --- | --- | --- |
| 관리팀 본문 최대 폭 | 1200px | `layout.maxWidth` |
| 관리팀 왼쪽 메뉴 폭 | 232px | `layout.sidebarWidth` |
| 관리팀 위쪽 막대 | 64px | `layout.headerHeight` |
| 관리팀 열린 탭 띠 | 44px | `layout.pageTabsHeight` |
| 정비원 화면 최대 폭 | 480px | `layout.mobileWidth` |
| 정비원 헤더 / 탭바 | 56px / 64px | |
| 정비원 누를 수 있는 곳 | 48px 이상 (목록 줄 56px) | |

간격은 8px가 기본이고 2 · 4 · 6 · 12 · 16 · 20px를 함께 씁니다. 카드 안쪽 여백은 16–20px, 정비원 화면 블록 사이는 16px입니다.

**모서리**

- 버튼 · 입력칸 · 탭 하나 6px(`radius.sm`)
- 카드 · 탭 묶음 10px(`radius.md`)
- 정비원 패널 · 홈 큰 버튼 14px(`radius.lg`)
- 뱃지 · 개수 표시는 알약 모양(999px)

**그림자**: 종이를 한 장 올려놓은 정도로만 띄웁니다.

| 이름 | 값 | 쓰는 곳 |
| --- | --- | --- |
| `shadow.card` | `0 1px 2px rgba(16,24,40,.06), 0 1px 3px rgba(16,24,40,.08)` | 관리팀 카드 |
| `shadow.raised` | `0 8px 24px rgba(16,24,40,.12)` | 대화상자, 드롭다운, 짧은 안내 |

정비원 패널은 그림자 없이 테두리만 씁니다.

**버튼**

| 종류 | 높이 | 모양 |
| --- | --- | --- |
| 주요 `primary` | 40px | 일지 파랑 바탕 · 흰 글자. 마우스를 올리면 진한 파랑 |
| 보조 `secondary`(기본) | 40px | 흰 바탕 · 먹색 글자 · 진한 줄 테두리 |
| 위험 `danger` | 40px | 흰 바탕 · 위험 글자 · 위험 테두리 |
| 투명 `ghost` | 40px | 바탕 없음 · 보조 먹색 글자. 아이콘 버튼 |
| 수정 `EditButton` | 40px | 보조 모양 + 연필 아이콘. 표 줄 끝에서는 sm |
| 삭제 `DeleteButton` | 40px | 위험 모양 + 휴지통 아이콘. 표 줄 끝에서는 sm |
| 크기 | sm 32px / md 40px / lg 52px | 정비원 화면은 lg |
| 누를 수 없음 `disabled` | 같음 | 흐리게(투명도 .45) |
| 처리 중 `loading` | 같음 | 글자가 "처리 중…"으로 바뀜 |

## 화면 폭

| 기준 폭 | 바뀌는 배치 |
| --- | --- |
| 767px 이하 | 휴대폰 배치(`breakpoints.mobile`) |
| 1023px 이하 | 태블릿 배치(`breakpoints.tablet`) |

- 정비원 화면은 휴대폰 360 · 390 · 430px에서, 관리팀 화면은 노트북 1280 · 1440px와 좁은 창 720px에서 확인합니다. 관리팀 화면은 720px까지 지원합니다.
- 관리팀 표는 1023px 이하에서 덜 중요한 열을 숨기고(`col-wide`), 그 값을 남은 칸 아래 작은 글자(`narrow-sub`)로 보여 줍니다. 장부의 정비일지·증빙 문서 표는 창이 아니라 표가 놓인 폭(`@container`)을 보고 덜 중요한 칸을 합칩니다. 입출고 대장은 열이 많아 수량·금액·사용처 보기로 나눕니다(인쇄·CSV는 모든 칸).
- 정비원 화면을 PC로 열면 가운데 480px 폭으로 보입니다.

## 아이콘 · 모션 · 레이어

### 아이콘

- 아이콘은 [`Icon.tsx`](../../frontend/src/components/ui/Icon.tsx)에 있는 SVG만 씁니다. 24×24 기준, 선 굵기 2, 둥근 끝입니다. 이모지 · 유니코드 기호를 아이콘 대신 쓰지 않습니다.
- 버튼에 글자가 함께 있으면 아이콘은 장식입니다. 아이콘만 있는 버튼은 `aria-label`로 행동을 알려 줍니다(예: `로그아웃`).

### 모션

- 버튼 색 바뀜 0.15s, 누를 때 살짝 작아짐(`scale(.98)`)만 씁니다. 화면마다 다른 효과를 넣지 않습니다.

### 겹침 순서

| 역할 | 값 |
| --- | --- |
| 차트 툴팁 | 2 |
| 관리팀 위쪽 막대 | 5 |
| 정비원 헤더 · 탭바, 관리팀 열린 탭 띠 | 10 |
| 나란히 보기 경계선 · 탭 놓는 자리 표시 | 11 · 12 |
| 관리팀 왼쪽 메뉴(접었을 때 옆 목록) | 20 |
| 대화상자 | 100 |
| 드롭다운 목록 | 150 |
| 짧은 안내(Toast) | 200 |

새 요소를 무조건 가장 큰 숫자로 올리지 않습니다.

## 부품

파일 경로는 `frontend/src/` 기준입니다.

<details>
<summary><b>기초</b> 12개 · 여러 화면에서 쓰는 가장 작은 조각</summary>

| 부품 | 하는 일 | 파일 |
| --- | --- | --- |
| **버튼** `Button` · `LinkButton` · `EditButton` · `DeleteButton` | 주요 · 보조 · 위험 · 투명 4종, 3가지 크기. 수정 · 삭제는 전용 버튼을 씀 | `components/ui/Button.tsx` |
| **뱃지** `Badge` | 상태를 색 + 글자로 짧게 보여 줌 | `components/ui/Badge.tsx` |
| **문서 상태** `DocStatusBadge` | 정비원 확인 대기 · 검토 대기 · 확정 · 반려 · 취소 | `components/ui/Badge.tsx` |
| **판독 상태** `ReadStatusBadge` | 대기 · 판독 중 · 완료 · 실패 | `components/ui/Badge.tsx` |
| **재고 상태** `StockStatusBadge` | 정상 · 부족 · 음수 | `components/ui/Badge.tsx` |
| **확인 개수** `IssueCountBadge` | 확인 필요 개수, 0이면 "승인 가능" | `components/ui/Badge.tsx` |
| **입고 · 출고 표시** `DirectionLabel` | 색 점 + 글자 | `components/ui/Badge.tsx` |
| **입력칸** `Input` · `Textarea` · `Checkbox` · `Label` | 글자 입력, 선택 | `components/ui/Field.tsx` |
| **체크박스** `CheckInput` | 18px 네모. 고르면 남색 바탕에 흰 체크, 일부만 고르면 가로줄. 글자가 있으면 `Checkbox`로 감쌈. 브라우저 기본 체크박스는 쓰지 않음 | `components/ui/Field.tsx` |
| **드롭다운** `Dropdown` | 목록에서 하나 고르기 | `components/ui/Dropdown.tsx` |
| **탭** `Tabs` | 같은 화면 안에서 묶음 바꾸기 | `components/ui/Tabs.tsx` |
| **숫자 칩** `CountBadge` | 탭 · 칩 옆 개수. 고른 탭은 색을 채우고, 나머지는 같은 계열의 연한 색. `info`는 파랑 `#3163F5` / 연한 파랑 `#E7EDF8`, `alert`(부족·음수, 검토 대기)는 빨강 `#E02424` / 연한 빨강 `#F7E4E1`(‘음수’ 상태 뱃지와 같은 색), `warning`(정비원 화면의 부족)은 노랑 `#F2C13D` / 연한 노랑 `#F8F1DD`(‘부족’ 상태 뱃지와 같은 색) | `components/ui/CountBadge.tsx` |
| **아이콘** `Icon` | 선 아이콘 40여 개 | `components/ui/Icon.tsx` |

</details>

<details>
<summary><b>틀</b> 10개 · 화면을 감싸는 구조</summary>

| 부품 | 하는 일 | 파일 |
| --- | --- | --- |
| **정비원 틀** `MechanicLayout` | 파랑 헤더 + 아래 탭바(홈 · 등록 내역 · 근무조 마감 · 부족 재고) | `components/layout/MechanicLayout.tsx` |
| **관리팀 틀** `AdminLayout` | 바인더 남색 GNB + 위쪽 막대 + 본문 | `components/layout/AdminLayout.tsx` |
| **열린 탭 띠** `PageTabBar` · `PageTabOutlet` | 열어 둔 화면을 본문 위 탭으로 보여 주고, 닫을 때까지 입력하던 값을 남겨 둠. 메뉴 · 탭 이름은 `lib/adminMenu.ts` | `components/layout/PageTabBar.tsx` |
| **나란히 보기** `SplitPane` · `TabDropZone` | 탭을 오른쪽 화면이나 새 창으로 떼어 냄. 오른쪽은 같은 앱을 iframe으로 띄운 것이라, 배포 서버가 `X-Frame-Options: DENY`를 보내면 안 됨(`SAMEORIGIN`) | `components/layout/SplitPane.tsx` |
| **공개 틀** `PublicLayout` | 첫 화면 · 로그인 화면 | `components/layout/PublicLayout.tsx` |
| **로고** `Brand` | 서비스 이름과 버스 심볼 | `components/layout/Brand.tsx` |
| **카드** `Card` · `CardHeader` · `CardBody` | 관리팀 화면의 기본 구역 | `components/ui/Card.tsx` |
| **페이지 머리** `PageHeader` | 페이지 제목 · 설명 · 행동 버튼 | `components/ui/Card.tsx` |
| **표** `Table` · `TableWrap` · `ClickableRow` | 목록 표, 누를 수 있는 줄 | `components/ui/Table.tsx` |
| **쪽 나누기** `Paginated` · `PagedArea` | 목록을 20건씩 나눔. 한 쪽에 다 들어가면 쪽 번호를 숨기고, 넘기면 목록 맨 위로 올라감. 받아 둔 목록은 `Paginated`, 서버가 나눠 주는 목록은 `PagedArea` | `components/ui/Pagination.tsx` |
| **검색 · 필터 줄** `Toolbar` | 표 위 검색칸 · 필터 | `components/ui/Field.tsx` |

</details>

<details>
<summary><b>정비원 화면 조각</b> 6개 · 장갑 낀 손 기준</summary>

| 부품 | 하는 일 | 파일 |
| --- | --- | --- |
| **패널** `Panel` · `PanelHead` | 흰 바탕 + 줄 + 14px 모서리 구역 | `pages/mechanic/mobileUi.tsx` |
| **목록 줄** `RowLink` · `RowText` | 56px 이상 누르는 줄 | `pages/mechanic/mobileUi.tsx` |
| **제목** `MobileTitle` · `MobileLead` | 화면 제목 · 설명 | `pages/mechanic/mobileUi.tsx` |
| **입고 · 출고 버튼** `RegisterTile` | 홈의 큰 등록 버튼 | `pages/mechanic/MechanicHomePage.tsx` |
| **마감 버튼** `ClosingButtons` | 출고 등록 모두 완료 · 쓴 부품 없음 | `pages/mechanic/ClosingButtons.tsx` |
| **다시 찍기 요청** `RetakeRequest` | 반려 문서 다시 찍기 | `pages/mechanic/RetakeRequest.tsx` |

</details>

<details>
<summary><b>관리팀 업무 부품</b> 8개</summary>

| 부품 | 하는 일 | 파일 |
| --- | --- | --- |
| **숫자 카드** `StatCard` | 대시보드 수치 | `components/domain/StatCard.tsx` |
| **재고 표** `StockTable` | 재고 현황 | `components/domain/StockTable.tsx` |
| **마감 현황 격자** `ClosingGrid` | 정비원 × 날짜 마감 상태 | `components/domain/ClosingGrid.tsx` |
| **결산 보고서** `SettlementReport` | 인쇄용 결산 | `components/domain/SettlementReport.tsx` |
| **기준 정보 대화상자** `MasterEditDialog` 외 | 표준코드 · 별칭 · 차량 · 거래처 등록 · 수정 · 사용 중지 | `components/domain/MasterEditDialog.tsx` |
| **CSV 가져오기** `MasterImportDialog` | 기준 정보 한꺼번에 넣기 | `components/domain/MasterImportDialog.tsx` |
| **설정 대화상자** `UserCreateDialog` · `SettingEditDialog` | 사용자 등록, 설정 바꾸기 | `components/domain/SettingsDialogs.tsx` |
| **차트** `GroupedColumnChart` · `HBarChart` | 입고 · 출고 막대 차트 | `components/charts/` |

</details>

<details>
<summary><b>상태</b> 6개 · 기다림 · 빈 결과 · 오류 · 짧은 안내</summary>

| 부품 | 하는 일 | 파일 |
| --- | --- | --- |
| **돌아가는 표시** `Spinner` | 처리 중 | `components/ui/States.tsx` |
| **불러오는 중** `Loading` | "불러오는 중…" | `components/ui/States.tsx` |
| **빈 결과** `EmptyState` | 보여 줄 것이 없음 | `components/ui/States.tsx` |
| **오류** `ErrorState` | 불러오기 실패 + 다시 시도 | `components/ui/States.tsx` |
| **대화상자** `Dialog` · `ConfirmDialog` | 확인이 필요한 행동 | `components/ui/Dialog.tsx` |
| **짧은 안내** `Toaster` · `toast` | 저장 · 실패 결과 | `components/ui/Toast.tsx` |

</details>

## 빈 화면 · 오류

"아무것도 없음"에도 이유가 여러 가지입니다. 이유가 다르면 다른 안내를 보여 줍니다.

| 상황 | 보여 줄 것 | 다음 행동 |
| --- | --- | --- |
| 데이터를 기다리는 중 | `Loading` | 끝나면 내용 표시 |
| 처리할 것이 없음(예: 다시 찍을 문서 없음) | `EmptyState` + 체크 아이콘 | 없음 |
| 고른 조건에 맞는 것이 없음 | 결과 없음 안내 | 조건 바꾸기 |
| 불러오기 실패 | `ErrorState` + 서버 안내문 | 다시 시도 |
| 저장 성공 · 실패 | `toast` | 실패면 원인과 다시 할 방법 |

- 성공하지 않은 일을 성공했다고 알리지 않습니다.
- 오류 문구는 서버가 준 `message`를 먼저 쓰고, 화면은 `code`로 나눠 처리합니다.

## 말투와 문구

정비원에게는 짧고 쉽게, 관리팀에게는 판단 근거가 보이게 씁니다.

| 원칙 | 이렇게 |
| --- | --- |
| 쉽게 | 영문 코드(`REVIEW_PENDING`) 대신 화면 이름(검토 대기)을 씁니다. |
| 짧게 | 한 문장에 한 가지만 씁니다. |
| 근거 있게 | "확인 필요"만 쓰지 않고 무엇을 왜 확인하는지 씁니다(예: 직전단가보다 35% 높음). |

| 피할 표현 | 이렇게 |
| --- | --- |
| 처리에 실패하였습니다. | 저장하지 못했어요. 다시 눌러 주세요. |
| 확인 | 승인 · 반려 · 저장처럼 할 일을 씁니다 |
| 데이터가 없습니다. | 다시 찍어야 할 문서가 없습니다. |

- 버튼은 누른 뒤 할 일이 보이게 씁니다. "확인"만 쓰지 않고 대상을 붙입니다.
- 용어는 [기능 명세서 2장](../spec.md#2-용어와-상태)을 따릅니다: 표준코드, 부품종류, 별칭, 확인 항목(막음 · 경고), 근무조 날짜, 직전단가.
- 날짜 · 시각은 `12/17 07:00`, 근무조는 `주간` · `야간`, 개수는 `3건`처럼 씁니다.

## 누구나 쓰기 편하게

- **정비원 화면은 장갑 · 기름 묻은 손 기준입니다.** 누를 수 있는 곳 48px 이상, 목록 줄 56px 이상, 큰 버튼 52px입니다.
- **나이 많은 사용자를 고려합니다.** 정비원 화면 본문은 14px 이상, 줄 제목은 15px 이상, 조작은 익숙한 방식(누르기 · 목록)만 씁니다.
- 글자 대비는 작은 글자 4.5 : 1, 큰 글자 · 선 · 막대 3 : 1 이상입니다. 투명도 · 반투명 바탕을 합친 **최종 표시 색**으로 확인합니다.
- 키보드로 이동하면 **2px 브랜드 파랑 포커스 링**이 3px 떨어져 보입니다(흰 바탕 5.9 : 1). 입력칸 · 드롭다운은 1px 떨어집니다. 파란 헤더 안에서는 흰 링, 근무조 마감 버튼 · 카드는 남색 링입니다. 포커스 링은 3 : 1 이상이어야 하므로 옅은 색(`primarySoft` · `outSoft`)으로 그리지 않습니다.
- 색만으로 상태를 구분하지 않습니다. 뱃지 · 막대 옆에 글자를 둡니다.
- 아이콘만 있는 버튼은 `aria-label`을 붙입니다.
- 대화상자는 `Escape`로 닫히고, 닫은 뒤 원래 버튼으로 초점이 돌아가야 합니다.

## 고칠 때

1. **어디를 고칠지 찾기**: 색 · 크기 · 글씨 위계는 [`theme.ts`](../../frontend/src/styles/theme.ts), 공통 부품은 `components/ui/`, 틀은 `components/layout/`, 화면 모양은 `pages/`의 해당 파일입니다.
2. **`theme.ts`를 바꾸면 모든 화면이 바뀝니다.** 한 화면만 바꾸려면 그 화면 파일에서 디자인 값을 골라 씁니다. 새 색 값을 직접 쓰지 않습니다.
3. **새 색이 필요하면** 대비를 먼저 재고(작은 글자 4.5 : 1), `theme.ts`에 이름을 붙여 넣은 뒤 이 문서의 색 표에 추가합니다.
4. **이 문서도 같이 고칩니다.**
5. 바꾼 뒤에는 `npm run build` · `npm run lint`를 통과시키고, 정비원 화면은 휴대폰 360 · 390 · 430px, 관리팀 화면은 1280 · 1440px에서 확인합니다.

## 2026-12-16 색 변경

UI 피드백(채도가 낮고 대비가 약함)을 받아 색을 새로 정했습니다. 브랜드 파랑(`#0067B1`)과 관리팀 GNB 남색(`#0F2A43`)은 그대로 둡니다.

| 디자인 값 | 전 | 후 | 대비(전 → 후) | 바꾼 이유 |
| --- | --- | --- | --- | --- |
| `colors.text` | `#1F2933` | `#17202B` | 14.8 → 16.4 | 본문 · 판단 근거 더 또렷하게 |
| `colors.textSub` | `#616E7C` | `#4B5767` | 5.2 → 7.4 | 판단 근거 설명 대비 부족 |
| `colors.textMuted` | `#8A96A3` | `#636F80` | 3.0 → 5.1 | 작은 글자 기준(4.5) 미달 |
| `colors.borderStrong` | `#CBD2D9` | `#8792A2` | 1.5 → 3.2 | 입력칸 경계가 안 보임 |
| `colors.danger` · `status.danger.fg` | `#D64545` · `#B42323` | `#D11A1A` | 4.4 → 5.4 | 근무조 마감 빨강 채도 · 밝기 올림, 기준 충족 |
| `colors.warning` | `#C27C0E` | `#B45309` | 3.4 → 5.0 | 기준 미달 |
| `status.success.fg` | `#1D7A32` | `#137333` | 4.8 → 5.3(바탕 위) | 채도 올림 |
| `status.info.fg` | `#0B5394` | `#0B5FB8` | 6.9 → 5.5(바탕 위) | 채도 올림 |
| `status.*.solid` | 없음 | 새로 추가 | 3 : 1 이상 | 마감률 막대가 글자색을 쓰던 것을 막대용 색으로 |
| `chart.in` | `#257DE0` | `#1F6FEB` | 4.1 → 4.6 | 채도 올림, 흰 글자 버튼 가능 |
| `chart.out` | `#F47230` | `#1E3A8A` | 2.9 → 10.4 | 출고 빨강 · 주황이 어울리지 않음 피드백 |
| `chart.outStrong` | 없음 | `#1E3A8A` | 흰 글자 10.4 | 정비원 홈 출고 버튼 |
| 정비원 홈 입고 · 출고 버튼 | 파랑 `#0067B1` · 먹색 `#1F2933` | 입고 `#1F6FEB` · 출고 `#1E3A8A`(둘 다 흰 글자) | | 헤더와 같은 색 · 채도 낮음 피드백 |
| 근무조 마감 버튼 · 카드 | 브랜드 파랑 `#0067B1` | 출고 남색 `#1E3A8A` | 5.9 → 10.4 | 헤더와 같은 색 피드백 |
| `status.success.solid` · `status.warning.solid` | `#16A34A` · `#D97706` | `#15803D` · `#B45309` | 빈 칸과 2.6 → 4.0 | 마감률 막대 채운 칸 · 빈 칸 구분 |
| 포커스 링 | 3px 옅은 파랑 `#E6F0FA` | 2px 브랜드 파랑 `#0067B1`, 3px 띄움 | 1.2 → 5.9 | 키보드 위치가 안 보임 |
| 관리팀 메뉴 개수 표시 | 주황 `#F47230` · 먹색 글자 | 흰 바탕 · 먹색 글자 | 16.4 | 남색 GNB 위에서 잘 보이게 |
| 다시 찍기 표시 | 위험 빨강 | 경고 주황 | | 다시 찍기는 오류가 아니라 할 일 |
| 마감률 막대 빈 칸 | `surface` | `border` | | 0%일 때 막대가 안 보임 |

## 2026-12-19 글자 색 3단계로 정리

제목과 본문이 같은 색이라 위계가 굵기·크기에만 기대고 있었습니다. 글자 색을 제목 / 본문 / 부가 3단계로 나눴습니다.

| 디자인 값 | 전 | 후 | 바꾼 이유 |
| --- | --- | --- | --- |
| `colors.text` | `#17202B` | `#111821` | 제목을 가장 진하게 |
| `colors.textSub` | `#4B5767` | 없앰 → `textBody` 또는 `textMuted` | 본문과 보조 글의 경계가 흐림. 큰 설명은 본문으로, 작은 덧붙임은 부가로 나눔 |
| `colors.textBody` | 없음 | `#333B46` | 본문 전용 색. `body` 기본 색 |
| `colors.textMuted` | `#636F80` | 그대로 | 날짜·시각·작성자·표 머리 |

## 2026-12-20 관리팀 글씨 한 단계 키움

관리팀 글씨가 전체적으로 작다는 의견을 받아 관리팀 화면만 크기를 키웠습니다(`adminTheme`). 본문 14 → 15px, 보조 13 → 14px, 캡션 · 표 머리 12 → 13px, 카드 제목 16 → 18px, 구역 제목 18 → 20px, 페이지 제목 24 → 26px, 큰 숫자 36 → 40px. 정비원 화면은 그대로입니다.

## 2026-12-21 색 변경 (기획 시안)

기획 시안(남색 메뉴 · 노랑 포인트 · 따뜻한 회색)에 맞춰 색을 모두 바꿨습니다. 대비는 흰 바탕 기준이며, 상태 `fg`는 자기 `bg` 위 값입니다.

| 디자인 값 | 전 | 후 | 대비(후) | 비고 |
| --- | --- | --- | --- | --- |
| `colors.primary` | `#0067B1` | `#14274E` | 14.7 | 관리팀 메뉴 바탕도 이 색(`#0F2A43` 직접 쓰던 것 없앰) |
| `colors.accent` | `#F39800` | `#E3C25E` | 1.7 | 글자로 쓰지 않음. 남색 위 6.3 |
| `colors.text` · `textBody` | `#111821` · `#333B46` | `#141414` | 18.4 | 두 단계가 같은 색. 굵기로 위계 |
| `colors.textMuted` | `#636F80` | `#55524C` | 7.8 | |
| `colors.surface` · `canvas` | `#F4F6F9` · `#ECEFF4` | `#E8E8E6` · `#F7F7F6` | | 관리팀 본문 바탕은 `surface` → `canvas`(표 머리·건수 칸과 구분) |
| `colors.border` · `borderStrong` | `#E3E7ED` · `#8792A2` | `#CFCBC2` · `#8F8A80` | 3.4(진한 줄) | |
| `colors.surfaceSoft` | 없음 | `#EFEEEB` | | 정비원 홈 숫자 상자 바탕 |
| `colors.sidebarText` | 흰색 직접 씀 | `#F2F0EA` | 남색 위 12.9 | 관리팀 메뉴, 정비원 상단 띠 글자 |
| `colors.navActiveBg` | 흰색 12% 겹침 | `#313D50` | 노랑 글자 6.3 | 선택된 메뉴는 이 바탕 + 노랑 글자 |
| 상태 색 5종 | | 시안 값 | `fg` 4.7 ~ 5.6 | 모두 4.5 이상 |
| `chart.in` | `#1F6FEB` | `#2E59B1` | 6.6 | |
| `chart.out` | `#1E3A8A` | `#E3C25E` | 1.7 | 막대·점만. 출고 수량 글자(`Move`)는 `outStrong`으로 바꿈 |
| `chart.outStrong` · `outStrongHover` | `#1E3A8A` · `#172E6E` | `#86672E` · `#6F5525` | 흰 글자 5.3 · 7.0 | |
| 정비원 화면 바탕 | `surface` | `canvas` | | 숫자 상자(`surfaceSoft`) · 흰 카드와 구분. PC 바깥 바탕은 `surface` |
| 정비원 홈 출고 버튼 | `outStrong` + 흰 글자 | `chart.out` 노랑 + 먹색 글자 | 10.7 | 기획 시안 |
| 정비원 홈 마감 버튼 | 둘 다 `outStrong` 채움 | 남색 채움 · 흰 바탕 남색 테두리 | 14.7 | 기획 시안 |

## 2026-12-24 대시보드 색 변경 (시안)

시안에서 뽑은 색을 우선 대시보드 본문에만 적용했습니다(`dashboardTheme`). 관리팀 왼쪽 메뉴와 탭 띠(흰 바탕)는 모든 관리팀 화면이 함께 쓰므로 같이 바뀌었고, 다른 관리팀 화면 본문과 정비원 화면은 그대로입니다. 대비는 흰 바탕 기준이며, 상태 `fg`는 자기 `bg` 위 값입니다.

| 디자인 값 | 기본 | 대시보드 | 대비(대시보드) |
| --- | --- | --- | --- |
| `colors.text` · `textBody` | `#141414` | `#1A2033` | 16.2 |
| `colors.textMuted` | `#55524C` | `#5B6478` | 5.9 (표 머리 위 5.2) |
| `colors.border` | `#CFCBC2` | `#E8E8E6` | 장식선 |
| `colors.surface` | `#E8E8E6` | `#F0F0EE` | |
| `colors.closingDone` (마감 완료 ✓) | `#141414` | `#0E7E42` | 5.1 |
| `colors.sidebarText` | `#F2F0EA` | `#FFFFFF` (관리팀 메뉴 전체) | 남색 위 14.7 |
| `status.success` | | fg `#0E7E42` · bg `#E6F5EC` · border `#C3E6D1` · solid `#16A34A` | 4.6 |
| `status.warning` | | fg `#A06000` · bg `#FFF3D6` · border `#F7E0A8` · solid `#C88400` | 4.6 |
| `status.danger` | | fg `#D1262C` · bg `#FDECEC` · border `#F6CCCD` · solid `#E5484D` | 4.6 |

- 시안 값 가운데 대비가 모자란 색은 색조를 지키고 조금 어둡게 했습니다(작은 글자 4.5 : 1, 큰 글자·선·막대 3 : 1 이상). 파랑 `#3B6BFF` → `#265BFF`, 초록 글자 `#0F8A48` → `#0E7E42`, 주황 글자 `#B76E00` → `#A06000`, 빨강 글자 `#D93036` → `#D1262C`, 주황 선 `#F2A60D` · 숫자 `#D18A00` → `#C88400`.
- 확인이 필요한 이유 차트의 차량 미확인은 노랑(1.7 : 1) 대신 `status.warning.solid`, 기타는 `textMuted`를 씁니다.
- 할 일 카드는 흰 바탕에 왼쪽 선(`::before`)과 숫자만 상태 색입니다(`theme.todo`). 선: 빨강 `#E5484D`, 주황 `#C88400`, 초록 `#16A34A`. 숫자도 같은 색입니다. 세 카드를 늘 보여 주고, 0건이어도 색을 유지합니다.
- 선택된 메뉴는 왼쪽 선 없이 바탕(`navActiveBg`)과 흰 글자로 보여 줍니다.
