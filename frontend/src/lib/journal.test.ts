import { describe, expect, it } from 'vitest'
import { documentDetail, documentItem, settlementData, settlementDocument } from '@/test/fixtures'
import type { ClosingResult } from '@/types/domain'
import { buildJournal, formatJournalDate, formatSource, journalForVehicle } from './journal'

const out = (id: number, day: string, plateNo: string) =>
  settlementDocument({ id, docNo: `DOC-${id}`, direction: 'OUT', day, plateNo })
const detail = (id: number, registeredBy: string) =>
  documentDetail({ id, direction: 'OUT', registeredBy, items: [documentItem()] })
const closing = (mechanic: string, date: string, result: ClosingResult) => ({
  mechanicId: 1,
  mechanic,
  shiftType: 'DAY' as const,
  days: [{ date, result, open: false, none: false, outCount: 0 }],
})

describe('buildJournal', () => {
  const data = settlementData({
    documents: [
      out(3, '2026-12-02', '70자2'),
      out(1, '2026-12-01', '70자10'),
      out(2, '2026-12-01', '70자2'),
      out(4, '2026-12-01', '70자2'),
      settlementDocument({ id: 5, direction: 'IN' }),
    ],
  })
  const details = [detail(1, '가정비'), detail(2, '나정비'), detail(3, '가정비'), detail(4, '가정비')]

  it('날짜별·차량별로 묶고 입고 문서는 뺀다', () => {
    const days = buildJournal(data, details, undefined, undefined)
    expect(days.map((d) => d.day)).toEqual(['2026-12-01', '2026-12-02'])
    expect(days[0].vehicles.map((v) => v.plateNo)).toEqual(['70자2', '70자10'])
    expect(days[0].vehicles[0]).toMatchObject({ mechanics: ['나정비', '가정비'], documents: [{ id: 2 }, { id: 4 }] })
  })

  it('마감 기록으로 근무자·휴무자를 채우고, 기록이 없는 날의 휴무자는 null', () => {
    const days = buildJournal(data, details, undefined, [
      closing('다정비', '2026-12-01', 'NO_USAGE'),
      closing('라정비', '2026-12-01', 'DAY_OFF'),
    ])
    expect(days[0]).toMatchObject({ workers: ['가정비', '나정비', '다정비'], offs: ['라정비'] })
    expect(days[1]).toMatchObject({ workers: ['가정비'], offs: null })
  })

  it('차량 하나만 고르면 그 차량이 있는 날만 남는다', () => {
    const days = journalForVehicle(buildJournal(data, details, undefined, undefined), '70자10')
    expect(days.map((d) => d.day)).toEqual(['2026-12-01'])
    expect(days[0].vehicles).toHaveLength(1)
  })
})

it('구입처가 여럿이면 수량을 붙인다', () => {
  const vendor = { kind: 'VENDOR' as const, vendor: '가상사', quantity: 2 }
  expect(formatSource(undefined)).toBe('')
  expect(formatSource([vendor])).toBe('가상사')
  expect(formatSource([vendor, { kind: 'OPENING', vendor: null, quantity: 1 }])).toBe('가상사(2), 이전 재고(1)')
})

it('정비일지 날짜', () => {
  expect(formatJournalDate('2026-11-02')).toBe('2026년 11월 2일 월요일')
})
