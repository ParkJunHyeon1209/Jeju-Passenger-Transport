import { vatOf, withVat as addVat } from '@/lib/money'
import type { DocumentDetail, SettlementAdjustment, SettlementData } from '@/types/domain'

/**
 * 입출고 대장(현장 엑셀 "부품입출고 통합관리대장" 양식).
 * 줄은 세 가지: 승인된 입고 서류의 품목 한 줄, 기간 전부터 있던 재고(이전 재고), 재고를 늘린 조정(재고 조정).
 * 그 기간의 출고를 먼저 들어온 것부터 차감(선입선출)해서 줄마다 출고량·재고량·사용 차량·사용일자를 붙임.
 * - 재고량 = 이월 + 입고량 − 출고량 + 조정
 * - 이전 재고(결산의 startQty)를 기간 안 입고보다 먼저 씀. 기간 안에 쓰거나 조정한 부품만 줄을 넣음. 단가를 몰라 금액은 비움
 *   시작 재고가 음수면 이월도 음수로 적고, 늘린 조정이 이 모자란 수량부터 메움
 * - 줄인 재고 조정은 출고처럼 먼저 들어온 것부터 빼고 "조정" 칸에 따로 적음(출고량·차량·사용일자는 그대로)
 * - 늘린 재고 조정은 업체명 "재고 조정"인 줄로 넣음. 산 것이 아니라 입고량은 0, 단가를 몰라 금액은 비움. 그 뒤 출고는 이 줄에서도 차감
 *   재고 없이 먼저 나간 출고가 기간 안에 있으면 이 줄에 이어 붙임
 * - 품명은 별칭으로 이어진 부품의 이름. 서류에 다르게 적혔으면 서류 이름을 따로 남김
 * - 표준 품명으로 묶어 품명 순서로 적고, 그 안에서는 날짜 순서. 묶음마다 품명과 합계를 적은 제목 줄을 둠
 * - 같은 날이면 출고를 먼저, 조정을 나중에 반영
 * - 부품 아님(운반비·공임) 줄은 결산 금액처럼 뺌
 * - 표준코드가 없는 줄은 출고와 연결할 수 없어서 입고만 적음
 */

export interface LedgerUse {
  /** 출고 서류 */
  documentId: number
  docNo: string
  plateNo: string
  day: string
  quantity: number
}

export interface LedgerRow {
  /** 화면 key: 문서 id-줄 번호, 조정 줄은 adj-조정 id, 이전 재고 줄은 open-표준코드 */
  key: string
  seq: number
  /** 이전 재고·조정 줄은 서류가 없어 null */
  documentId: number | null
  docNo: string
  /** 이전 재고 줄은 빈 글자(기간 전) */
  day: string
  vendorName: string
  partNo: string
  /** 이어진 부품의 이름. 표준코드가 없으면 서류에 적힌 품명 */
  name: string
  /** 서류에 적힌 품명이 name과 다를 때만 */
  rawName: string | null
  partCode: string | null
  /** 서류에 적힌 단가(SET로 적힌 줄은 낱개로 나눈 값). 단가·금액은 이전 재고·조정 줄이면 null */
  inputPrice: number | null
  /** 영수증·부가세 포함 거래처처럼 적힌 단가에 부가세가 들어 있으면 true */
  vatIncluded: boolean | null
  supplyPrice: number | null
  vatPrice: number | null
  priceWithVat: number | null
  /** 기간 시작 때 있던 수량. 이전 재고 줄에만 있음 */
  carriedQty: number
  inQty: number
  outQty: number
  /** 이 줄에 반영한 재고 조정(뺐으면 음수) */
  adjustedQty: number
  /** 이월 + 입고량 − 출고량 + 조정 */
  stockQty: number
  inAmount: number | null
  stockAmount: number | null
  uses: LedgerUse[]
}

export interface LedgerResult {
  rows: LedgerRow[]
  adjustments: SettlementAdjustment[]
  /** 재고보다 많이 나가 어느 입고에도 붙이지 못한 출고 수량 */
  unmatchedQty: number
  /** 표준코드가 없어 출고와 잇지 못한 입고 줄 수 */
  uncodedRows: number
  /** 출고 품목(문서 id-줄 번호)이 어느 입고에서 나갔는지. 정비일지의 구입처 */
  outSources: Map<string, OutSource[]>
}

