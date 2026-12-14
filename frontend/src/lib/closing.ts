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


/**
 * 정비원 마감 버튼을 누를 수 없는 이유. 누를 수 있으면 null.
 * 서버 판단(canRegisteredAll·canNoUsage)을 따르고, 확인 안 한 문서가 있으면 화면에서도 막음.
 */
export function closingBlockedReason(shift: CurrentShift, value: 'REGISTERED_ALL' | 'NO_USAGE'): string | null {
  if (value === 'REGISTERED_ALL') {
    if (shift.openRejectedCount > 0) return `반려 문서 ${shift.openRejectedCount}건 처리 필요`
    if (shift.outCount === 0) return '출고 등록 없음'
    if (!shift.canRegisteredAll) return '지금은 고를 수 없음'
  }
  if (value === 'NO_USAGE' && !shift.canNoUsage) {
    return shift.outCount > 0 ? `출고 등록 ${shift.outCount}건 있음` : '지금은 고를 수 없음'
  }
  return null
}
