import { csvCell } from '@/lib/ledger'
import type { SettlementDocument } from '@/types/domain'

/** 날짜 → 문서번호 순 */
export const sortDocs = (docs: SettlementDocument[]) =>
  [...docs].sort((a, b) => a.day.localeCompare(b.day) || a.docNo.localeCompare(b.docNo))

/** 입고 부가세 = 입고 금액 − 공급가액. 출고는 null */
export const vatOf = (d: SettlementDocument) => (d.amount != null && d.supply != null ? d.amount - d.supply : null)

/** 증빙 문서 목록 CSV(엑셀에서 한글이 깨지지 않게 BOM) */
export function documentsCsv(documents: SettlementDocument[]) {
  const head = ['문서번호', '일자', '구분', '거래처', '차량번호', '공급가액(원)', '부가세(원)', '입고 금액(원)']
  const body = sortDocs(documents).map((d) => [
    d.docNo,
    d.day,
    d.direction === 'IN' ? '입고' : '출고',
    d.vendorName ?? '',
    d.plateNo ?? '',
    d.supply ?? '',
    vatOf(d) ?? '',
    d.amount ?? '',
  ])
  return `\uFEFF${[head, ...body].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`
}