/** 출고 한 줄이 나간 곳: 입고 거래처, 기간 시작 재고(OPENING), 조정으로 늘린 재고(ADJUSTED), 재고 없음(NONE) */
export interface OutSource {
  vendor: string | null
  kind: 'VENDOR' | 'OPENING' | 'ADJUSTED' | 'NONE'
  quantity: number
}

export const outItemKey = (documentId: number, lineNo: number) => `${documentId}-${lineNo}`

/** 적힌 단가 → 공급가·부가세·포함 단가. 부가세 별도는 10% 원 미만 버림, 포함(영수증)은 적힌 값에서 공급가를 반올림해 나눔 */
export function splitPrice(price: number, vatIncluded: boolean) {
  if (vatIncluded) {
    const supply = Math.round(price / 1.1)
    return { supply, vat: price - supply, withVat: price }
  }
  const vat = vatOf(price)
  return { supply: price, vat, withVat: price + vat }
}

interface Lot {
  row: LedgerRow
  kind: OutSource['kind']
  left: number
}

/** 재고보다 더 빠진 수량. attach: 그 출고를 늘린 조정 줄에 이어 붙임. 없으면 이전 재고 줄에서 메움 */
interface Shortage {
  left: number
  attach?: (row: LedgerRow, quantity: number) => void
}

/** 서류가 없는 줄(이전 재고·재고 조정). 산 단가를 몰라 금액은 비움 */
function unpricedRow(row: Pick<LedgerRow, 'key' | 'day' | 'vendorName' | 'name' | 'partCode'> & { carriedQty?: number }): LedgerRow {
  return {
    seq: 0,
    documentId: null,
    docNo: '',
    partNo: '',
    rawName: null,
    inputPrice: null,
    vatIncluded: null,
    supplyPrice: null,
    vatPrice: null,
    priceWithVat: null,
    carriedQty: 0,
    inQty: 0,
    outQty: 0,
    adjustedQty: 0,
    stockQty: 0,
    inAmount: null,
    stockAmount: null,
    uses: [],
    ...row,
  }
}

/** 수량은 소수 둘째 자리까지. 더하고 뺄 때 생기는 0.30000000000000004 같은 꼬리를 없앰 */
const round2 = (n: number) => Math.round(n * 100) / 100

