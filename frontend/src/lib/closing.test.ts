import { describe, expect, it } from 'vitest'
import { shift } from '@/test/fixtures'
import { closingBlockedReason, closingState, closingTimeReason } from './closing'

const at = (kst: string) => new Date(`${kst}:00+09:00`)
const OPEN = at('2026-12-10T13:30')

describe('마감 가능 시간', () => {
  const day = shift()
  const night = shift({ shiftType: 'NIGHT', opensAt: '2026-12-10T23:00:00+09:00' })

  it('주간은 13:00부터 다음 날 07:00 전까지', () => {
    expect(closingTimeReason(day, at('2026-12-10T12:59'))).toBe('12/10 13:00부터 마감 가능')
    expect(closingTimeReason(day, at('2026-12-10T13:00'))).toBeNull()
    expect(closingTimeReason(day, at('2026-12-11T06:59'))).toBeNull()
    expect(closingTimeReason(day, at('2026-12-11T07:00'))).toBe('마감 기한이 지남')
  })

  it('서버가 준 마감 시작 시각을 따른다', () => {
    const late = shift({ opensAt: '2026-12-10T14:30:00+09:00' })
    expect(closingTimeReason(late, at('2026-12-10T14:29'))).toBe('12/10 14:30부터 마감 가능')
    expect(closingTimeReason(late, at('2026-12-10T14:30'))).toBeNull()
  })

  it('야간은 23:00부터', () => {
    expect(closingTimeReason(night, at('2026-12-10T22:59'))).toBe('12/10 23:00부터 마감 가능')
    expect(closingTimeReason(night, at('2026-12-10T23:00'))).toBeNull()
  })

  it('월말 야간도 날짜가 어긋나지 않는다', () => {
    const last = shift({
      shiftType: 'NIGHT',
      shiftDate: '2026-12-31',
      opensAt: '2026-12-31T23:00:00+09:00',
      deadline: '2027-01-01T07:00:00+09:00',
    })
    expect(closingTimeReason(last, at('2026-12-31T22:00'))).toBe('12/31 23:00부터 마감 가능')
    expect(closingTimeReason(last, at('2027-01-01T00:30'))).toBeNull()
  })
})

describe('마감 버튼을 막는 이유', () => {
  it('등록 완료: 반려 → 재촬영 → 출고 없음 순서로 알린다', () => {
    const reason = (over: Parameters<typeof shift>[0]) => closingBlockedReason(shift(over), 'REGISTERED_ALL', OPEN)
    expect(reason({ openRejectedCount: 2, openRetakeCount: 1 })).toBe('반려 문서 2건 처리 필요')
    expect(reason({ openRetakeCount: 1 })).toBe('재촬영 1건 처리 필요')
    expect(reason({ outCount: 0 })).toBe('출고 등록 없음')
    expect(reason({})).toBeNull()
  })

  it('사용 없음: 출고를 등록했으면 고를 수 없다', () => {
    expect(closingBlockedReason(shift({ outCount: 3 }), 'NO_USAGE', OPEN)).toBe('출고 등록 3건 있음')
    expect(closingBlockedReason(shift({ outCount: 0 }), 'NO_USAGE', OPEN)).toBeNull()
  })

  it('화면에서 막을 이유가 없어도 서버가 안 된다고 하면 막는다', () => {
    expect(closingBlockedReason(shift({ canRegisteredAll: false }), 'REGISTERED_ALL', OPEN)).toBe('지금은 고를 수 없음')
    expect(closingBlockedReason(shift({ outCount: 0, canNoUsage: false }), 'NO_USAGE', OPEN)).toBe('지금은 고를 수 없음')
  })
})

describe('closingState', () => {
  const day = { date: '2026-12-10', result: null, open: false, none: false, outCount: 0 }

  it('결과 → 마감 전 → 대상 아님 → 미확인 순서로 정한다', () => {
    expect(closingState({ ...day, result: 'DAY_OFF', open: true }).label).toBe('휴무')
    expect(closingState({ ...day, open: true }).label).toBe('마감 전')
    expect(closingState({ ...day, none: true }).label).toBe('대상 아님')
    expect(closingState({ ...day, none: true }, true).label).toBe('-')
    expect(closingState(day)).toMatchObject({ tone: 'missing', label: '미확인' })
  })
})
