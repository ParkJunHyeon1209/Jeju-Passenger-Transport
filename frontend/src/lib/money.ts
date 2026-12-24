/**
 * 입고 금액 규칙
 * - 서류의 단가는 공급가(부가세 별도)로 봅니다. 영수증과 부가세 포함 거래처의 서류는 이미 부가세가 들어 있어 더하지 않습니다.
 * - 입고 금액은 항상 부가세를 더한 총액으로 계산합니다.
 * - 부가세는 10% 고정이며, 원 단위 미만은 버립니다.
 */
export const VAT_RATE = 0.1

/** 공급가액에 대한 부가세 */
export const vatOf = (supply: number) => Math.floor(supply * VAT_RATE)

/** 공급가액 + 부가세 = 총액 */
export const withVat = (supply: number) => supply + vatOf(supply)

/** 품목 줄들의 금액 합(부품 아님·금액 없는 줄 제외). 줄 금액은 수량 × 단가가 아니라 서버가 준 amount */
export function amountTotal(items: { notPart: boolean; amount: number | null }[]) {
  return items.reduce((sum, i) => sum + (i.notPart ? 0 : (i.amount ?? 0)), 0)
}
