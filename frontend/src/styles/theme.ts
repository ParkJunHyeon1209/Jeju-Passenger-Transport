export const theme = {
  colors: {
    primary: '#0067b1',
    primaryDark: '#004f88',
    primarySoft: '#e7f1fa',
    accent: '#f39800',
    text: '#1f2933',
    textSub: '#616e7c',
    textMuted: '#8a96a3',
    border: '#e4e7eb',
    borderStrong: '#cbd2d9',
    background: '#ffffff',
    surface: '#f5f7fa',
    canvas: '#eef2f6',
    danger: '#d64545',
    warning: '#c27c0e',
  },
  /** 상태 표시. 색만으로 구분하지 않도록 아이콘·글자와 함께 씀 */
  status: {
    success: { fg: '#1d7a32', bg: '#e6f4ea', border: '#b8dfc2' },
    warning: { fg: '#8a5a00', bg: '#fff4d6', border: '#f5d78a' },
    danger: { fg: '#b42323', bg: '#fdecec', border: '#f5b5b5' },
    info: { fg: '#0b5394', bg: '#e7f1fa', border: '#b7d4ee' },
    neutral: { fg: '#52606d', bg: '#f0f2f5', border: '#d9dee4' },
  },
  /** 차트 계열색. 입고·출고는 모든 차트에서 같은 색(색은 항목을 따라감) */
  chart: {
    in: '#257de0',
    out: '#f47230',
    grid: '#eceff3',
    axis: '#9aa5b1',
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
