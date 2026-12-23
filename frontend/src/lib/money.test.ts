import { describe, expect, it } from 'vitest'
import { supplyTotal, vatOf, withVat } from './money'

describe('부가세', () => {
  it('10%에서 원 미만은 버린다', () => {
    expect(vatOf(12_000)).toBe(1_200)
    expect(vatOf(1_239)).toBe(123)
    expect(withVat(1_239)).toBe(1_362)
  })
})

describe('supplyTotal', () => {
  it('부품 아님 줄과 수량·단가가 없는 줄은 뺀다', () => {
    expect(
      supplyTotal([
        { notPart: false, quantity: 4, unitPrice: 12_000 },
        { notPart: true, quantity: 1, unitPrice: 5_000 },
        { notPart: false, quantity: null, unitPrice: 3_000 },
        { notPart: false, quantity: 2, unitPrice: null },
      ]),
    ).toBe(48_000)
  })
})
