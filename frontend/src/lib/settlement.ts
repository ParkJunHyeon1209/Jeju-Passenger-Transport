import { toCsv } from '@/lib/ledger'
import type { SettlementData } from '@/types/domain'

/** 월 결산 화면 위쪽의 합계와, 조정 열을 보일지(재고 조정이 있는 기간만) */
export function settlementSummary(data: SettlementData) {
  return {
    inQty: data.rows.reduce((s, r) => s + r.inQty, 0),
    outQty: data.rows.reduce((s, r) => s + r.outQty, 0),
    /** 기간 시작 재고 + 입고 − 출고 + 조정 = 기간 끝 재고 */
    hasAdjusted: data.rows.some((r) => r.adjustedQty !== 0),
  }
}

/** 월 결산 화면에 보이는 합계·표준코드별·거래처별 표를 위에서 아래로 담은 CSV */
export function settlementCsv(data: SettlementData, periodLabel: string) {
  const { inQty, outQty, hasAdjusted } = settlementSummary(data)
  return toCsv([
    ['기간', periodLabel],
    ['승인 문서', data.documents.length],
    ['입고 수량', inQty],
    ['출고 수량', outQty],
    ['입고 금액(원)', data.totalInAmount],
    [],
    ['표준코드별 입출고'],
    ['품명', '표준코드', '기간 시작 재고', '입고', '출고', ...(hasAdjusted ? ['조정'] : []), '기간 끝 재고', '입고 금액(원)'],
    ...data.rows.map((r) => [
      r.partName,
      r.partCode,
      r.startQty,
      r.inQty,
      r.outQty,
      ...(hasAdjusted ? [r.adjustedQty] : []),
      r.endQty,
      r.inAmount,
    ]),
    [],
    ['거래처별 입고 금액'],
    ['거래처', '문서', '금액(원)'],
    ...data.vendors.map((v) => [v.vendor, v.count, v.amount]),
  ])
}
