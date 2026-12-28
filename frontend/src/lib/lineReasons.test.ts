import { describe, expect, it } from 'vitest'
import { documentDetail, documentItem } from '@/test/fixtures'
import { lineStatusOf, reasonsOf } from './lineReasons'

describe('reasonsOf', () => {
  it('받침에 따라 조사를 고른다', () => {
    const text = (rawName: string) => reasonsOf(documentItem({ rawName }), documentDetail())[0].text
    expect(text('엔진오일')).toContain('‘엔진오일’은')
    expect(text('필터')).toContain('‘필터’는')
  })

  it('부품 아님이면 다른 검사 없이 그 이유만 보인다', () => {
    const reasons = reasonsOf(documentItem({ notPart: true, checkCodes: ['QUANTITY_MISSING'] }), documentDetail())
    expect(reasons).toHaveLength(1)
    expect(reasons[0].tone).toBe('ok')
  })

  it('입고 단가가 기준을 넘으면 경고로 차이를 보여 준다', () => {
    const item = documentItem({ unitPrice: 1_200, referencePrice: 1_000, checkCodes: ['PRICE_DEVIATION'], warnings: ['단가 오차'] })
    const reasons = reasonsOf(item, documentDetail({ priceTolerancePercent: 10 }))
    expect(reasons.filter((r) => r.tone === 'warn')).toEqual([
      { tone: 'warn', text: '직전 입고 단가 1,000원 대비 +20% (경고 기준 10%)' },
    ])
  })

  it('막는 이유가 이미 있으면 코드 없음을 또 적지 않는다', () => {
    const item = documentItem({ mappingMethod: 'UNREGISTERED', partCode: null, checkCodes: ['CODE_MISSING'] })
    expect(reasonsOf(item, documentDetail()).filter((r) => r.tone === 'bad')).toHaveLength(1)
  })
})

describe('오일류 단위 문장', () => {
  const text = (over: object, direction: 'IN' | 'OUT') =>
    reasonsOf(documentItem({ stockUnit: 'L', checkCodes: ['UNIT_CHECK_REQUIRED'], ...over }), documentDetail({ direction }))
      .filter((r) => r.tone === 'bad')
      .map((r) => r.text)
      .join()

  it('단위를 골라야 하는 까닭을 줄에 맞게 알려 준다', () => {
    expect(text({ quantity: 17 }, 'OUT')).toContain('L인지 통·드럼인지 알 수 없어요')
    expect(text({ rawUnit: '통', unit: 'CONTAINER' }, 'OUT')).toContain('몇 L인지 알 수 없어요')
    expect(text({}, 'IN')).toContain('서류에 단위가 없어 L로 봤는데')
    expect(text({ unitFactor: 200, containerUnit: '드럼' }, 'IN')).toContain('드럼으로 봤는데')
  })
})

describe('lineStatusOf', () => {
  it('승인을 막으면 빨강, 경고만 있으면 주황, 없으면 초록', () => {
    expect(lineStatusOf(documentItem({ issue: '수량 없음', warnings: ['단가 오차'] })).tone).toBe('danger')
    expect(lineStatusOf(documentItem({ warnings: ['단가 오차'] })).tone).toBe('warning')
    expect(lineStatusOf(documentItem()).tone).toBe('success')
    expect(lineStatusOf(documentItem({ notPart: true, issue: '수량 없음' })).tone).toBe('neutral')
  })
})
