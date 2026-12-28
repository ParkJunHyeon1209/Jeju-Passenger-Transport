import { describe, expect, it } from 'vitest'
import { documentItem } from '@/test/fixtures'
import { chooseUnit, isDirty, unitsOf, valuesOf } from './drafts'

const oil = (over: object) =>
  documentItem({ stockUnit: 'L', unitChoices: ['L', 'CONTAINER'], containerCapacity: 200, unitPrice: null, ...over })

describe('오일류 단위', () => {
  it('‘1통’ 출고를 통으로 정하면 단위가 같아도 저장할 것이 있다', () => {
    const item = oil({ rawUnit: '통', unit: 'CONTAINER', quantity: 1, checkCodes: ['UNIT_CHECK_REQUIRED'] })
    expect(unitsOf(item, undefined).unit).toBeNull()
    const draft = chooseUnit(item, undefined, 'CONTAINER')
    expect(isDirty(item, draft)).toBe(true)
    expect(valuesOf(item, draft).quantity).toBe(200)
  })

  it('이미 정해진 단위를 다시 누르면 저장할 것이 없다', () => {
    const item = oil({ rawUnit: '드럼', unit: 'CONTAINER', unitFactor: 200, quantity: 200 })
    expect(isDirty(item, chooseUnit(item, undefined, 'CONTAINER'))).toBe(false)
  })

  it('단위가 없는 입고 줄은 드럼으로 보이고, 수량을 고치면 L로 바뀐다', () => {
    const item = oil({ unit: null, unitFactor: 200, quantity: 200 })
    expect(unitsOf(item, undefined)).toEqual({ unit: 'CONTAINER', unitFactor: 200 })
    expect(unitsOf(item, { quantity: '180' })).toEqual({ unit: 'L', unitFactor: 1 })
  })
})
