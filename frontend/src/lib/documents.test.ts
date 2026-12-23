import { expect, it } from 'vitest'
import { settlementDocument } from '@/test/fixtures'
import { DOCUMENT_FILTER, documentsCsv, vatOf } from './documents'

it('부가세는 입고 금액에서 공급가액을 뺀 값이고, 출고는 null', () => {
  expect(vatOf(settlementDocument({ amount: 13_200, supply: 12_000 }))).toBe(1_200)
  expect(vatOf(settlementDocument({ direction: 'OUT' }))).toBeNull()
})

it('CSV는 날짜 → 문서번호 순서다', () => {
  const csv = documentsCsv([
    settlementDocument({ docNo: 'C', day: '2026-12-02', direction: 'OUT', plateNo: '70자1234' }),
    settlementDocument({ docNo: 'B', vendorName: '가상사', amount: 13_200, supply: 12_000 }),
    settlementDocument({ docNo: 'A' }),
  ], DOCUMENT_FILTER)
  expect(csv.split('\r\n').slice(1, 4)).toEqual([
    'A,2026-12-01,입고,,,,,',
    'B,2026-12-01,입고,가상사,,12000,1200,13200',
    'C,2026-12-02,출고,,70자1234,,,',
  ])
})

it('CSV에는 구분·찾기에 맞는 문서와 그 합계만 담는다', () => {
  const documents = [
    settlementDocument({ docNo: 'A', vendorName: '가상사', amount: 13_200, supply: 12_000 }),
    settlementDocument({ docNo: 'B', vendorName: '나상사', amount: 1_100, supply: 1_000 }),
    settlementDocument({ docNo: 'C', direction: 'OUT', plateNo: '70자1234' }),
  ]
  expect(documentsCsv(documents, { kind: 'IN', query: '나상' }).trimEnd().split('\r\n').slice(1)).toEqual([
    'B,2026-12-01,입고,나상사,,1000,100,1100',
    '찾은 결과 합계,,,,,1000,100,1100',
  ])
})
