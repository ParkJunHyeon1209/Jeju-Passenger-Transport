import { vatOf } from '@/lib/money'
import type { DocumentDetail, SettlementData } from '@/types/domain'

/**
 * 입출고 대장(현장 엑셀 "부품입출고 통합관리대장" 양식).
 * 한 줄 = 승인된 입고 서류의 품목 한 줄. 그 기간의 출고를 먼저 들어온 것부터 차감(선입선출)해서
 * 줄마다 출고량·재고량·사용 차량·사용일자를 붙임.
 * - 기간 시작 재고(결산의 startQty)는 기간 안 입고보다 먼저 쓴 것으로 봄 → 기초 재고를 다 쓴 뒤부터 대장 줄에서 차감
 * - 기간 안의 재고 조정은 서류가 없어 대장 줄에 넣지 않음. 다음 기간의 시작 재고에는 들어 있음
 * - 부품 아님(운반비·공임) 줄은 결산 금액처럼 뺌
 * - 표준코드가 없는 줄은 출고와 연결할 수 없어서 입고만 적음
 */

export interface LedgerUse {
  plateNo: string
  day: string
  quantity: number
}

export interface LedgerRow {
  /** 화면 key: 문서 id-줄 번호 */
  key: string
  seq: number
  documentId: number
  docNo: string
  day: string
  vendorName: string
  partNo: string
  /** 서류에 적힌 품명 */
  name: string
  partCode: string | null
  /** 서류에 적힌 단가 */
  inputPrice: number
  /** 영수증처럼 적힌 단가에 부가세가 들어 있으면 true */
  vatIncluded: boolean
  supplyPrice: number
  vatPrice: number
  priceWithVat: number
  inQty: number
  outQty: number
  stockQty: number
  inAmount: number
  stockAmount: number
  uses: LedgerUse[]
}

export interface LedgerResult {
  rows: LedgerRow[]
  /** 기간 시작 재고에서 나간 출고 수량(대장 줄에 붙지 않음) */
  fromOpeningQty: number
  /** 재고보다 많이 나가 어느 입고에도 붙이지 못한 출고 수량 */
  unmatchedQty: number
  /** 표준코드가 없어 출고와 잇지 못한 입고 줄 수 */
  uncodedRows: number
  /** 출고 품목(문서 id-줄 번호)이 어느 입고에서 나갔는지. 정비일지의 구입처 */
  outSources: Map<string, OutSource[]>
}

/** 출고 한 줄이 나간 곳: 입고 거래처, 기간 시작 재고(OPENING), 재고 없음(NONE) */
export interface OutSource {
  vendor: string | null
  kind: 'VENDOR' | 'OPENING' | 'NONE'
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
  row: LedgerRow | null
  left: number
}

export function buildLedger(data: SettlementData, details: DocumentDetail[]): LedgerResult {
  const byId = new Map(details.map((d) => [d.id, d]))
  const order = (a: { day: string; id: number }, b: { day: string; id: number }) =>
    a.day.localeCompare(b.day) || a.id - b.id

  const settled = [...data.documents].sort(order)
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
      rows.push({
        key: `${doc.id}-${item.lineNo}`,
        seq: rows.length + 1,
        documentId: doc.id,
        docNo: doc.docNo,
        day: doc.day,
        vendorName: doc.vendorName ?? detail.rawVendor ?? '',
        partNo: item.rawPartNo ?? '',
        name: item.rawName || item.partName || '',
        partCode: item.partCode,
        inputPrice: price,
        vatIncluded: detail.vatIncluded,
        supplyPrice: supply,
        vatPrice: vat,
        priceWithVat: withVat,
        inQty: item.quantity,
        outQty: 0,
        stockQty: item.quantity,
        inAmount: withVat * item.quantity,
        stockAmount: 0,
        uses: [],
      })
    }
  }

  // 표준코드별 재고 줄: 기초 재고 → 기간 안 입고 순서
  const lots = new Map<string, Lot[]>()
  for (const r of data.rows) if (r.startQty > 0) lots.set(r.partCode, [{ row: null, left: r.startQty }])
  for (const row of rows) {
    if (!row.partCode) continue
    const list = lots.get(row.partCode) ?? []
    list.push({ row, left: row.inQty })
    lots.set(row.partCode, list)
  }

  let fromOpeningQty = 0
  let unmatchedQty = 0
  const outSources = new Map<string, OutSource[]>()
  for (const doc of settled) {
    if (doc.direction !== 'OUT') continue
    const detail = byId.get(doc.id)
    if (!detail) continue
    const plateNo = doc.plateNo ?? detail.rawPlate ?? '-'
    for (const item of [...detail.items].sort((a, b) => a.lineNo - b.lineNo)) {
      if (item.notPart || !item.quantity || !item.partCode) continue
      let need = item.quantity
      const sources: OutSource[] = []
      const addSource = (kind: OutSource['kind'], vendor: string | null, quantity: number) => {
        const same = sources.find((x) => x.kind === kind && x.vendor === vendor)
        if (same) same.quantity += quantity
        else sources.push({ kind, vendor, quantity })
      }
      outSources.set(outItemKey(doc.id, item.lineNo), sources)
      for (const lot of lots.get(item.partCode) ?? []) {
        if (need <= 0) break
        if (lot.left <= 0) continue
        const take = Math.min(lot.left, need)
        lot.left -= take
        need -= take
        if (!lot.row) {
          fromOpeningQty += take
          addSource('OPENING', null, take)
          continue
        }
        addSource('VENDOR', lot.row.vendorName || null, take)
        lot.row.outQty += take
        const last = lot.row.uses.at(-1)
        if (last && last.plateNo === plateNo && last.day === doc.day) last.quantity += take
        else lot.row.uses.push({ plateNo, day: doc.day, quantity: take })
      }
      unmatchedQty += need
      if (need > 0) addSource('NONE', null, need)
    }
  }

  for (const row of rows) {
    row.stockQty = row.inQty - row.outQty
    row.stockAmount = row.priceWithVat * row.stockQty
  }
  return { rows, fromOpeningQty, unmatchedQty, uncodedRows, outSources }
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

const LEDGER_HEADER = [
  '순번',
  '입고일자',
  '업체명',
  '품번',
  '품명',
  '표준코드',
  '적힌 단가(원)',
  '구분',
  '공급가 단가',
  '부가세 단가',
  '부가세 포함 단가',
  '입고량',
  '출고량',
  '재고량',
  '입고액',
  '재고액',
  '차량번호',
  '사용일자',
  '문서번호',
]

/** 수식으로 실행되지 않게 =,+,-,@로 시작하는 글자 앞에 '를 붙임(숫자는 그대로) */
export function csvCell(value: string | number) {
  if (typeof value === 'number') return String(value)
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** 엑셀에서 한글이 깨지지 않게 BOM을 붙인 CSV */
export function ledgerCsv(rows: LedgerRow[]) {
  const lines = [LEDGER_HEADER.map(csvCell).join(',')]
  for (const r of rows) {
    lines.push(
      [
        r.seq,
        r.day,
        r.vendorName,
        r.partNo,
        r.name,
        r.partCode ?? '',
        r.inputPrice,
        r.vatIncluded ? '부가세 포함' : '부가세 별도',
        r.supplyPrice,
        r.vatPrice,
        r.priceWithVat,
        r.inQty,
        r.outQty,
        r.stockQty,
        r.inAmount,
        r.stockAmount,
        formatPlates(r.uses),
        formatUseDays(r.uses),
        r.docNo,
      ]
        .map(csvCell)
        .join(','),
    )
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`
}
