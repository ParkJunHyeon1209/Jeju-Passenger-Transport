import { useEffect, useState } from 'react'
import type { IconName } from '@/components/ui/Icon'
import type { ClosingDay, ClosingResult, CurrentShift } from '@/types/domain'

export type ClosingTone = 'ok' | 'off' | 'missing' | 'open'

const LABEL: Record<ClosingResult, string> = {
  REGISTERED_ALL: '등록 완료',
  NO_USAGE: '사용 없음',
  DAY_OFF: '휴무',
  ADMIN_CONFIRMED: '관리팀',
}
/** 좁은 카드(대시보드)용 짧은 표기 */
const COMPACT: Record<ClosingResult, string> = {
  REGISTERED_ALL: '완료',
  NO_USAGE: '사용 없음',
  DAY_OFF: '휴무',
  ADMIN_CONFIRMED: '관리팀',
}
const TONE: Record<ClosingResult, ClosingTone> = {
  REGISTERED_ALL: 'ok',
  NO_USAGE: 'ok',
  DAY_OFF: 'off',
  ADMIN_CONFIRMED: 'off',
}

/** 한 칸의 표시: 마감 결과, 기한 전이면 '마감 전', 확인 대상이 아니면 '-', 기한이 지났는데 없으면 '미확인' */
export function closingState(day: ClosingDay, compact = false): { tone: ClosingTone; icon: IconName; label: string } {
  if (day.result) {
    return {
      tone: TONE[day.result],
      icon: day.result === 'DAY_OFF' ? 'minusCircle' : 'check',
      label: (compact ? COMPACT : LABEL)[day.result],
    }
  }
  if (day.open) return { tone: 'open', icon: 'clock', label: '마감 전' }
  if (day.none) return { tone: 'off', icon: 'minusCircle', label: compact ? '-' : '대상 아님' }
  return { tone: 'missing', icon: 'alertCircle', label: '미확인' }
}


/** 근무조 퇴근 시각(KST). 주간은 근무일 14:00, 야간은 근무일 24:00(다음 날 00:00) */
const SHIFT_END: Record<CurrentShift['shiftType'], { addDays: number; time: string }> = {
  DAY: { addDays: 0, time: '14:00' },
  NIGHT: { addDays: 1, time: '00:00' },
}

function kstDate(ymd: string, addDays: number, time: string) {
  const base = new Date(`${ymd}T00:00:00+09:00`)
  base.setUTCDate(base.getUTCDate() + addDays)
  const [y, m, d] = new Date(base.getTime() + 9 * 3600_000).toISOString().slice(0, 10).split('-')
  return new Date(`${y}-${m}-${d}T${time}:00+09:00`)
}

/**
 * 마감 버튼을 누를 수 있는 시간: 퇴근 1시간 전부터 마감 기한(근무일 다음 날 07:00, 서버 설정)까지.
 * 주간 13:00 ~ 다음 날 07:00, 야간 23:00 ~ 다음 날 07:00
 */
export function closingWindow(shift: Pick<CurrentShift, 'shiftDate' | 'shiftType' | 'deadline'>) {
  const end = SHIFT_END[shift.shiftType]
  const offAt = kstDate(shift.shiftDate, end.addDays, end.time)
  const opensAt = new Date(offAt.getTime() - 3600_000)
  const closesAt = new Date(shift.deadline)
  return { opensAt, closesAt }
}

const pad = (n: number) => String(n).padStart(2, '0')
/** KST 기준 'M/D HH:mm' */
export function formatKst(date: Date) {
  const k = new Date(date.getTime() + 9 * 3600_000)
  return `${k.getUTCMonth() + 1}/${k.getUTCDate()} ${pad(k.getUTCHours())}:${pad(k.getUTCMinutes())}`
}

/** 지금 마감 시간이 아니면 그 이유, 마감 시간이면 null */
export function closingTimeReason(
  shift: Pick<CurrentShift, 'shiftDate' | 'shiftType' | 'deadline'>,
  now: Date = new Date(),
): string | null {
  const { opensAt, closesAt } = closingWindow(shift)
  if (now < opensAt) return `${formatKst(opensAt)}부터 마감 가능`
  if (now >= closesAt) return '마감 기한이 지남'
  return null
}

/**
 * 정비원 마감 버튼을 누를 수 없는 이유. 누를 수 있으면 null.
 * 서버 판단(canRegisteredAll·canNoUsage)을 따르고, 확인 안 한 문서가 있으면 화면에서도 막음.
 * 마감은 퇴근 1시간 전부터 마감 기한(다음 날 07:00)까지만 가능.
 */
export function closingBlockedReason(
  shift: CurrentShift,
  value: 'REGISTERED_ALL' | 'NO_USAGE',
  now: Date = new Date(),
): string | null {
  if (value === 'REGISTERED_ALL') {
    if (shift.openRejectedCount > 0) return `반려 문서 ${shift.openRejectedCount}건 처리 필요`
    if (shift.openRetakeCount > 0) return `재촬영 ${shift.openRetakeCount}건 처리 필요`
    if (shift.outCount === 0) return '출고 등록 없음'
  }
  if (value === 'NO_USAGE' && shift.outCount > 0) return `출고 등록 ${shift.outCount}건 있음`
  const timeReason = closingTimeReason(shift, now)
  if (timeReason) return timeReason
  if (value === 'REGISTERED_ALL' && !shift.canRegisteredAll) return '지금은 고를 수 없음'
  if (value === 'NO_USAGE' && !shift.canNoUsage) return '지금은 고를 수 없음'
  return null
}

/** 마감 시간 경계에서 버튼 상태가 바뀌도록 30초마다 현재 시각을 갱신 */
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}
