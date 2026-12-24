import { describe, expect, it } from 'vitest'
import { amountTotal, vatOf, withVat } from './money'

describe('부가세', () => {
  it('10%에서 원 미만은 버린다', () => {
    expect(vatOf(12_000)).toBe(1_200)
    expect(vatOf(1_239)).toBe(123)
    expect(withVat(1_239)).toBe(1_362)
  })
})

describe('amountTotal', () => {
  it('부품 아님 줄과 금액이 없는 줄은 뺀다', () => {
    expect(
      amountTotal([
        { notPart: false, amount: 48_000 },
        { notPart: true, amount: 5_000 },
        { notPart: false, amount: null },
      ]),
    ).toBe(48_000)
  })
})
