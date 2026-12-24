/**
 * SET ↔ 낱개 환산(백엔드 DocumentItem과 같은 규칙).
 * 재고는 항상 낱개로 세므로 서버가 주는 수량·단가는 낱개로 바꾼 값이다.
 * 저장된 줄의 금액은 서버의 amount를 쓰고, 여기 계산은 저장 전 미리보기와 "2 SET = 20개" 표시에만 쓴다.
 */
import { formatNumber, formatWon } from '@/lib/format'

/** SET로 볼지 낱개(EA)로 볼지 */
export type UnitKind = 'SET' | 'EA'
export const UNIT_KIND_LABEL: Record<UnitKind, string> = { SET: 'SET', EA: '낱개' }

export interface ItemUnits {
  /** 서류에 적힌 단위 글자 그대로. 안 적혀 있으면 null */
  rawUnit: string | null
  /** 모르면 null. unitsPerSet이 있는데 null이면 관리팀이 골라야 함 */
  unit: UnitKind | null
  /** SET당 개수. SET로 관리하지 않는 부품이면 null */
  unitsPerSet: number | null
}

interface Values {
  quantity: number | null
  unitPrice: number | null
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** 수량·단가에 곱해진 개수. SET 줄이면 SET당 개수, 아니면 1 */
export const unitFactor = ({ unit, unitsPerSet }: Pick<ItemUnits, 'unit' | 'unitsPerSet'>) =>
  unit === 'SET' && unitsPerSet ? unitsPerSet : 1

/** 개당 단가 → SET 단가. 개당으로 나눌 때 반올림한 차이는 원 단위로 맞춰 없앰(47,142.86원 × 7 → 330,000원) */
const setPrice = (unitPrice: number, factor: number) => (factor === 1 ? unitPrice : Math.round(round2(unitPrice * factor)))

/** 곱해진 개수가 before에서 after로 바뀔 때의 수량·단가 */
export function convertValues({ quantity, unitPrice }: Values, before: number, after: number): Values {
  if (before === after) return { quantity, unitPrice }
  return {
    quantity: quantity == null ? null : round2((quantity * after) / before),
    unitPrice: unitPrice == null ? null : round2(setPrice(unitPrice, before) / after),
  }
}

/** 줄 금액(서류에 적힌 금액). 수량이나 단가가 없으면 null */
export function lineAmount({ quantity, unitPrice }: Values, factor = 1) {
  if (quantity == null || unitPrice == null) return null
  if (factor === 1) return round2(quantity * unitPrice)
  return Math.round(round2((quantity * setPrice(unitPrice, factor)) / factor))
}

/** 낱개라는 뜻으로 적는 단위 글자(백엔드 UnitKind.EA_WORDS) */
const EA_WORDS = ['ea', '개', '낱개', 'pcs', 'pc']

/** SET 줄의 단위 이름. 서류에 적힌 글자(세트, BOX 등)를 쓰고, 없거나 낱개로 적힌 것을 SET로 고쳤으면 SET */
const setWord = (rawUnit: string | null) => {
  const word = rawUnit?.trim()
  return word && !EA_WORDS.includes(word.toLowerCase()) ? word : 'SET'
}

/** 서류의 수량과 낱개 수량: "2 SET = 20개". SET로 환산한 줄이 아니면 null */
export function setQuantityText(item: ItemUnits & Pick<Values, 'quantity'>) {
  const factor = unitFactor(item)
  if (factor === 1 || item.quantity == null) return null
  return `${formatNumber(round2(item.quantity / factor))} ${setWord(item.rawUnit)} = ${formatNumber(item.quantity)}개`
}

/** 수량과 적힌 단위. SET로 환산한 줄은 "2 SET = 20개", 아니면 "10개", "4 L"처럼 적힌 단위를 붙임 */
export function quantityText(item: ItemUnits & Pick<Values, 'quantity'>) {
  const setText = setQuantityText(item)
  if (setText) return setText
  const word = item.rawUnit?.trim()
  if (item.quantity == null || !word) return formatNumber(item.quantity)
  return `${formatNumber(item.quantity)}${word === '개' ? '' : ' '}${word}`
}

/** 단가. SET로 환산한 줄은 서류에 적힌 SET 단가를 앞에 둠: "30,000원/SET (개당 3,000원)" */
export function unitPriceText(item: ItemUnits & Pick<Values, 'unitPrice'>) {
  const factor = unitFactor(item)
  if (factor === 1 || item.unitPrice == null) return formatWon(item.unitPrice)
  return `${formatWon(setPrice(item.unitPrice, factor))}/${setWord(item.rawUnit)} (개당 ${formatWon(item.unitPrice)})`
}
