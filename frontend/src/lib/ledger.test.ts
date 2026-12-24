import { describe, expect, it } from 'vitest'
import { adjustment, documentDetail, documentItem, settlementData, settlementDocument, settlementRow } from '@/test/fixtures'
import type { SettlementAdjustment } from '@/types/domain'
import { buildLedger, csvCell, formatPlates, formatUseDays, groupLedgerRows, LEDGER_FILTER, ledgerCsv, type LedgerFilter, ledgerTotals, splitPrice } from './ledger'

interface Doc {
  id: number
  direction: 'IN' | 'OUT'
  day: string
  quantity: number
  /** 입고는 거래처, 출고는 차량번호 */
  who: string
  price?: number
}

/** 부품 하나(P-001)의 입출고만으로 대장을 만듦 */
function ledger(docs: Doc[], startQty = 0, adjustments: SettlementAdjustment[] = []) {
  const sum = (direction: Doc['direction']) => docs.filter((d) => d.direction === direction).reduce((s, d) => s + d.quantity, 0)
  return buildLedger(
    settlementData({
      rows: [settlementRow({ startQty, inQty: sum('IN'), outQty: sum('OUT') })],
      documents: docs.map(({ id, direction, day, who }) =>
        settlementDocument({ id, docNo: `DOC-${id}`, direction, day, [direction === 'IN' ? 'vendorName' : 'plateNo']: who }),
      ),
      adjustments,
    }),
    docs.map(({ id, direction, quantity, price = 1000 }) =>
      documentDetail({ id, direction, items: [documentItem({ quantity, unitPrice: price })] }),
    ),
  )
}

const row = (result: ReturnType<typeof ledger>, key: string) => result.rows.find((r) => r.key === key)

describe('splitPrice', () => {
  it('부가세 별도면 10%를 더하고, 포함이면 적힌 값을 나눈다', () => {
    expect(splitPrice(12_000, false)).toEqual({ supply: 12_000, vat: 1_200, withVat: 13_200 })
    expect(splitPrice(13_200, true)).toEqual({ supply: 12_000, vat: 1_200, withVat: 13_200 })
  })
})

describe('buildLedger', () => {
  it('먼저 들어온 입고부터 뺀다(선입선출)', () => {
    const result = ledger([
      { id: 1, direction: 'IN', day: '2026-12-01', quantity: 5, who: '가상사' },
      { id: 2, direction: 'IN', day: '2026-12-02', quantity: 5, who: '나상사' },
      { id: 3, direction: 'OUT', day: '2026-12-03', quantity: 7, who: '제주70자1234' },
    ])
    expect(row(result, '1-1')).toMatchObject({ outQty: 5, stockQty: 0, stockAmount: 0 })
    expect(row(result, '2-1')).toMatchObject({ outQty: 2, stockQty: 3, inAmount: 5_500, stockAmount: 3_300 })
    expect(result.outSources.get('3-1')).toEqual([
      { kind: 'VENDOR', vendor: '가상사', quantity: 5 },
      { kind: 'VENDOR', vendor: '나상사', quantity: 2 },
    ])
    expect(result.unmatchedQty).toBe(0)
  })

  it('SET로 산 줄의 금액은 단가를 다시 곱하지 않고 줄 금액으로 계산한다', () => {
    const settled = settlementData({ rows: [settlementRow({ inQty: 7 })], documents: [settlementDocument({ id: 1 })] })
    const item = documentItem({ quantity: 7, unitPrice: 47_142.86, amount: 330_000, unit: 'SET', unitsPerSet: 7 })
    const amounts = (vatIncluded: boolean) =>
      buildLedger(settled, [documentDetail({ id: 1, vatIncluded, items: [item] })]).rows.map((r) => [r.inAmount, r.stockAmount])
    expect(amounts(false)).toEqual([[363_000, 363_000]])
    expect(amounts(true)).toEqual([[330_000, 330_000]])
  })

  it('이전 재고를 기간 안 입고보다 먼저 쓰고, 금액은 비운다', () => {
    const result = ledger(
      [
        { id: 1, direction: 'IN', day: '2026-12-01', quantity: 5, who: '가상사' },
        { id: 2, direction: 'OUT', day: '2026-12-02', quantity: 4, who: '제주70자1234' },
      ],
      3,
    )
    expect(row(result, 'open-P-001')).toMatchObject({ carriedQty: 3, outQty: 3, stockQty: 0, stockAmount: null })
    expect(row(result, '1-1')).toMatchObject({ outQty: 1, stockQty: 4 })
  })

  it('쓰지 않은 이전 재고는 줄을 넣지 않는다', () => {
    expect(ledger([], 3).rows).toEqual([])
  })

  it('재고보다 많이 나간 수량은 재고 없음으로 남긴다', () => {
    const result = ledger([
      { id: 1, direction: 'IN', day: '2026-12-01', quantity: 2, who: '가상사' },
      { id: 2, direction: 'OUT', day: '2026-12-02', quantity: 5, who: '제주70자1234' },
    ])
    expect(result.unmatchedQty).toBe(3)
    expect(result.outSources.get('2-1')).toContainEqual({ kind: 'NONE', vendor: null, quantity: 3 })
  })

  it('나중에 늘린 조정이 먼저 모자랐던 출고를 메운다', () => {
    const result = ledger(
      [{ id: 1, direction: 'OUT', day: '2026-12-01', quantity: 3, who: '제주70자1234' }],
      0,
      [adjustment({ id: 9, day: '2026-12-05', quantity: 5 })],
    )
    expect(row(result, 'adj-9')).toMatchObject({ inQty: 0, outQty: 3, adjustedQty: 5, stockQty: 2, inAmount: null })
    expect(result.unmatchedQty).toBe(0)
    expect(result.outSources.get('1-1')).toEqual([{ kind: 'ADJUSTED', vendor: null, quantity: 3 }])
  })

  it('줄인 조정은 출고량이 아니라 조정 칸에 적는다', () => {
    const result = ledger(
      [{ id: 1, direction: 'IN', day: '2026-12-01', quantity: 5, who: '가상사' }],
      0,
      [adjustment({ day: '2026-12-02', quantity: -2 })],
    )
    expect(row(result, '1-1')).toMatchObject({ outQty: 0, adjustedQty: -2, stockQty: 3, uses: [] })
  })

  it('이월·입고·출고·조정이 섞여도 재고량 합이 맞는다', () => {
    const result = ledger(
      [
        { id: 1, direction: 'IN', day: '2026-12-01', quantity: 1.1, who: '가상사' },
        { id: 2, direction: 'OUT', day: '2026-12-02', quantity: 6.3, who: '제주70자1234' },
        { id: 3, direction: 'IN', day: '2026-12-04', quantity: 4, who: '나상사' },
      ],
      -2,
      [adjustment({ id: 1, day: '2026-12-03', quantity: 10 }), adjustment({ id: 2, day: '2026-12-05', quantity: -1 })],
    )
    // -2 + 5.1 - 6.3 + 9
    expect(ledgerTotals(result.rows).stockQty).toBe(5.8)
  })

  it('부품 아님 줄은 빼고, 표준코드가 없는 입고는 맨 뒤에 따로 둔다', () => {
    const result = buildLedger(
      settlementData({ rows: [settlementRow({ inQty: 1 })], documents: [settlementDocument()] }),
      [
        documentDetail({
          items: [
            documentItem({ lineNo: 1, partCode: null, partName: null, rawName: '가나다' }),
            documentItem({ lineNo: 2, notPart: true, rawName: '운반비' }),
            documentItem({ lineNo: 3, rawName: '오일(서류)' }),
          ],
        }),
      ],
    )
    expect(result.rows.map((r) => [r.seq, r.name, r.rawName])).toEqual([
      [1, '엔진오일', '오일(서류)'],
      [2, '가나다', null],
    ])
    expect(result.uncodedRows).toBe(1)
    expect(groupLedgerRows(result.rows)).toHaveLength(2)
  })
})

