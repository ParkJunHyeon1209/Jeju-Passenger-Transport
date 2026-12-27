import { expect, it } from 'vitest'
import { errorColumns, guessColumns, guessStockColumns, ledgerError, restoreLineNos, usesFormatted, type FixRow } from './importFix'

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

it('재고 파일은 ‘수량’을 먼저 쓰고, 없으면 ‘현재고’를 쓴다', () => {
  expect(guessStockColumns(['표준코드', '현재고', '수량'])).toEqual({ 표준코드: 0, 수량: 2, 사유: -1 })
  expect(guessStockColumns(['표준 코드', '현재고', '사유'])).toEqual({ 표준코드: 0, 수량: 1, 사유: 2 })
})

it('대장에서 서버가 건너뛰는 품명을 찾는다', () => {
  expect(ledgerError(' ')).toBe('품명이 비어 있습니다')
  expect(ledgerError('가'.repeat(201))).toContain('201자')
  expect(ledgerError('와이퍼')).toBeNull()
})

it('서식 때문에 다르게 읽을 수 있는 열을 쓰면 알린다', () => {
  const table = { columns: ['일자', '품명'], rows: [['45292', '와이퍼']], formatted: [0] }
  expect(usesFormatted(table, { 품명: 1 })).toBe(false)
  expect(usesFormatted(table, { 연식: 0 })).toBe(true)
})
