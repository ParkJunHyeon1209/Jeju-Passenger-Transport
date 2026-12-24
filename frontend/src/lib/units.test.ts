import { describe, expect, it } from 'vitest'
import { convertValues, lineAmount, quantityText, unitPriceText } from './units'

const set = { rawUnit: 'SET', unit: 'SET', unitsPerSet: 10 } as const

describe('convertValues', () => {
  it('SET로 바꾸면 수량은 곱하고 단가는 나누며, 되돌리면 적힌 값이 된다', () => {
    const written = { quantity: 1, unitPrice: 330_000 }
    const converted = convertValues(written, 1, 7)
    expect(converted).toEqual({ quantity: 7, unitPrice: 47_142.86 })
    expect(convertValues(converted, 7, 1)).toEqual(written)
  })
})

describe('lineAmount', () => {
  it('SET 줄은 나누어떨어지지 않아도 적힌 금액이 된다', () => {
    expect(lineAmount({ quantity: 7, unitPrice: 47_142.86 }, 7)).toBe(330_000)
    expect(lineAmount({ quantity: 3, unitPrice: 1_000 })).toBe(3_000)
    expect(lineAmount({ quantity: null, unitPrice: 1_000 })).toBeNull()
  })
})

describe('수량·단가 표시', () => {
  it('SET 줄은 서류에 적힌 수량·단가를 함께 보여 준다', () => {
    expect(quantityText({ ...set, quantity: 20 })).toBe('2 SET = 20개')
    expect(quantityText({ ...set, rawUnit: '세트', quantity: 20 })).toBe('2 세트 = 20개')
    // 서류에는 단위가 없거나 낱개로 적혔는데 관리팀이 SET로 고른 줄
    expect(quantityText({ ...set, rawUnit: null, quantity: 20 })).toBe('2 SET = 20개')
    expect(quantityText({ ...set, rawUnit: '개', quantity: 20 })).toBe('2 SET = 20개')
    expect(unitPriceText({ ...set, unitPrice: 3_000 })).toBe('30,000원/SET (개당 3,000원)')
  })

  it('환산하지 않은 줄은 적힌 단위만 붙인다', () => {
    const plain = { rawUnit: null, unit: null, unitsPerSet: null }
    expect(quantityText({ ...plain, quantity: 4 })).toBe('4')
    expect(quantityText({ ...plain, rawUnit: 'L', quantity: 4 })).toBe('4 L')
    expect(quantityText({ ...plain, rawUnit: '개', quantity: 3 })).toBe('3개')
    expect(quantityText({ ...plain, rawUnit: 'L', quantity: null })).toBe('-')
    expect(unitPriceText({ ...plain, unitPrice: 3_000 })).toBe('3,000원')
  })
})
