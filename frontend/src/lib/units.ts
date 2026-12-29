/**
 * SET ↔ 낱개, 통·드럼 ↔ L·KG 환산(백엔드 DocumentItem과 같은 규칙).
 * 재고는 낱개(오일류는 L·KG)로 세므로 서버가 주는 수량·단가도 그 단위로 바꾼 값이다.
 * 저장된 줄의 금액은 서버의 amount를 쓰고, 여기 계산은 저장 전 미리보기와 "2 SET = 20개" 표시에만 쓴다.
 */
import { formatNumber, formatWon } from '@/lib/format'

/** 오일류(용량 환산 부품)의 재고 단위 */
export type StockUnit = 'L' | 'KG'
/** 서류의 수량을 무엇으로 볼지. CONTAINER는 담긴 용기 하나(통·드럼) */
export type UnitKind = 'SET' | 'EA' | 'CONTAINER' | StockUnit
export const UNIT_KIND_LABEL: Record<UnitKind, string> = { SET: 'SET', EA: '낱개', CONTAINER: '통·드럼', L: 'L', KG: 'KG' }

export interface ItemUnits {
  /** 서류에 적힌 단위 글자 그대로. 안 적혀 있으면 null */
  rawUnit: string | null
  /** 모르면 null */
  unit: UnitKind | null
  /** SET당 개수. SET로 관리하지 않는 부품이면 null */
  unitsPerSet: number | null
  /** 오일류의 재고 단위. 오일류가 아니면 null */
  stockUnit: StockUnit | null
  /** 서버가 적힌 수량에 곱해 둔 수(1드럼 → 200). 안 바꿨으면 1 */
  unitFactor: number
  /** 부품의 사 오는 단위(통·드럼·L). 기준 정보를 아직 못 받았거나 오일류가 아니면 없음 */
  containerUnit?: string | null
}

interface Values {
  quantity: number | null
  unitPrice: number | null
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** 수량·단가에 곱해진 수. SET 줄이면 SET당 개수, 통·드럼 줄이면 용기당 용량, 아니면 1 */
export const unitFactor = (item: Pick<ItemUnits, 'unit' | 'unitsPerSet' | 'stockUnit' | 'unitFactor'>) => {
  if (item.stockUnit) return item.unitFactor
  return item.unit === 'SET' && item.unitsPerSet ? item.unitsPerSet : 1
}

/** 개당(L당) 단가 → SET·통 단가. 나눌 때 반올림한 차이는 원 단위로 맞춰 없앰(47,142.86원 × 7 → 330,000원) */
const setPrice = (unitPrice: number, factor: number) => (factor === 1 ? unitPrice : Math.round(round2(unitPrice * factor)))

/** 곱해진 수가 before에서 after로 바뀔 때의 수량·단가. L·KG당 단가는 서버처럼 소수 넷째 자리까지 둠 */
export function convertValues(
  { quantity, unitPrice }: Values,
  before: number,
  after: number,
  stockUnit: StockUnit | null = null,
): Values {
  if (before === after) return { quantity, unitPrice }
  const digits = stockUnit ? 10_000 : 100
  return {
    quantity: quantity == null ? null : round2((quantity * after) / before),
    unitPrice: unitPrice == null ? null : Math.round((setPrice(unitPrice, before) / after) * digits) / digits,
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

/** 재고 수량. 오일류처럼 낱개로 세지 않는 부품만 단위를 붙임: "590 L", 낱개는 "12" */
export const stockQuantityText = (value: number, unit: string) => {
  const word = unit.trim()
  return !word || EA_WORDS.includes(word.toLowerCase()) ? formatNumber(value) : `${formatNumber(value)} ${word}`
}

/** SET 줄의 단위 이름. 서류에 적힌 글자(세트, BOX 등)를 쓰고, 없거나 낱개로 적힌 것을 SET로 고쳤으면 SET */
const setWord = (rawUnit: string | null) => {
  const word = rawUnit?.trim()
  return word && !EA_WORDS.includes(word.toLowerCase()) ? word : 'SET'
}

/** 통·드럼이라는 뜻으로 적는 단위 글자(백엔드 UnitKind.CONTAINER_WORDS) */
const CONTAINER_WORDS = ['통', '말통', '드럼', '드럼통', 'drum']
const isContainerWord = (word: string | null | undefined): word is string =>
  word != null && CONTAINER_WORDS.includes(word.replace(/\s/g, '').toLowerCase())

/** 용기 이름. 서류에 적힌 글자, 없으면 부품의 사 오는 단위, 그것도 용기가 아니면(요소수 L) 통.
 * 정비원 화면처럼 사 오는 단위를 모르면 통·드럼 */
export const containerWord = ({ rawUnit, containerUnit }: Pick<ItemUnits, 'rawUnit' | 'containerUnit'>) =>
  [rawUnit?.trim(), containerUnit].find(isContainerWord) ?? (containerUnit ? '통' : UNIT_KIND_LABEL.CONTAINER)

/** 환산한 줄의 서류 쪽 단위 이름 */
const writtenWord = (item: ItemUnits) => (item.stockUnit ? containerWord(item) : setWord(item.rawUnit))

/** 서류의 수량과 재고 수량: "2 SET = 20개", "1 드럼 = 200L". 환산한 줄이 아니면 null */
export function convertedQuantityText(item: ItemUnits & Pick<Values, 'quantity'>) {
  const factor = unitFactor(item)
  if (factor === 1 || item.quantity == null) return null
  return `${formatNumber(round2(item.quantity / factor))} ${writtenWord(item)} = ${formatNumber(item.quantity)}${item.stockUnit ?? '개'}`
}

/** 수량과 적힌 단위. 환산한 줄은 "2 SET = 20개", 아니면 "10개", "4 L"처럼 적힌 단위를 붙임 */
export function quantityText(item: ItemUnits & Pick<Values, 'quantity'>) {
  const converted = convertedQuantityText(item)
  if (converted) return converted
  // 서류에 "통"으로 적혔어도 관리팀이 L로 정한 줄은 L
  const word = item.stockUnit && item.unit === item.stockUnit ? item.stockUnit : item.rawUnit?.trim()
  if (item.quantity == null || !word) return formatNumber(item.quantity)
  return `${formatNumber(item.quantity)}${word === '개' ? '' : ' '}${word}`
}

/** 단가. 환산한 줄은 서류에 적힌 단가를 앞에 둠: "30,000원/SET (개당 3,000원)", "663,636원/드럼 (L당 3,318.18원)" */
export function unitPriceText(item: ItemUnits & Pick<Values, 'unitPrice'>) {
  const factor = unitFactor(item)
  if (factor === 1 || item.unitPrice == null) return formatWon(item.unitPrice)
  return `${formatWon(setPrice(item.unitPrice, factor))}/${writtenWord(item)} (${item.stockUnit ?? '개'}당 ${formatWon(item.unitPrice)})`
}
