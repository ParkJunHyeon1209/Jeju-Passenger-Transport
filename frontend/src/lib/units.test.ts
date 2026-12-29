import { describe, expect, it } from 'vitest'
import { convertValues, lineAmount, quantityText, stockQuantityText, unitPriceText } from './units'

const set = { rawUnit: 'SET', unit: 'SET', unitsPerSet: 10, stockUnit: null, unitFactor: 10 } as const
const oil = { rawUnit: '드럼', unit: 'CONTAINER', unitsPerSet: null, stockUnit: 'L', unitFactor: 200 } as const

describe('stockQuantityText', () => {
  it('오일류는 재고 단위를 붙이고, 낱개로 세는 부품은 숫자만 보여 준다', () => {
    expect(stockQuantityText(1590.5, 'L')).toBe('1,590.5 L')
    expect(stockQuantityText(-3, 'KG')).toBe('-3 KG')
    expect(stockQuantityText(12, 'EA')).toBe('12')
    expect(stockQuantityText(12, '개')).toBe('12')
  })
})

describe('convertValues', () => {
  it('SET로 바꾸면 수량은 곱하고 단가는 나누며, 되돌리면 적힌 값이 된다', () => {
    const written = { quantity: 1, unitPrice: 330_000 }
    const converted = convertValues(written, 1, 7)
    expect(converted).toEqual({ quantity: 7, unitPrice: 47_142.86 })
    expect(convertValues(converted, 7, 1)).toEqual(written)
  })

  it('오일류의 L당 단가는 서버처럼 소수 넷째 자리까지 둔다', () => {
    const written = { quantity: 1, unitPrice: 1_054_545 }
    const converted = convertValues(written, 1, 200, 'L')
    expect(converted).toEqual({ quantity: 200, unitPrice: 5_272.725 })
    expect(convertValues(converted, 200, 1, 'L')).toEqual(written)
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

  it('통·드럼 줄은 서류의 수량과 L·KG를 함께 보여 준다', () => {
    expect(quantityText({ ...oil, quantity: 200 })).toBe('1 드럼 = 200L')
    expect(quantityText({ ...oil, rawUnit: '통', stockUnit: 'KG', unitFactor: 56, quantity: 112 })).toBe('2 통 = 112KG')
    // 단위가 안 적힌 줄은 부품의 사 오는 단위로, 용기가 아니면(요소수 L) 통으로
    expect(quantityText({ ...oil, rawUnit: null, containerUnit: '드럼', quantity: 200 })).toBe('1 드럼 = 200L')
    expect(quantityText({ ...oil, rawUnit: null, containerUnit: 'L', quantity: 200 })).toBe('1 통 = 200L')
    expect(quantityText({ ...oil, rawUnit: null, quantity: 200 })).toBe('1 통·드럼 = 200L')
    expect(unitPriceText({ ...oil, unitPrice: 5_272.725 })).toBe('1,054,545원/드럼 (L당 5,272.725원)')
  })

  it('L로 정한 오일류는 적힌 단위 대신 L을 붙인다', () => {
    expect(quantityText({ ...oil, rawUnit: '통', unit: 'L', unitFactor: 1, quantity: 18 })).toBe('18 L')
  })

  it('환산하지 않은 줄은 적힌 단위만 붙인다', () => {
    const plain = { rawUnit: null, unit: null, unitsPerSet: null, stockUnit: null, unitFactor: 1 }
    expect(quantityText({ ...plain, quantity: 4 })).toBe('4')
    expect(quantityText({ ...plain, rawUnit: 'L', quantity: 4 })).toBe('4 L')
    expect(quantityText({ ...plain, rawUnit: '개', quantity: 3 })).toBe('3개')
    expect(quantityText({ ...plain, rawUnit: 'L', quantity: null })).toBe('-')
    expect(unitPriceText({ ...plain, unitPrice: 3_000 })).toBe('3,000원')
  })
})
