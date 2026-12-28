/**
 * 글씨 위계. 화면은 font-size·font-weight·line-height를 직접 쓰지 않고 이 이름을 쓴다.
 * 위에서 아래로 중요한 순서. 바꿀 때는 docs/design-system/DesignSystem.md의 글씨 위계 표도 같이 고친다.
 */
interface TypeRole {
  size: number
  weight: 400 | 600 | 700 | 800
  lineHeight: number
  letterSpacing?: string
}

const TYPE_SCALE = {
  /** 대시보드 큰 숫자, 첫 화면 큰 제목 */
  display: { size: 36, weight: 800, lineHeight: 1.2, letterSpacing: '-0.02em' },
  /** 관리팀 페이지 제목, 로그인 제목 */
  pageTitle: { size: 24, weight: 800, lineHeight: 1.3, letterSpacing: '-0.02em' },
  /** 정비원 화면 제목, 정비원 화면에서 가장 중요한 값(부품 이름) */
  mobileTitle: { size: 22, weight: 800, lineHeight: 1.3, letterSpacing: '-0.02em' },
  /** 대화상자 제목, 구역 제목, 정비원 홈 큰 버튼, 강조 수치 */
  sectionTitle: { size: 18, weight: 700, lineHeight: 1.4, letterSpacing: '-0.01em' },
  /** 카드·패널 제목, 큰 버튼 글자 */
  cardTitle: { size: 16, weight: 700, lineHeight: 1.4 },
  /** 정비원 목록 줄 제목, 정비원 화면 강조 값 */
  rowTitle: { size: 15, weight: 700, lineHeight: 1.4 },
  /** 정비원 안내 문장, 첫 화면 설명. 나이 많은 사용자를 위해 본문보다 한 단계 큼 */
  bodyLarge: { size: 15, weight: 400, lineHeight: 1.6 },
  /** 본문 강조: 버튼, 선택 칩, 표 안 강조 */
  bodyStrong: { size: 14, weight: 600, lineHeight: 1.5 },
  /** 본문: 표, 입력칸, 일반 글 */
  body: { size: 14, weight: 400, lineHeight: 1.5 },
  /** 라벨: 입력칸 라벨, 작은 버튼, 입고·출고 표시 */
  label: { size: 13, weight: 600, lineHeight: 1.4 },
  /** 보조 본문: 설명, 안내 */
  bodySub: { size: 13, weight: 400, lineHeight: 1.5 },
  /** 작은 표시: 뱃지, 표 머리, 개수 */
  tag: { size: 12, weight: 600, lineHeight: 1.4 },
  /** 캡션: 시각·작성자 같은 덧붙임 정보 */
  caption: { size: 12, weight: 400, lineHeight: 1.4 },
  /** 아주 작은 글자: 정비원 탭바, 차트 축, 촘촘한 표 칸에만 */
  micro: { size: 11, weight: 600, lineHeight: 1.3 },
} as const satisfies Record<string, TypeRole>

type TypeName = keyof typeof TYPE_SCALE

const toCss = ({ size, weight, lineHeight, letterSpacing }: TypeRole) =>
  `font-size: ${size}px; font-weight: ${weight}; line-height: ${lineHeight}; letter-spacing: ${letterSpacing ?? 'normal'};`

type TypeScale = Record<TypeName, TypeRole>

const toTypography = (scale: TypeScale) =>
  Object.fromEntries(Object.entries(scale).map(([name, role]) => [name, toCss(role)])) as Record<TypeName, string>

const typography = toTypography(TYPE_SCALE)

/**
 * 관리팀(PC) 글씨 크기. 관리팀 화면이 전체적으로 작다는 의견을 받아 기본보다 한 단계씩 키움.
 * 본문급은 1px, 제목급은 2px(큰 숫자는 4px). 굵기·줄 높이는 기본과 같음.
 * AdminLayout이 이 값으로 테마를 덮어써서 관리팀 화면(대화상자 포함)에만 적용된다.
 */