export function buildLedger(data: SettlementData, details: DocumentDetail[]): LedgerResult {
  const byId = new Map(details.map((d) => [d.id, d]))
  const order = (a: { day: string; id: number }, b: { day: string; id: number }) =>
    a.day.localeCompare(b.day) || a.id - b.id

  const settled = [...data.documents].sort(order)
  const partNames = new Map(data.rows.map((r) => [r.partCode, r.partName]))
  const rows: LedgerRow[] = []
  let uncodedRows = 0

  for (const doc of settled) {
    if (doc.direction !== 'IN') continue
    const detail = byId.get(doc.id)
    if (!detail) continue
    for (const item of [...detail.items].sort((a, b) => a.lineNo - b.lineNo)) {
      if (item.notPart || !item.quantity) continue
      const price = item.unitPrice ?? 0
      const { supply, vat, withVat } = splitPrice(price, detail.vatIncluded)
      if (!item.partCode) uncodedRows += 1
      const rawName = item.rawName || item.partName || ''
      const name = (item.partCode && (partNames.get(item.partCode) ?? item.partName)) || rawName
      rows.push({
        key: `${doc.id}-${item.lineNo}`,
        seq: rows.length + 1,
        documentId: doc.id,
        docNo: doc.docNo,
        day: doc.day,
        vendorName: doc.vendorName ?? detail.rawVendor ?? '',
        partNo: item.rawPartNo ?? '',
        name,
        rawName: rawName === name ? null : rawName,
        partCode: item.partCode,
        inputPrice: price,
        vatIncluded: detail.vatIncluded,
        supplyPrice: supply,
        vatPrice: vat,
        priceWithVat: withVat,
        carriedQty: 0,
        inQty: item.quantity,
        outQty: 0,
        adjustedQty: 0,
        stockQty: item.quantity,
        // 단가를 다시 곱하면 SET 줄에서 끝자리가 어긋나므로 줄 금액을 씀(330,000원이 330,000.02원이 됨)
        inAmount: detail.vatIncluded ? (item.amount ?? 0) : addVat(item.amount ?? 0),
        stockAmount: 0,
        uses: [],
      })
    }
  }

  // 표준코드별 재고 줄: 이전 재고 → 기간 안 입고 순서
  const lots = new Map<string, Lot[]>()
  const openings = new Map<string, LedgerRow>()
  const openingRow = (code: string, name: string, carriedQty = 0) => {
    const row = openings.get(code) ?? unpricedRow({ key: `open-${code}`, day: '', vendorName: '이전 재고', name, partCode: code, carriedQty })
    openings.set(code, row)
    return row
  }
  for (const r of data.rows) {
    const row = openingRow(r.partCode, r.partName, r.startQty)
    if (r.startQty > 0) lots.set(r.partCode, [{ row, kind: 'OPENING', left: r.startQty }])
  }
  for (const row of rows) {
    if (!row.partCode) continue
    const list = lots.get(row.partCode) ?? []
    list.push({ row, kind: 'VENDOR', left: row.inQty })
    lots.set(row.partCode, list)
  }

  /** 표준코드별로 재고보다 더 나간 수량(먼저 모자란 순서). 늘린 조정은 이 수량을 먼저 메움 */
  const shortages = new Map<string, Shortage[]>()
  const addShortage = (code: string, left: number, attach?: Shortage['attach']) => {
    if (left > 0) shortages.set(code, [...(shortages.get(code) ?? []), { left, attach }])
  }
  for (const r of data.rows) addShortage(r.partCode, -r.startQty)
  /** 먼저 들어온 것부터 뺌. 다 빼지 못한 수량을 돌려줌 */
  const takeFrom = (code: string, quantity: number, onTake: (lot: Lot, take: number) => void) => {
    let need = quantity
    for (const lot of lots.get(code) ?? []) {
      if (need <= 0) break
      if (lot.left <= 0) continue
      const take = Math.min(lot.left, need)
      lot.left = round2(lot.left - take)
      need = round2(need - take)
      onTake(lot, take)
    }
    return need
  }

  const { adjustments } = data
  const applyAdjustment = (a: SettlementAdjustment) => {
    const opening = openingRow(a.partCode, a.partName)
    if (a.quantity < 0) {
      const need = takeFrom(a.partCode, -a.quantity, ({ row }, take) => {
        row.adjustedQty = round2(row.adjustedQty - take)
      })
      if (need > 0) opening.adjustedQty = round2(opening.adjustedQty - need)
      addShortage(a.partCode, need)
      return
    }
    const row = unpricedRow({ key: `adj-${a.id}`, day: a.day, vendorName: '재고 조정', name: a.partName, partCode: a.partCode })
    let left = a.quantity
    for (const short of shortages.get(a.partCode) ?? []) {
      const take = Math.min(short.left, left)
      if (take <= 0) continue
      short.left = round2(short.left - take)
      left = round2(left - take)
      const target = short.attach ? row : opening
      short.attach?.(row, take)
      target.adjustedQty = round2(target.adjustedQty + take)
    }
    row.adjustedQty = round2(row.adjustedQty + left)
    if (row.adjustedQty <= 0) return
    rows.push(row)
    // 조정한 날보다 늦게 들어온 입고보다 먼저 쓰게 끼워 넣음
    const list = lots.get(a.partCode) ?? []
    const later = list.findIndex((lot) => lot.row.day > a.day)
    list.splice(later < 0 ? list.length : later, 0, { row, kind: 'ADJUSTED', left })
    lots.set(a.partCode, list)
  }

  let nextAdjustment = 0
  /** 그날보다 먼저 한 조정을 반영 */
  const applyAdjustmentsBefore = (day: string | null) => {
    while (nextAdjustment < adjustments.length && (day == null || adjustments[nextAdjustment].day < day))
      applyAdjustment(adjustments[nextAdjustment++])
  }

  let unmatchedQty = 0
  const outSources = new Map<string, OutSource[]>()
  for (const doc of settled) {
    if (doc.direction !== 'OUT') continue
    applyAdjustmentsBefore(doc.day)
    const detail = byId.get(doc.id)
    if (!detail) continue
    const plateNo = doc.plateNo ?? detail.rawPlate ?? '-'
    for (const item of [...detail.items].sort((a, b) => a.lineNo - b.lineNo)) {
      if (item.notPart || !item.quantity || !item.partCode) continue
      const sources: OutSource[] = []
      const addSource = (kind: OutSource['kind'], vendor: string | null, quantity: number) => {
        const same = sources.find((x) => x.kind === kind && x.vendor === vendor)
        if (same) same.quantity = round2(same.quantity + quantity)
        else sources.push({ kind, vendor, quantity })
      }
      const use = (row: LedgerRow, quantity: number) => {
        row.outQty = round2(row.outQty + quantity)
        const last = row.uses.at(-1)
        if (last?.documentId === doc.id) last.quantity = round2(last.quantity + quantity)
        else row.uses.push({ documentId: doc.id, docNo: doc.docNo, plateNo, day: doc.day, quantity })
      }
      outSources.set(outItemKey(doc.id, item.lineNo), sources)
      const need = takeFrom(item.partCode, item.quantity, (lot, take) => {
        addSource(lot.kind, lot.kind === 'VENDOR' ? lot.row.vendorName || null : null, take)
        use(lot.row, take)
      })
      if (need <= 0) continue
      unmatchedQty = round2(unmatchedQty + need)
      addSource('NONE', null, need)
      addShortage(item.partCode, need, (row, quantity) => {
        use(row, quantity)
        unmatchedQty = round2(unmatchedQty - quantity)
        const none = sources.findIndex((x) => x.kind === 'NONE')
        sources[none].quantity = round2(sources[none].quantity - quantity)
        if (sources[none].quantity <= 0) sources.splice(none, 1)
        addSource('ADJUSTED', null, quantity)
      })
    }
  }

  applyAdjustmentsBefore(null)

  // 이전 재고 줄은 그 기간에 쓰거나 조정한 부품만. 시작 재고가 음수면 입고만 있어도 넣어 재고량 합이 맞게 함
  const moved = new Set(data.rows.filter((r) => r.inQty || r.outQty || r.adjustedQty).map((r) => r.partCode))
  for (const [code, row] of openings)
    if (row.outQty || row.adjustedQty || (row.carriedQty < 0 && moved.has(code))) rows.push(row)

  // 표준 품명 순서로 묶고(표준코드 없는 입고는 맨 뒤) 그 안에서는 날짜 순서.
  // 이전 재고가 맨 앞이고, 같은 날이면 입고 먼저, 조정 나중(정렬은 같은 값의 순서를 지킴)
  rows.sort(
    (a, b) =>
      Number(!a.partCode) - Number(!b.partCode) ||
      a.name.localeCompare(b.name, 'ko', { numeric: true }) ||
      a.day.localeCompare(b.day),
  )
  rows.forEach((row, i) => {
    row.seq = i + 1
    row.stockQty = round2(row.carriedQty + row.inQty - row.outQty + row.adjustedQty)
    // 남은 수량만큼의 입고 금액(원 단위)
    if (row.inAmount != null) row.stockAmount = Math.round((row.inAmount * row.stockQty) / row.inQty)
  })
  return { rows, adjustments, unmatchedQty, uncodedRows, outSources }
}

