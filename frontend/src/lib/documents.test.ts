import { expect, it } from 'vitest'
import { settlementDocument } from '@/test/fixtures'
import { documentsCsv, vatOf } from './documents'

it('부가세는 입고 금액에서 공급가액을 뺀 값이고, 출고는 null', () => {
  expect(vatOf(settlementDocument({ amount: 13_200, supply: 12_000 }))).toBe(1_200)
  expect(vatOf(settlementDocument({ direction: 'OUT' }))).toBeNull()
})

it('CSV는 날짜 → 문서번호 순서다', () => {
  const csv = documentsCsv([
    settlementDocument({ docNo: 'C', day: '2026-12-02', direction: 'OUT', plateNo: '70자1234' }),
    settlementDocument({ docNo: 'B', vendorName: '가상사', amount: 13_200, supply: 12_000 }),
    settlementDocument({ docNo: 'A' }),
  ])
  expect(csv.split('\r\n').slice(1, 4)).toEqual([
    'A,2026-12-01,입고,,,,,',
    'B,2026-12-01,입고,가상사,,12000,1200,13200',
    'C,2026-12-02,출고,,70자1234,,,',
  ])
})
