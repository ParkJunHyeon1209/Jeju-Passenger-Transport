import { describe, expect, it } from 'vitest'
import { documentItem, stockItem } from '@/test/fixtures'
import { negativeAfterOut, stockCsv, stockImportTemplate } from './stock'

describe('negativeAfterOut', () => {
  it('같은 부품이 여러 줄이면 더해서 음수가 되는지 본다', () => {
    const items = [documentItem({ quantity: 6 }), documentItem({ id: 2, lineNo: 2, quantity: 5 })]
    expect(negativeAfterOut(items, [stockItem({ onHand: 10 })])).toMatchObject([{ outQuantity: 11, after: -1 }])
  })

  it('딱 0이 되면 알리지 않는다(소수 오차 포함)', () => {
    const items = [documentItem({ quantity: 0.1 }), documentItem({ id: 2, lineNo: 2, quantity: 0.2 })]
    expect(negativeAfterOut(items, [stockItem({ onHand: 0.3 })])).toEqual([])
  })

  it('이미 음수인 부품은 더 줄어들 때만 알린다', () => {
    const stocks = [stockItem({ onHand: -2 }), stockItem({ partId: 2, onHand: -5 })]
    expect(negativeAfterOut([documentItem({ quantity: 1 })], stocks)).toMatchObject([{ partId: 1, after: -3 }])
  })

  it('부품 아님·코드 없음·수량 없음 줄은 뺀다', () => {
    const items = [
      documentItem({ quantity: 99, notPart: true }),
      documentItem({ quantity: 99, partId: null }),
      documentItem({ quantity: null }),
    ]
    expect(negativeAfterOut(items, [stockItem({ onHand: 0 })])).toEqual([])
  })
})

describe('CSV', () => {
  it('BOM을 붙이고, 부족 수량은 0보다 작아지지 않는다', () => {
    const csv = stockCsv([
      stockItem({ onHand: 3, safetyStock: 5, status: 'SHORTAGE' }),
      stockItem({ partCode: 'P-002', onHand: 8, safetyStock: 5, active: false }),
    ])
    expect(csv.startsWith('\uFEFF상태,')).toBe(true)
    const [, first, second] = csv.split('\r\n')
    expect(first).toBe('부족,P-001,엔진오일,오일,개,0,0,0,3,5,2,사용')
    expect(second).toBe('정상,P-002,엔진오일,오일,개,0,0,0,8,5,0,중지')
  })

  it('불러오기 양식은 표준코드 순서이고 원래 목록은 바꾸지 않는다', () => {
    const items = [stockItem({ partCode: 'P-002' }), stockItem({ partCode: 'P-001' })]
    const codes = stockImportTemplate(items).split('\r\n').slice(1, 3).map((line) => line.split(',')[0])
    expect(codes).toEqual(['P-001', 'P-002'])
    expect(items[0].partCode).toBe('P-002')
  })
})