/** 줄 합계. 단가를 모르는 줄은 금액에서 빠지고, 모두 모르면 금액은 null */
export function ledgerTotals(rows: LedgerRow[]) {
  const unpriced = rows.length > 0 && rows.every((r) => r.priceWithVat == null)
  const sum = (value: (r: LedgerRow) => number | null) => round2(rows.reduce((s, r) => s + (value(r) ?? 0), 0))
  return {
    carriedQty: sum((r) => r.carriedQty),
    inQty: sum((r) => r.inQty),
    outQty: sum((r) => r.outQty),
    adjustedQty: sum((r) => r.adjustedQty),
    stockQty: sum((r) => r.stockQty),
    inAmount: unpriced ? null : sum((r) => r.inAmount),
    stockAmount: unpriced ? null : sum((r) => r.stockAmount),
  }
}

/** 표준 품명이 같은 줄 묶음 */
export interface LedgerGroup {
  key: string
  name: string
  /** 표준코드. 없으면 빈 글자 */
  codes: string
  rows: LedgerRow[]
  total: ReturnType<typeof ledgerTotals>
}

/** 표준 품명이 같은 줄끼리 묶음(rows는 이미 품명 순서). 표준코드 없는 입고는 어느 부품인지 몰라 한 줄씩 따로 */
export function groupLedgerRows(rows: LedgerRow[]): LedgerGroup[] {
  const groups: LedgerRow[][] = []
  for (const row of rows) {
    const last = groups.at(-1)
    if (last && row.partCode && last[0].partCode && last[0].name === row.name) last.push(row)
    else groups.push([row])
  }
  return groups.map((list) => ({
    key: list[0].key,
    name: list[0].name,
    codes: [...new Set(list.map((r) => r.partCode ?? ''))].join(', '),
    rows: list,
    total: ledgerTotals(list),
  }))
}

