import { expect, it } from 'vitest'
import type { ImportRowResult } from '@/api/dto'
import { findMissing } from './importMissing'

const row = (lineNo: number, error: string | null): ImportRowResult => ({ lineNo, name: 'x', action: error ? 'ERROR' : 'CREATE', changes: [], error })
const kind = (name: string) => `등록되지 않은 부품종류 "${name}"입니다. 이름을 확인해 주세요.`

it('없는 부품종류와 차종을 겹치지 않게 모으고 다른 오류는 따로 센다', () => {
  const { missing, others } = findMissing(
    [row(2, kind('패드')), row(3, kind('패드')), row(4, '등록되지 않은 차종코드 "D1"입니다. …'), row(5, '품명 칸이 비어 있습니다.'), row(6, null), row(7, '등록되지 않은 고정코드 "A"입니다.')],
    null,
    undefined,
  )
  expect(missing).toEqual([
    { type: 'part-kinds', names: ['패드'] },
    { type: 'vehicle-types', names: ['D1'] },
  ])
  expect(others).toBe(2)
})

it('부품종류 오류에 가려진 적용차종도 화면이 읽은 줄에서 찾는다', () => {
  const rows = [
    { lineNo: 2, cells: { 적용차종: 'd1; 일렉 시티;E9' } },
    { lineNo: 3, cells: { 적용차종: 'E8' } },
  ]
  const types = [{ code: 'D1', name: 'NEW BS106' }, { code: 'E1', name: '일렉시티' }]
  expect(findMissing([row(2, kind('패드')), row(3, null)], rows, types).missing[1]).toEqual({ type: 'vehicle-types', names: ['E9'] })
})
