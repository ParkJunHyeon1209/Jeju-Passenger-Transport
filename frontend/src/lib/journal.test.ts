import { describe, expect, it } from 'vitest'
import { documentDetail, documentItem, settlementData, settlementDocument } from '@/test/fixtures'
import type { ClosingResult } from '@/types/domain'
import {
  buildJournal,
  formatJournalDate,
  formatSource,
  groupJournalEntries,
  type JournalDay,
  type JournalLine,
  type JournalVehicle,
  journalAllCsv,
  journalDayCsv,
  journalEntries,
  journalForVehicle,
  sourceTitle,
  vehicleJournalCsv,
} from './journal'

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

describe('구입처 툴팁', () => {
  const opening = { kind: 'OPENING' as const, vendor: null, quantity: 2 }
  const none = { kind: 'NONE' as const, vendor: null, quantity: 1 }
  const vendor = (name: string | null) => ({ kind: 'VENDOR' as const, vendor: name, quantity: 3 })

  it('구입처마다 이름과 설명을 적는다', () => {
    expect(sourceTitle(undefined)).toBe('')
    expect(sourceTitle([opening])).toMatch(/^이전 재고\n조회 기간이 시작되기 전부터/)
    expect(sourceTitle([{ kind: 'ADJUSTED', vendor: null, quantity: 1 }])).toMatch(/^재고 조정\n재고 수량을 고쳐서/)
    expect(sourceTitle([vendor('가상사')])).toMatch(/^가상사\n조회 기간 안에 이 거래처에서/)
    expect(sourceTitle([vendor(null)])).toMatch(/^거래처 미상\n.*입고 서류에 거래처가 없습니다/)
  })

  it('재고 없음은 모자란 수량과 확인할 일을 적는다', () => {
    const title = sourceTitle([opening, none])
    expect(title).toContain('이전 재고(2)\n')
    expect(title).toContain('\n\n재고 없음(1)\n조회 기간이 끝날 때까지 기록된 재고보다 1만큼 더')
    expect(title).toContain('확인할 일')
  })

  it('거래처가 여럿이면 설명은 한 번만 적는다', () => {
    const title = sourceTitle([vendor('가상사'), vendor('나상사')])
    expect(title).toMatch(/^가상사\(3\), 나상사\(3\)\n/)
    expect(title.split('\n')).toHaveLength(2)
  })
})

it('정비일지 날짜', () => {
  expect(formatJournalDate('2026-11-02')).toBe('2026년 11월 2일 월요일')
})

it('내려받기는 고른 하루 또는 고른 차량만 담는다', () => {
  const data = settlementData({ documents: [out(1, '2026-12-01', '70자1'), out(2, '2026-12-01', '70자2'), out(3, '2026-12-02', '70자1')] })
  const days = buildJournal(data, [detail(1, '가정비'), detail(2, '나정비'), detail(3, '가정비')], undefined, undefined)

  const day = journalDayCsv(days[0])
  expect(day).toContain('2026년 12월 1일 화요일')
  expect(day).toContain('DOC-1')
  expect(day).toContain('DOC-2')
  expect(day).not.toContain('DOC-3')

  const all = journalAllCsv(days).split('\r\n')
  expect(all.slice(1, 4).map((l) => l.split(',').slice(0, 2).join())).toEqual(['2026-12-01,70자1', '2026-12-01,70자2', '2026-12-02,70자1'])
  expect(all).toContain('2026-12-02,1,가정비,')

  const vehicle = vehicleJournalCsv(journalForVehicle(days, '70자1'), '70자1', '전기버스', '2026년 12월')
  expect(vehicle).toContain('DOC-1')
  expect(vehicle).toContain('DOC-3')
  expect(vehicle).not.toContain('DOC-2')
})

it('쪽을 나눴다가 다시 묶어도 날짜·차량이 섞이지 않고, 걸친 차량은 두 쪽에 모두 나온다', () => {
  const line = (key: string) => ({ key }) as JournalLine
  const vehicle = (plateNo: string, keys: string[]) => ({ plateNo, lines: keys.map(line) }) as JournalVehicle
  const days = [
    { day: '2026-12-01', vehicles: [vehicle('가', ['1', '2']), vehicle('나', [])] },
    { day: '2026-12-02', vehicles: [vehicle('나', ['3'])] },
  ] as JournalDay[]
  const entries = journalEntries(days)
  expect(entries).toHaveLength(4)
  const shape = (from: number, to?: number) =>
    groupJournalEntries(entries.slice(from, to)).map((d) => [
      d.day.day,
      ...d.vehicles.map((v) => `${v.plateNo}:${v.lines.map((l) => l.key).join()}`),
    ])
  expect(shape(0)).toEqual([['2026-12-01', '가:1,2', '나:'], ['2026-12-02', '나:3']])
  expect(shape(0, 1)).toEqual([['2026-12-01', '가:1']])
  expect(shape(1)).toEqual([['2026-12-01', '가:2', '나:'], ['2026-12-02', '나:3']])
})
