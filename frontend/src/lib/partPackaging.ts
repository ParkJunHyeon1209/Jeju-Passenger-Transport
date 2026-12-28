import type { Part } from '@/types/domain'

/** 재고를 세는 단위 중 통·드럼에 쓰는 것 */
export type CapacityUnit = 'L' | 'KG'

/** 입력 중인 묶음 단위. 수는 적는 도중의 글자 그대로 둠 */
export interface PackagingDraft {
  /** ''이면 묶음으로 관리하지 않음. 'L'은 초기 데이터의 요소수처럼 L로 사 오는 부품 */
  unit: string
  /** 1SET에 든 개수, 또는 1통·1드럼에 든 양 */
  size: string
  capacityUnit: CapacityUnit
}

/** 서버로 보내는 묶음 단위. unit이 null이면 없음 */
export interface Packaging {
  unit: string | null
  size: number | null
}

export const PACKAGING_UNITS = ['SET', '통', '드럼']

/** 묶음을 부르는 말. 요소수처럼 L로 사 오는 부품도 양을 물을 때는 통이라 함 */
export const packagingName = (unit: string) => (PACKAGING_UNITS.includes(unit) ? unit : '통')

const EA_WORDS = ['ea', '개', '낱개', 'pcs', 'pc']
const SIZE_MAX = 100_000

export const toPackagingDraft = (part?: Pick<Part, 'unitsPerSet' | 'containerCapacity' | 'containerUnit'>, unit = ''): PackagingDraft => {
  const size = part?.containerCapacity ?? part?.unitsPerSet
  return {
    unit: part?.containerUnit ?? (part?.unitsPerSet != null ? 'SET' : ''),
    size: size == null ? '' : String(size),
    capacityUnit: unit.trim().toUpperCase() === 'KG' ? 'KG' : 'L',
  }
}

/** 재고를 세는 단위. 묶음이 없으면 적은 단위 그대로, SET은 낱개, 통·드럼은 L·KG */
export function stockUnitOf(d: PackagingDraft, typed: string) {
  if (!d.unit) return typed.trim()
  if (d.unit !== 'SET') return d.capacityUnit
  return EA_WORDS.includes(typed.trim().toLowerCase()) ? typed.trim() : 'EA'
}

/** 저장할 묶음 단위, 또는 잘못 적었을 때 안내 글. 백엔드 MasterAdminService.checkPackaging과 같은 검사 */
export function buildPackaging(d: PackagingDraft): Packaging | string {
  if (!d.unit) return { unit: null, size: null }
  const size = d.size.trim() === '' ? NaN : Number(d.size)
  if (d.unit === 'SET') {
    if (!Number.isInteger(size) || size < 2 || size > SIZE_MAX) return '1SET에 든 개수는 2 이상 정수로 입력해 주세요.'
  } else if (!(size > 0) || size > SIZE_MAX || !/^\d*\.?\d{0,2}$/.test(d.size.trim()))
    return `1${packagingName(d.unit)}에 든 양은 0보다 큰 수로, 소수 둘째 자리까지 입력해 주세요.`
  return { unit: d.unit, size }
}

export const samePackaging = (a: PackagingDraft, b: PackagingDraft) =>
  a.unit === b.unit && (!a.unit || (Number(a.size) === Number(b.size) && (a.unit === 'SET' || a.capacityUnit === b.capacityUnit)))
