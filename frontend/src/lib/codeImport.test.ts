import { describe, expect, it } from 'vitest'
import type { VehicleTypeView } from '@/api/dto'
import { checkPartKinds, checkVehicleTypes, CODE_COLUMNS } from './codeImport'
import { guessColumns } from './importFix'

const groups = [
  { id: 1, code: 'BRK', name: '브레이크' },
  { id: 2, code: 'AIR', name: '공압·에어' },
]
const kinds = [{ id: 1, name: '브레이크 패드', partGroup: '브레이크', codeCount: 0 }]
const kind = (부품종류: string, 부품군: string) => ({ 부품종류, 부품군 })

describe('checkPartKinds', () => {
  it('없는 것만 추가하고 이미 있는 것은 그대로 둔다. 부품군은 이름과 코드를 모두 받는다', () => {
    const { result, creates } = checkPartKinds('a.csv', [kind('브레이크 패드', '브레이크'), kind('셉쿨러', '공압 · 에어'), kind('라이닝', 'brk')], kinds, groups)
    expect(result).toMatchObject({ created: 2, same: 1, errors: 0, applied: false })
    expect(creates).toEqual([
      { lineNo: 3, body: { name: '셉쿨러', partGroup: '공압·에어' } },
      { lineNo: 4, body: { name: '라이닝', partGroup: '브레이크' } },
    ])
  })

  it('빈칸·없는 부품군·겹친 줄·다른 부품군은 오류로 알린다', () => {
    const rows = [kind('', '브레이크'), kind('가', ''), kind('나', '없음'), kind('다', '브레이크'), kind('다', '브레이크'), kind('브레이크 패드', '공압·에어'), kind('가'.repeat(101), '브레이크')]
    const { result } = checkPartKinds('a.csv', rows, kinds, groups)
    expect(result.rows.map((r) => r.error)).toEqual([
      expect.stringContaining('부품종류 칸이 비어'),
      expect.stringContaining('부품군 칸이 비어'),
      expect.stringContaining('등록되지 않은 부품군'),
      null,
      expect.stringContaining('5번 줄과 같은'),
      expect.stringContaining('지금은 ‘브레이크’'),
      expect.stringContaining('100자'),
    ])
  })
})

describe('checkVehicleTypes', () => {
  const types: VehicleTypeView[] = [{ id: 1, code: 'D1', name: 'NEW BS106', powertrain: 'DIESEL', maker: null, segment: null, active: true }]
  const type = (차종코드: string, 차종: string, 동력원: string, 제조사 = '', 차급 = '') => ({ 차종코드, 차종, 동력원, 제조사, 차급 })

  it('동력원을 서버 값으로 바꾸고 빈 제조사·차급은 비운다', () => {
    const { result, creates } = checkVehicleTypes('a.csv', [type('D1', 'NEW BS106', '디젤'), type('E1', '일렉시티', '전기', '현대')], types)
    expect(result).toMatchObject({ created: 1, same: 1, errors: 0 })
    expect(creates[0].body).toEqual({ code: 'E1', name: '일렉시티', powertrain: 'ELECTRIC', maker: '현대', segment: null })
  })

  it('코드 형식·동력원·이미 쓰는 코드와 이름·겹친 줄은 오류로 알린다', () => {
    const rows = [type('d2', '가', '디젤'), type('D2', '가', '가스'), type('D1', '다른 차', '디젤'), type('D3', 'NEWBS106', '디젤'), type('D4', '나', '디젤'), type('D4', '다', '디젤'), type('D5', '나', '디젤')]
    expect(checkVehicleTypes('a.csv', rows, types).result.rows.map((r) => r.error)).toEqual([
      expect.stringContaining('영문 대문자'),
      expect.stringContaining('디젤 또는 전기'),
      expect.stringContaining('‘NEW BS106’'),
      expect.stringContaining('코드는 D1'),
      null,
      expect.stringContaining('6번 줄과 같은 차종코드'),
      expect.stringContaining('6번 줄과 차종 이름'),
    ])
  })
})

it('입력 목록 파일의 열 이름(차종 코드·차종 이름·구분 (참고))도 알아본다', () => {
  expect(guessColumns(CODE_COLUMNS['vehicle-types'], ['차종 코드', '차종 이름', '동력원', '제조사', '구분 (참고)', '완료'])).toEqual({
    차종코드: 0, 차종: 1, 동력원: 2, 제조사: 3, 차급: 4,
  })
})
