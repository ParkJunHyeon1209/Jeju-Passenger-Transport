import { describe, expect, it } from 'vitest'
import { buildPackaging, samePackaging, stockUnitOf, toPackagingDraft, type PackagingDraft } from './partPackaging'

const draft = (over: Partial<PackagingDraft>): PackagingDraft => ({ unit: '', size: '', capacityUnit: 'L', ...over })
const none = { unitsPerSet: null, containerCapacity: null, containerUnit: null }

describe('묶음 단위', () => {
  it('부품의 지금 값을 입력칸으로 옮긴다', () => {
    expect(toPackagingDraft(none, 'EA')).toEqual(draft({}))
    expect(toPackagingDraft({ ...none, unitsPerSet: 10 }, 'EA')).toEqual(draft({ unit: 'SET', size: '10' }))
    expect(toPackagingDraft({ ...none, containerCapacity: 56, containerUnit: '통' }, 'KG')).toEqual(
      draft({ unit: '통', size: '56', capacityUnit: 'KG' }),
    )
  })

  it('재고는 SET이면 낱개로, 통·드럼이면 L·KG로 센다', () => {
    expect(stockUnitOf(draft({}), ' M ')).toBe('M')
    expect(stockUnitOf(draft({ unit: 'SET' }), '개')).toBe('개')
    expect(stockUnitOf(draft({ unit: 'SET' }), 'L')).toBe('EA')
    expect(stockUnitOf(draft({ unit: '드럼', capacityUnit: 'KG' }), 'EA')).toBe('KG')
  })

  it('잘못 적은 수는 안내 글을 돌려준다', () => {
    expect(buildPackaging(draft({ size: '3' }))).toEqual({ unit: null, size: null })
    expect(buildPackaging(draft({ unit: '통', size: '0.8' }))).toEqual({ unit: '통', size: 0.8 })
    for (const size of ['', '1', '2.5', '1000000']) expect(buildPackaging(draft({ unit: 'SET', size }))).toMatch(/2 이상 정수/)
    for (const size of ['', '0', '-1', '0.805', '1000000'])
      expect(buildPackaging(draft({ unit: '드럼', size }))).toMatch(/1드럼에 든 양/)
  })

  it('L로 사 오는 부품은 양을 통으로 묻는다', () => {
    expect(buildPackaging(draft({ unit: 'L', size: '2000' }))).toEqual({ unit: 'L', size: 2000 })
    expect(buildPackaging(draft({ unit: 'L' }))).toMatch(/1통에 든 양/)
  })

  it('묶음이 없으면 남은 글자가 달라도 같은 값으로 본다', () => {
    expect(samePackaging(draft({ size: '3' }), draft({}))).toBe(true)
    expect(samePackaging(draft({ unit: '통', size: '20' }), draft({ unit: '통', size: '20.0' }))).toBe(true)
    expect(samePackaging(draft({ unit: '통', size: '20' }), draft({ unit: '통', size: '20', capacityUnit: 'KG' }))).toBe(false)
  })
})