describe('표시', () => {
  const uses = [
    { documentId: 1, docNo: 'A', plateNo: '제주70자1234', day: '2026-12-02', quantity: 2 },
    { documentId: 2, docNo: 'B', plateNo: '제주70자5678', day: '2026-12-01', quantity: 1 },
    { documentId: 3, docNo: 'C', plateNo: '제주70자1234', day: '2026-12-02', quantity: 1 },
  ]

  it('차량이 여러 대면 수량을 붙이고, 한 대면 번호만 쓴다', () => {
    expect(formatPlates(uses, true)).toBe('1234(3), 5678(1)')
    expect(formatPlates(uses.slice(0, 1))).toBe('제주70자1234')
  })

  it('사용일자는 순서대로, 겹치면 한 번만', () => {
    expect(formatUseDays(uses)).toBe('12/1, 12/2')
  })
})

describe('CSV', () => {
  it('수식으로 실행될 글자를 막고 쉼표·따옴표를 감싼다', () => {
    expect(csvCell('=1+1')).toBe("'=1+1")
    expect(csvCell('@cmd')).toBe("'@cmd")
    expect(csvCell(-3)).toBe('-3')
    expect(csvCell('가, "나"')).toBe('"가, ""나"""')
    expect(csvCell(null)).toBe('')
  })

  it('모든 줄의 칸 수가 제목과 같다', () => {
    const result = ledger([
      { id: 1, direction: 'IN', day: '2026-12-01', quantity: 5, who: '가상사' },
      { id: 2, direction: 'OUT', day: '2026-12-02', quantity: 5, who: '70자1' },
      { id: 3, direction: 'IN', day: '2026-12-03', quantity: 2, who: '나상사' },
    ])
    const lines = (filter: Partial<LedgerFilter>) =>
      ledgerCsv(result, { ...LEDGER_FILTER, ...filter }).trimEnd().split('\r\n')

    const all = lines({})
    expect(all).toHaveLength(5)
    expect(new Set(all.map((l) => l.split(',').length))).toEqual(new Set([23]))
    // 고른 보기와 상관없이 수량·금액·사용처 열이 모두 있음
    expect(lines({ view: 'price' })).toEqual(all)

    // 부품 합계는 화면처럼 기간 전체, 맨 아래는 보이는 줄만
    const found = lines({ stockOnly: true })
    expect(found).toHaveLength(4)
    expect(found[1]).toMatch(/,0,7,5,0,2,/)
    expect(found[2]).toContain('나상사')
    expect(found[3]).toMatch(/^,찾은 결과 합계,.*,0,2,0,0,2,/)
  })
})
