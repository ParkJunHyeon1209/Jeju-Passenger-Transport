import { expect, it } from 'vitest'
import type { Settlement } from './dto'
import { toSettlement } from './adapters'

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
