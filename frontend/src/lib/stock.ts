import { csvCell } from '@/lib/ledger'
import { STOCK_STATUS_LABEL, type StockItem } from '@/types/domain'

const HEADER = ['상태', '표준코드', '표준품명', '부품종류', '단위', '입고', '출고', '현재고', '안전재고', '부족 수량', '사용']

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
    s.onHand,
    s.safetyStock,
    Math.max(0, s.safetyStock - s.onHand),
    s.active ? '사용' : '중지',
  ])
  return `\uFEFF${[HEADER, ...body].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`
}
