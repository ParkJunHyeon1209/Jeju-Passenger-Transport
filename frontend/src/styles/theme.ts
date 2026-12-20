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
    /** 브랜드 파랑. 헤더·GNB와 포인트(주요 버튼, 선택 상태, 포커스)에만 */
    primary: '#0067b1',
    primaryDark: '#00578f',
    primarySoft: '#e6f0fa',
    accent: '#f39800',
    /**
     * 글자 색은 3단계만 쓴다. 중요한 글일수록 진하게, 덜 중요할수록 색을 뺀다.
     * 같은 크기 안에서는 굵기(700 vs 400)와 이 3단계로 위계를 나눈다.
     */
    /** 1단계 제목·핵심 값(페이지·카드·목록 줄 제목, 큰 숫자) 17.9:1 */
    text: '#111821',
    /** 2단계 본문·설명(표 칸, 입력칸, 안내 문장). body 기본 색 11.3:1 */
    textBody: '#333b46',
    /** 3단계 날짜·시각·작성자·개수 같은 덧붙임 정보, 표 머리. 회색 바탕에서도 4.7:1 */
    textMuted: '#636f80',
    /** 카드 테두리·구분선(장식선) */
    border: '#e3e7ed',
    /** 입력칸·보조 버튼처럼 경계가 기능인 선 3.2:1 */
    borderStrong: '#8792a2',
    background: '#ffffff',
    surface: '#f4f6f9',
    canvas: '#eceff4',
    danger: '#d11a1a',
    warning: '#b45309',
  },
  /**
   * 상태 표시. 색만으로 구분하지 않도록 아이콘·글자와 함께 씀.
   * fg: 글자(bg 위 4.5:1 이상) / bg: 옅은 바탕 / border: 테두리 / solid: 막대·진한 배지 바탕(흰 바탕 위 3:1 이상)
   */
  status: {
    success: { fg: '#137333', bg: '#e3f6e8', border: '#a6dbb5', solid: '#15803d' },
    warning: { fg: '#a14a00', bg: '#fff3d6', border: '#f6cf7e', solid: '#b45309' },
    danger: { fg: '#d11a1a', bg: '#fdecec', border: '#f6b3b3', solid: '#d11a1a' },
    info: { fg: '#0b5fb8', bg: '#e6f0fb', border: '#b3d0f0', solid: '#1f6feb' },
    neutral: { fg: '#475467', bg: '#eef1f5', border: '#d3d9e1', solid: '#687485' },
  },
  /** 입고·출고 색. 모든 차트와 표시에서 같은 색(색은 항목을 따라감) */
  chart: {
    in: '#1f6feb',
    /** 출고 막대·점. 흰 바탕 10:1 */
    out: '#1e3a8a',
    /** 흰 글자를 올리는 출고 면(정비원 홈 출고 버튼) 10:1 */
    outStrong: '#1e3a8a',
    /** 출고 면에 마우스를 올렸을 때 */
    outStrongHover: '#172e6e',
    /** 출고 남색의 옅은 바탕(마감 카드 마우스 올림) */
    outSoft: '#e8edf7',
    grid: '#eceff3',
    axis: '#636f80',
  },
  breakpoints: {
    mobile: '@media (max-width: 767px)',
    tablet: '@media (max-width: 1023px)',
  },
  layout: {
    maxWidth: '1200px',
    headerHeight: '64px',
    sidebarWidth: '232px',
    mobileWidth: '480px',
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

export type AppTheme = typeof theme
export type StatusTone = keyof AppTheme['status']

/** 관리팀 화면용 테마. 글씨 크기만 한 단계 큼 */
export const adminTheme: AppTheme = {
  ...theme,
  typography: toTypography(ADMIN_TYPE_SCALE),
  typeScale: ADMIN_TYPE_SCALE,
}
