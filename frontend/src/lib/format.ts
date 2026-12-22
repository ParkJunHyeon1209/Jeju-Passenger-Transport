const pad = (n: number) => String(n).padStart(2, '0')

/** 'YYYY-MM-DD' (로컬 기준) */
export function toYmd(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function formatNumber(value: number | null | undefined) {
  if (value == null) return '-'
  return value.toLocaleString('ko-KR')
}

export function formatWon(value: number | null | undefined) {
  if (value == null) return '-'
  return `${value.toLocaleString('ko-KR')}원`
}

/** 좁은 칸용 금액: 1.2억 · 3.2백만. 백만 원보다 작으면 원 단위 그대로 */
export function formatWonShort(value: number | null | undefined) {
  if (value == null) return '-'
  if (value >= 100_000_000) return `${(value / 100_000_000).toFixed(1)}억`
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}백만`
  return formatWon(value)
}

/** 12월 10일 (수) */
export function formatDateLong(value: string | Date) {
  const d = typeof value === 'string' ? new Date(value) : value
  const week = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()]
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${week})`
}

/** 12/10 */
export function formatMonthDay(value: string | Date) {
  const d = typeof value === 'string' ? new Date(value) : value
  return `${d.getMonth() + 1}/${d.getDate()}`
}

/** 12/10 09:12 */
export function formatDateTime(value: string | null | undefined) {
  if (!value) return '-'
  const d = new Date(value)
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatTime(value: string | Date | number) {
  const d = new Date(value)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
