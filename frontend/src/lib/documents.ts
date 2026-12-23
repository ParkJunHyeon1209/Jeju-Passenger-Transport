import { toCsv } from '@/lib/ledger'
import type { SettlementDocument } from '@/types/domain'

/** 날짜 → 문서번호 순 */
export const sortDocs = (docs: SettlementDocument[]) =>
  [...docs].sort((a, b) => a.day.localeCompare(b.day) || a.docNo.localeCompare(b.docNo))

/** 입고 부가세 = 입고 금액 − 공급가액. 출고는 null */
export const vatOf = (d: SettlementDocument) => (d.amount != null && d.supply != null ? d.amount - d.supply : null)

export type DocumentKind = 'ALL' | 'IN' | 'OUT'

export const DOCUMENT_KIND_LABEL: Record<DocumentKind, string> = { ALL: '전체', IN: '입고', OUT: '출고' }

/** 증빙 문서 화면에서 고른 조건. 화면과 내려받기가 같이 씀 */
export interface DocumentFilter {
  kind: DocumentKind
  query: string
}

export const DOCUMENT_FILTER: DocumentFilter = { kind: 'ALL', query: '' }

/** 구분·찾기에 맞는 문서만. 날짜 → 문서번호 순 */
export function filterDocuments(documents: SettlementDocument[], { kind, query }: DocumentFilter) {
  const q = query.trim().toLowerCase()
  return sortDocs(documents).filter(
    (d) =>
      (kind === 'ALL' || d.direction === kind) &&
      (!q || [d.docNo, d.vendorName ?? '', d.plateNo ?? ''].some((v) => v.toLowerCase().includes(q))),
  )
}

/** 인쇄 제목 옆에 적는 조건. 조건이 없으면 빈 글자 */
export const documentFilterLabel = ({ kind, query }: DocumentFilter) =>
  [kind !== 'ALL' && DOCUMENT_KIND_LABEL[kind], query.trim() && `찾기 "${query.trim()}"`].filter(Boolean).join(' · ')

export function documentTotals(documents: SettlementDocument[]) {
  const sum = (value: (d: SettlementDocument) => number | null) => documents.reduce((s, d) => s + (value(d) ?? 0), 0)
  return { supply: sum((d) => d.supply), vat: sum(vatOf), amount: sum((d) => d.amount) }
}

/** 화면에 보이는 문서만 담은 증빙 문서 목록 CSV */
export function documentsCsv(documents: SettlementDocument[], filter: DocumentFilter) {
  const rows = filterDocuments(documents, filter)
  const total = documentTotals(rows)
  return toCsv([
    ['문서번호', '일자', '구분', '거래처', '차량번호', '공급가액(원)', '부가세(원)', '입고 금액(원)'],
    ...rows.map((d) => [
      d.docNo,
      d.day,
      DOCUMENT_KIND_LABEL[d.direction],
      d.vendorName,
      d.plateNo,
      d.supply,
      vatOf(d),
      d.amount,
    ]),
    [rows.length === documents.length ? '합계' : '찾은 결과 합계', '', '', '', '', total.supply, total.vat, total.amount],
  ])
}