const ADMIN_SIZE: Record<TypeName, number> = {
  display: 40,
  pageTitle: 26,
  mobileTitle: 22,
  sectionTitle: 20,
  cardTitle: 18,
  rowTitle: 16,
  bodyLarge: 16,
  bodyStrong: 15,
  body: 15,
  label: 14,
  bodySub: 14,
  tag: 13,
  caption: 13,
  micro: 12,
}

const ADMIN_TYPE_SCALE = Object.fromEntries(
  Object.entries(TYPE_SCALE).map(([name, role]) => [name, { ...role, size: ADMIN_SIZE[name as TypeName] }]),
) as TypeScale

export const theme = {
  /**
   * 글씨 위계(CSS 묶음). styled 안에서 `${({ theme }) => theme.typography.body}`처럼 쓴다.
   * 같은 위계 안에서 굵기만 바꿀 때(선택된 탭 등)는 뒤에 font-weight를 덧붙인다.
   */
  typography,
  /** 글씨 위계 숫자 값. SVG 차트처럼 CSS를 못 쓰는 곳에서 씀 */
  typeScale: TYPE_SCALE as TypeScale,

  /**
   * 색 값. 대비 기준: 작은 글자 4.5:1 이상, 큰 글자·선·막대 3:1 이상(흰 바탕 기준).
   * 바꿀 때는 docs/design-system/DesignSystem.md의 대비 표도 같이 고친다.
   */
  colors: {
    /** 브랜드 남색. 관리팀 왼쪽 메뉴·정비원 상단 띠 바탕과 포인트(주요 버튼, 선택 상태, 포커스)에만. 흰 바탕 14.7:1 */
    primary: '#14274e',
    primaryDark: '#0c1a36',
    primarySoft: '#e7ebf3',
    /** 노랑 포인트. 막대에만. 흰 바탕 위 글자로는 쓰지 않음(1.7:1) */
    accent: '#e3c25e',
    /**
     * 글자 색은 3단계만 쓴다. 중요한 글일수록 진하게, 덜 중요할수록 색을 뺀다.
     * 같은 크기 안에서는 굵기(700 vs 400)와 이 3단계로 위계를 나눈다.
     */
    /** 1단계 제목·핵심 값(페이지·카드·목록 줄 제목, 큰 숫자) 18.4:1 */
    text: '#141414',
    /** 2단계 본문·설명(표 칸, 입력칸, 안내 문장). body 기본 색 18.4:1. 제목과는 굵기로 나눔 */
    textBody: '#141414',
    /** 3단계 날짜·시각·작성자·개수 같은 덧붙임 정보, 표 머리. 7.8:1, 회색 바탕에서도 6.3:1 */
    textMuted: '#55524c',
    /** 카드 테두리·구분선(장식선) */
    border: '#cfcbc2',
    /** 입력칸·보조 버튼처럼 경계가 기능인 선 3.4:1 */
    borderStrong: '#8f8a80',
    background: '#ffffff',
    surface: '#e8e8e6',
    canvas: '#f7f7f6',
    /** 옅은 회색 상자 바탕(정비원 홈 숫자 상자) */
    surfaceSoft: '#efeeeb',
    /** 남색 바탕 위 글자·아이콘(관리팀 왼쪽 메뉴, 정비원 상단 띠). 남색 위 12.9:1 */
    sidebarText: '#f2f0ea',
    /** 관리팀 왼쪽 메뉴에서 선택되지 않은 메뉴 글자. 남색 위 7.8:1 */
    navText: '#b3bdd3',
    /** 관리팀 왼쪽 메뉴에서 선택된 메뉴 바탕. 흰 글자 12.2:1 */
    navActiveBg: '#1b326d',
    /** 파랑 포인트. 대시보드 큰 숫자·막대·마감률 막대·카드 머리의 이동 링크. 흰 바탕 5.2:1, 표 머리 회색 위 4.6:1 */
    point: '#265bff',
    /** 파랑 포인트의 옅은 바탕(오늘 처리할 일 상자, 대시보드·마감률 막대 빈 칸) */
    pointSoft: '#e8eeff',
    /** pointSoft 상자의 테두리·안쪽 구분선 */
    pointBorder: '#d3defb',
    /** pointSoft 위 보조 글자 5.4:1 */
    pointMuted: '#4e5f93',
    /** 날짜별 마감 표의 완료 체크(✓) */
    closingDone: '#141414',
    /** 마감률 100% 막대. 미만은 point. 흰 바탕 3.3:1이라 막대에만 씀 */
    closingFull: '#16a34a',
    danger: '#a4493d',
    warning: '#86672e',
  },
  /**
   * 상태 표시. 색만으로 구분하지 않도록 아이콘·글자와 함께 씀.
   * fg: 글자(bg 위 4.5:1 이상) / bg: 옅은 바탕 / border: 테두리 / solid: 막대·진한 배지 바탕(흰 바탕 위 3:1 이상)
   */
  status: {
    success: { fg: '#2f6b3f', bg: '#e4efe6', border: '#b9d5bd', solid: '#3d7a4c' },
    warning: { fg: '#86672e', bg: '#f8f1dd', border: '#e3c25e', solid: '#86672e' },
    danger: { fg: '#a4493d', bg: '#f7e4e1', border: '#e2b3ab', solid: '#a4493d' },
    info: { fg: '#2e59b1', bg: '#e7edf8', border: '#b5c6e8', solid: '#2e59b1' },
    neutral: { fg: '#55524c', bg: '#dedbd4', border: '#cfcbc2', solid: '#55524c' },
    /** 다른 상태와 겹치지 않는 보라. 정비원 미확인(자동 전달) 표시 */
    notice: { fg: '#6b4fa8', bg: '#efeaf8', border: '#cbbde8', solid: '#6b4fa8' },
  },
  /** 대시보드 할 일 카드(흰 바탕 3:1 이상). line: 왼쪽 선 / value: 큰 숫자 */
  todo: {
    danger: { line: '#e5484d', value: '#e5484d' },
    warning: { line: '#c88400', value: '#c88400' },
    success: { line: '#16a34a', value: '#16a34a' },
  },
  /** 숫자 칩(CountBadge)의 바탕·글자. alert는 ‘확인 필요’ 글자색으로도 씀(흰 바탕 4.7:1) */
  count: {
    /** 흰 숫자 대비 5.0:1 */
    active: { bg: '#3163f5', fg: '#ffffff' },
    tint: { bg: '#e7edf8', fg: '#14274e', border: '#b5c6e8' },
    alert: { bg: '#e02424', fg: '#ffffff' },
    /** 고르지 않은 탭의 alert. 목록의 ‘음수’ 상태 뱃지(status.danger)와 같은 색 */
    alertTint: { bg: '#f7e4e1', fg: '#a4493d', border: '#e2b3ab' },
    /** 급하지 않은 주의(부족 재고). 노란 바탕이라 흰 숫자 대신 짙은 갈색(8.0:1) */
    warning: { bg: '#f2c13d', fg: '#3d2c00' },
    /** 고르지 않은 탭의 warning. 목록의 ‘부족’ 상태 뱃지(status.warning)와 같은 색 */
    warningTint: { bg: '#f8f1dd', fg: '#86672e', border: '#e3c25e' },
  },
  /** 입고·출고 색. 모든 차트와 표시에서 같은 색(색은 항목을 따라감) */
  chart: {
    /** 입고 막대·글자. 흰 바탕 6.6:1 */
    in: '#2e59b1',
    /** 입고 표시 점. 흰 바탕 4.4:1, 표 머리 회색 위 3.6:1이라 작은 글자로는 쓰지 않음 */
    inDot: '#3b6bff',
    /** 출고 막대·면. 흰 바탕 1.7:1이라 글자로는 쓰지 않음(글자는 outText). 항상 '출고' 글자와 함께 */
    out: '#e3c25e',
    /** 출고 표시 점. 흰 바탕 2.15:1로 3:1에 못 미치지만, 늘 '출고' 글자와 함께 쓰므로 예외로 둠 */
    outDot: '#f59e0b',
    /** 출고 수량 글자. 점(outDot)과 같은 주황 계열에서 흰 바탕 5.0:1이 되게 어둡게 함 */
    outText: '#a06000',
    /** 흰 글자를 올리는 출고 면, 근무조 마감 카드의 선·글자 5.3:1 */
    outStrong: '#86672e',
    /** 출고 면에 마우스를 올렸을 때 7.0:1 */
    outStrongHover: '#6f5525',
    /** 출고 노랑의 옅은 바탕(마감 카드 마우스 올림). 출고 글자 4.7:1 */
    outSoft: '#f8f1dd',
    grid: '#dedbd4',
    axis: '#55524c',
  },
  breakpoints: {
    mobile: '@media (max-width: 767px)',
    tablet: '@media (max-width: 1023px)',
    /** 왼쪽 목록 + 오른쪽 표를 위아래로 쌓는 폭 */
    stack: '@media (max-width: 960px)',
    /** 관리팀 화면 지원 폭(720px)보다 좁을 때. 나란히 보기의 오른쪽 화면 등 */
    belowAdmin: '@media (max-width: 719px)',
  },
  layout: {
    maxWidth: '1200px',
    headerHeight: '64px',
    sidebarWidth: '232px',
    mobileWidth: '480px',
    /** 관리팀 본문 위 열린 탭 띠 높이. 본문에서 위에 붙는 것(sticky)은 이만큼 내려서 붙임 */
    pageTabsHeight: '44px',
  },
  radius: {
    sm: '6px',
    md: '10px',
    lg: '14px',
  },
  shadow: {
    card: '0 1px 2px rgba(16, 24, 40, 0.06), 0 1px 3px rgba(16, 24, 40, 0.08)',
    raised: '0 8px 24px rgba(16, 24, 40, 0.12)',
  },
} as const