/** 현장 대장처럼 차량번호 끝 4자리(제주70자3147 → 3147). 숫자 4자리가 없으면 그대로 */
export function shortPlate(plateNo: string) {
  return plateNo.match(/\d{4}$/)?.[0] ?? plateNo
}

/** 사용 차량: 한 대면 차량번호, 여러 대면 "번호(수량), 번호(수량)". short면 끝 4자리 */
export function formatPlates(uses: LedgerUse[], short = false) {
  const byPlate = new Map<string, number>()
  for (const u of uses) {
    const plate = short ? shortPlate(u.plateNo) : u.plateNo
    byPlate.set(plate, (byPlate.get(plate) ?? 0) + u.quantity)
  }
  if (byPlate.size <= 1) return [...byPlate.keys()].join('')
  return [...byPlate.entries()].map(([plate, qty]) => `${plate}(${qty})`).join(', ')
}

/** 사용일자: 11/30처럼 월/일, 겹치는 날은 한 번 */
export function formatUseDays(uses: LedgerUse[]) {
  const days = [...new Set(uses.map((u) => u.day))].sort()
  return days.map((d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`).join(', ')
}

/** 이 줄에서 나간 출고 서류. 먼저 나간 순서, 같은 서류는 한 번 */
export function outDocuments(uses: LedgerUse[]) {
  const byId = new Map(uses.map((u) => [u.documentId, { id: u.documentId, docNo: u.docNo }]))
  return [...byId.values()]
}

/** 입고일자. 이전 재고 줄은 들어온 날을 몰라 "기간 전" */
export const formatInDay = (row: LedgerRow) => row.day || '기간 전'

/** 적힌 단가의 부가세 구분. 단가가 없는 줄은 빈 글자 */
export function formatVatKind(row: LedgerRow) {
  if (row.vatIncluded == null) return ''
  return row.vatIncluded ? '부가세 포함' : '부가세 별도'
}

/** 수식으로 실행되지 않게 =,+,-,@로 시작하는 글자 앞에 '를 붙임(숫자는 그대로) */
export function csvCell(value: string | number | null) {
  if (value == null) return ''
  if (typeof value === 'number') return String(value)
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** 엑셀에서 한글이 깨지지 않게 BOM을 붙인 CSV */
export const toCsv = (lines: (string | number | null)[][]) =>
  `\uFEFF${lines.map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`

/** 대장 화면에서 보는 열 묶음 */
export type LedgerView = 'qty' | 'price' | 'use'

export const LEDGER_VIEW_LABEL: Record<LedgerView, string> = { qty: '수량', price: '금액', use: '사용처' }

/** 대장 화면에서 고른 조건. 화면과 내려받기가 같이 씀 */
export interface LedgerFilter {
  view: LedgerView
  query: string
  /** 재고 남은 것만 */
  stockOnly: boolean
}

export const LEDGER_FILTER: LedgerFilter = { view: 'qty', query: '', stockOnly: false }

/** 찾기·거르기에 맞는 줄만 */
export function filterLedgerRows(all: LedgerRow[], { query, stockOnly }: LedgerFilter) {
  const q = query.trim().toLowerCase()
  const has = (values: (string | null)[]) => values.some((v) => v?.toLowerCase().includes(q))
  // 서류 이름(별칭)으로 찾아도 이어진 부품의 줄이 모두 나오게 함
  const codes = new Set(all.filter((r) => has([r.name, r.rawName])).map((r) => r.partCode))
  return all.filter(
    (r) =>
      (!stockOnly || r.stockQty > 0) &&
      ((r.partCode && codes.has(r.partCode)) ||
        has([r.vendorName, r.partNo, r.name, r.partCode, formatPlates(r.uses), r.docNo, ...r.uses.map((u) => u.docNo)])),
  )
}

/** 보이는 줄만 남긴 묶음. 부품 합계는 찾기·거르기와 상관없이 그 기간 전체로 셈 */
export function visibleLedgerGroups(all: LedgerRow[], rows: LedgerRow[]) {
  const visible = new Set(rows)
  return groupLedgerRows(all)
    .map((g) => ({ ...g, rows: g.rows.filter((r) => visible.has(r)) }))
    .filter((g) => g.rows.length > 0)
}

/** 내려받기·인쇄에 쓰는 열(글자와 숫자만) */
interface PlainColumn {
  label: string
  cell: (r: LedgerRow) => string | number | null
  /** 합계 줄에 적을 값 */
  total?: keyof ReturnType<typeof ledgerTotals>
}

/** 화면의 수량·금액·사용처 보기를 한 표로 합친 열. 화면에서 한 칸에 겹쳐 적은 값은 열을 나눔 */
const LEDGER_COLUMNS: PlainColumn[] = [
  { label: '이월', cell: (r) => r.carriedQty, total: 'carriedQty' },
  { label: '입고량', cell: (r) => r.inQty, total: 'inQty' },
  { label: '출고량', cell: (r) => r.outQty, total: 'outQty' },
  { label: '조정', cell: (r) => r.adjustedQty, total: 'adjustedQty' },
  { label: '재고량', cell: (r) => r.stockQty, total: 'stockQty' },
  { label: '적힌 단가(원)', cell: (r) => r.inputPrice },
  { label: '구분', cell: formatVatKind },
  { label: '공급가(원)', cell: (r) => r.supplyPrice },
  { label: '부가세(원)', cell: (r) => r.vatPrice },
  { label: '포함 단가(원)', cell: (r) => r.priceWithVat },
  { label: '입고액(원)', cell: (r) => r.inAmount, total: 'inAmount' },
  { label: '재고액(원)', cell: (r) => r.stockAmount, total: 'stockAmount' },
  { label: '차량번호', cell: (r) => formatPlates(r.uses) },
  { label: '사용일자', cell: (r) => formatUseDays(r.uses) },
  { label: '입고 문서', cell: (r) => r.docNo },
  {
    label: '출고 문서',
    cell: (r) =>
      outDocuments(r.uses)
        .map((d) => d.docNo)
        .join(', '),
  },
]

/** 인쇄는 폭이 좁아 차량번호를 끝 4자리만 적음 */
export const LEDGER_PRINT_COLUMNS = LEDGER_COLUMNS.map((c) =>
  c.label === '차량번호' ? { ...c, cell: (r: LedgerRow) => formatPlates(r.uses, true) } : c,
)

/** 화면에 보이는 줄만 담은 CSV. 열은 고른 보기와 상관없이 모두. 재고 조정이 있으면 대장 아래에 한 줄 띄우고 내역을 붙임 */
export function ledgerCsv({ rows: all, adjustments }: LedgerResult, filter: LedgerFilter) {
  const rows = filterLedgerRows(all, filter)
  const columns = LEDGER_COLUMNS
  const totals = (t: ReturnType<typeof ledgerTotals>) => columns.map((c) => (c.total ? t[c.total] : ''))
  const lines: (string | number | null)[][] = []
  if (rows.length > 0) {
    lines.push(['순번', '입고일자', '업체명', '품번', '품명', '서류 품명', '표준코드', ...columns.map((c) => c.label)])
    for (const g of visibleLedgerGroups(all, rows)) {
      lines.push(['', '부품 합계', '', '', g.name, '', g.codes, ...totals(g.total)])
      for (const r of g.rows)
        lines.push([r.seq, formatInDay(r), r.vendorName, r.partNo, r.name, r.rawName, r.partCode, ...columns.map((c) => c.cell(r))])
    }
    const label = rows.length === all.length ? '합계' : '찾은 결과 합계'
    lines.push(['', label, '', '', '', '', '', ...totals(ledgerTotals(rows))])
  }
  if (adjustments.length > 0) {
    if (lines.length > 0) lines.push([])
    lines.push(['재고 조정 내역'], ['조정일', '표준코드', '품명', '조정 수량', '사유', '고친 사람'])
    for (const a of adjustments) lines.push([a.day, a.partCode, a.partName, a.quantity, a.reason, a.adjustedBy])
  }
  return toCsv(lines)
}
