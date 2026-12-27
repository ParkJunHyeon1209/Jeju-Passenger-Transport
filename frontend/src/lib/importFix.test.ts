import { expect, it } from 'vitest'
import { errorColumns, guessColumns, restoreLineNos, type FixRow } from './importFix'

const VEHICLES = ['차량번호', '차종코드', '차종', '연식', '사용']

it('띄어쓰기나 끝의 ‘명’만 다른 열은 같은 열로 짝짓는다', () => {
  expect(guessColumns(VEHICLES, ['차량 번호', '차종명', '비고', '연 식'])).toEqual({
    차량번호: 0,
    차종코드: -1,
    차종: 1,
    연식: 3,
    사용: -1,
  })
})

it('오류 문구에 나온 열을 찾는다', () => {
  expect(errorColumns(VEHICLES, '차종코드 값이 올바르지 않습니다: E9')).toEqual(['차종코드'])
  expect(errorColumns(VEHICLES, '차종코드와 차종이 서로 다릅니다: D1은(는) …')).toEqual(['차종코드', '차종'])
  expect(errorColumns(VEHICLES, '연식은 네 자리를 전부 적어 주세요(예: 1990): 20')).toEqual(['연식'])
  expect(errorColumns(VEHICLES, '4번 줄과 같은 값입니다.')).toEqual(['차량번호'])
})

it('줄을 빼고 보내도 처음 파일의 줄 번호로 보여 준다', () => {
  const sent: FixRow[] = [2, 5, 9].map((lineNo) => ({ lineNo, cells: {} }))
  const result = restoreLineNos(
    {
      fileName: 'b.csv', applied: false, created: 0, updated: 0, same: 2, errors: 1,
      rows: [{ lineNo: 4, name: 'x', action: 'ERROR', changes: [], error: '3번 줄과 같은 값입니다.' }],
    },
    sent,
    'a.xlsx',
  )
  expect(result.fileName).toBe('a.xlsx')
  expect(result.rows[0]).toMatchObject({ lineNo: 9, error: '5번 줄과 같은 값입니다.' })
})