/** 값(색·크기)은 테마마다 다를 수 있으므로 글자·숫자로 넓힘 */
type Widen<T> = T extends string ? string : T extends number ? number : { readonly [K in keyof T]: Widen<T[K]> }

export type AppTheme = Widen<typeof theme>
export type StatusTone = keyof AppTheme['status']

/** 관리팀 화면용 테마. 글씨가 한 단계 크고 왼쪽 메뉴 글자가 흰색 */
export const adminTheme: AppTheme = {
  ...theme,
  typography: toTypography(ADMIN_TYPE_SCALE),
  typeScale: ADMIN_TYPE_SCALE,
  colors: { ...theme.colors, sidebarText: '#ffffff' },
}

/**
 * 대시보드 본문용 테마. 글자·선·상태 색만 시안(2026-12-24)의 차가운 회색 계열로 바꿈.
 * 글씨 크기·화면 폭 기준은 바깥 테마(나란히 보기 포함)를 그대로 따름
 */
export const dashboardTheme = (outer: AppTheme): AppTheme => ({
  ...outer,
  colors: {
    ...outer.colors,
    text: '#1a2033',
    textBody: '#1a2033',
    /** 흰 바탕 5.9:1, 표 머리(surface) 위 5.2:1 */
    textMuted: '#5b6478',
    border: '#e8e8e6',
    surface: '#f0f0ee',
    closingDone: '#0e7e42',
  },
  status: {
    ...outer.status,
    success: { fg: '#0e7e42', bg: '#e6f5ec', border: '#c3e6d1', solid: '#16a34a' },
    warning: { fg: '#a06000', bg: '#fff3d6', border: '#f7e0a8', solid: '#c88400' },
    danger: { fg: '#d1262c', bg: '#fdecec', border: '#f6cccd', solid: '#e5484d' },
  },
})

/**
 * 나란히 보기의 왼쪽 본문용 테마. @media는 창 전체 폭만 보므로, 본문이 좁아지면 좁은 화면 배치를 늘 켬.
 * 오른쪽 화면은 iframe이라 @media가 자기 폭을 봐서 필요 없음
 */
export function themeForWidth(width: number): AppTheme {
  const { mobile, tablet, stack, belowAdmin } = adminTheme.breakpoints
  const breakpoints: Record<keyof AppTheme['breakpoints'], string> = {
    mobile: width <= 767 ? '@media all' : mobile,
    tablet: width <= 1023 ? '@media all' : tablet,
    stack: width <= 960 ? '@media all' : stack,
    belowAdmin: width <= 719 ? '@media all' : belowAdmin,
  }
  return { ...adminTheme, breakpoints: breakpoints as AppTheme['breakpoints'] }
}
