/**
 * 입고 금액 규칙
 * - 서류의 단가는 공급가(부가세 별도)로 봅니다.
 * - 입고 금액은 항상 부가세를 더한 총액으로 계산합니다.
 * - 부가세는 10% 고정이며, 원 단위 미만은 버립니다.
 */
export const VAT_RATE = 0.1

/** 공급가액에 대한 부가세 */
export const vatOf = (supply: number) => Math.floor(supply * VAT_RATE)

/** 공급가액 + 부가세 = 총액 */
export const withVat = (supply: number) => supply + vatOf(supply)

/** 품목 줄들의 공급가액 합 (부품 아님·수량/단가 없는 줄 제외) */
export function supplyTotal(items: { notPart: boolean; quantity: number | null; unitPrice: number | null }[]) {
  return items.reduce((sum, i) => sum + (i.notPart ? 0 : (i.quantity ?? 0) * (i.unitPrice ?? 0)), 0)
}
