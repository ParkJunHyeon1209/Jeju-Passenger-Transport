import { expect, it } from 'vitest'
import type { Settlement, ShiftStatusView } from './dto'
import { toSettlement, toShift } from './adapters'

const settlement = (amounts: { inAmount: number; inAmountWithVat?: number }): Settlement => ({
  from: '2026-12-01', to: '2026-12-31', dateBasis: '',
  byPart: [{ partId: 1, code: 'DRV-D2-003', name: '클러치 부스터', kindName: '클러치', unit: '개', start: 1, in: 1, out: 0, adjusted: 0, end: 2, ...amounts }],
  byVendor: [], byVehicle: [], documents: [], totalInAmount: 0, unconfirmedCount: 0, unconfirmed: [], adjustments: [],
})

it('코드별 입고 금액은 서버가 준 부가세 포함 금액을 그대로 쓴다', () => {
  // 영수증 307,900원: 공급가액에 10%를 다시 더하면 307,901원이 됨
  expect(toSettlement(settlement({ inAmount: 279_910, inAmountWithVat: 307_900 })).rows[0]).toMatchObject({
    inAmount: 307_900,
    inSupply: 279_910,
  })
  expect(toSettlement(settlement({ inAmount: 60_000 })).rows[0].inAmount).toBe(66_000)
})

it('근무 시간과 마감 시작 시각은 서버가 준 값을 쓴다', () => {
  const view: ShiftStatusView = {
    shiftDate: '2026-12-10',
    shiftType: 'DAY',
    shiftStartAt: '2026-12-09T20:00:00Z',
    shiftEndAt: '2026-12-10T06:30:00Z',
    outCount: 0,
    pendingMechanicCount: 0,
    openRejectedCount: 0,
    closingOpensAt: '2026-12-10T05:30:00Z',
    closingDeadlineAt: '2026-12-10T22:00:00Z',
    closing: null,
    canRegisteredAll: false,
    canNoUsage: true,
  }
  expect(toShift(view)).toMatchObject({ shiftTime: '05:00 ~ 15:30', opensAt: '2026-12-10T05:30:00Z' })
  const night = { ...view, shiftType: 'NIGHT' as const, shiftStartAt: '2026-12-10T06:30:00Z', shiftEndAt: '2026-12-10T15:00:00Z' }
  expect(toShift(night).shiftTime).toBe('15:30 ~ 24:00')
})
