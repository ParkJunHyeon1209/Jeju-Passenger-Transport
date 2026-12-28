import { csvCell } from '@/lib/ledger'
import { STOCK_STATUS_LABEL, type DocumentItem, type StockItem } from '@/types/domain'

const HEADER = ['상태', '표준코드', '표준품명', '부품종류', '단위', '입고', '출고', '조정', '현재고', '안전재고', '부족 수량', '사용']

/** 부족·음수로 셀 품목. 사용 중지한 부품은 채울 필요가 없으므로 뺌(대시보드·정비원 화면의 서버 기준과 같음) */
export const isLowStock = (s: StockItem) => s.active && s.status !== 'NORMAL'

/**
 * 재고 현황 내보내기(A-07). 서버 엑셀은 차량 조건만 받아서, 탭에서 보고 있는 품목을 화면 순서 그대로 CSV(엑셀로 열림)로 만듦.
 * 엑셀에서 한글이 깨지지 않게 BOM을 붙임
 */
export function stockCsv(items: StockItem[]) {
  const body = items.map((s) => [
    STOCK_STATUS_LABEL[s.status],
    s.partCode,
    s.partName,
    s.partKind,
    s.unit,
    s.confirmedIn,
    s.confirmedOut,
    s.adjusted,
    s.onHand,
    s.safetyStock,
    Math.max(0, s.safetyStock - s.onHand),
    s.active ? '사용' : '중지',
  ])
  return `\uFEFF${[HEADER, ...body].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`
}

/** 재고 불러오기 양식: 지금 재고 목록. '현재고'만 실제 수량으로 고쳐 다시 올림 */
export function stockImportTemplate(items: StockItem[]) {
  const rows = [
    ['표준코드', '표준품명', '단위', '현재고', '사유'],
    ...[...items]
      .sort((a, b) => a.partCode.localeCompare(b.partCode))
      .map((s) => [s.partCode, s.partName, s.unit, s.onHand, '']),
  ]
  return `\uFEFF${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`
}

/** 화면에서 만든 CSV를 파일로 내려받음 */
export function saveCsv(fileName: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
}

/** 출고를 승인하면 재고가 음수가 되는 부품 */
export interface NegativeStock {
  partId: number
  partCode: string
  partName: string
  unit: string
  onHand: number
  outQuantity: number
  after: number
}

/**
 * 출고 문서를 승인했을 때 현재고가 0보다 작아지는 부품(이미 음수인데 더 줄어드는 것도 포함).
 * 같은 부품이 여러 줄이면 수량을 더해서 봄. 빼는 줄은 서버 stock_view와 같음(부품 아님·코드 없음·수량 없음)
 */
export function negativeAfterOut(items: DocumentItem[], stocks: StockItem[]): NegativeStock[] {
  const out = new Map<number, number>()
  for (const i of items) {
    if (i.notPart || i.partId == null || !i.quantity) continue
    out.set(i.partId, (out.get(i.partId) ?? 0) + i.quantity)
  }
  // 소수 수량을 더하고 뺄 때 생기는 오차(0.1 + 0.2)를 없앰
  const round = (n: number) => Math.round(n * 1000) / 1000
  return stocks.flatMap((s) => {
    const outQuantity = round(out.get(s.partId) ?? 0)
    const after = round(s.onHand - outQuantity)
    if (outQuantity <= 0 || after >= 0) return []
    const { partId, partCode, partName, unit, onHand } = s
    return [{ partId, partCode, partName, unit, onHand, outQuantity, after }]
  })
}
