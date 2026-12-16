export const theme = {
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
    /** 본문·제목 16.4:1 */
    text: '#17202b',
    /** 보조 글·판단 근거 설명 7.4:1 */
    textSub: '#4b5767',
    /** 캡션·덜 중요한 글. 회색 바탕에서도 4.7:1 */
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
