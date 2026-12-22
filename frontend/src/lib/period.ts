import { toYmd } from './format'

/** 빠른 기간 선택(개월) */
export const PERIOD_PRESETS = [
  { months: 1, label: '최근 1개월' },
  { months: 3, label: '최근 3개월' },
  { months: 6, label: '최근 6개월' },
  { months: 12, label: '최근 1년' },
]

/** 오늘까지 n개월이 되는 시작일 */
export const monthsAgo = (months: number) => {
  const d = new Date()
  d.setMonth(d.getMonth() - months)
  d.setDate(d.getDate() + 1)
  return toYmd(d)
}
