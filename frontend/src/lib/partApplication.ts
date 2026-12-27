import { PART_SCOPE_LABEL, POWERTRAIN_LABEL, type PartApplication, type PartScope, type Powertrain, type VehicleType } from '@/types/domain'

/** 차량·부품 연식 상한(내년식까지) */
export const maxYear = new Date().getFullYear() + 1

/** 입력 중인 적용 조건. 연식은 적는 도중의 글자 그대로 둠 */
export interface ApplicationDraft {
  scope: PartScope
  powertrain: Powertrain | ''
  typeIds: number[]
  yearFrom: string
  yearTo: string
}

export const toApplicationDraft = (a?: PartApplication): ApplicationDraft => ({
  scope: a?.scope ?? 'ALL',
  powertrain: a?.powertrain ?? '',
  typeIds: a?.vehicleTypeIds ?? [],
  yearFrom: a?.yearFrom == null ? '' : String(a.yearFrom),
  yearTo: a?.yearTo == null ? '' : String(a.yearTo),
})

const toYear = (v: string) => (v.trim() === '' ? null : Number(v))

/** 저장할 적용 조건, 또는 잘못 적었을 때 안내 글. 고른 적용범위에 쓰지 않는 칸은 비움 */
export function buildApplication(d: ApplicationDraft): PartApplication | string {
  const needsTypes = d.scope === 'TYPE' || d.scope === 'TYPE_YEAR'
  const from = toYear(d.yearFrom)
  const to = toYear(d.yearTo)
  if (d.scope === 'POWERTRAIN' && !d.powertrain) return '적용 동력원을 골라 주세요.'
  if (needsTypes && d.typeIds.length === 0) return '적용 차종을 하나 이상 골라 주세요.'
  if (d.scope === 'TYPE_YEAR') {
    if (from == null && to == null) return '적용 연식(시작 또는 끝)을 입력해 주세요.'
    for (const y of [from, to])
      if (y != null && (!Number.isInteger(y) || y < 1990 || y > maxYear)) return `연식은 1990~${maxYear} 사이로 입력해 주세요.`
    if (from != null && to != null && from > to) return '연식 시작이 끝보다 늦습니다.'
  }
  return {
    scope: d.scope,
    powertrain: d.scope === 'POWERTRAIN' ? d.powertrain || null : null,
    yearFrom: d.scope === 'TYPE_YEAR' ? from : null,
    yearTo: d.scope === 'TYPE_YEAR' ? to : null,
    vehicleTypeIds: needsTypes ? d.typeIds : [],
  }
}

export function sameApplication(a: PartApplication, b: PartApplication) {
  const ids = (x: PartApplication) => [...x.vehicleTypeIds].sort((p, q) => p - q).join()
  return (
    a.scope === b.scope &&
    a.powertrain === b.powertrain &&
    a.yearFrom === b.yearFrom &&
    a.yearTo === b.yearTo &&
    ids(a) === ids(b)
  )
}

/** 새로 고를 수 있는 차종. 사용 중지한 차종은 이미 고른 것만 남김 */
export const selectableTypes = (types: VehicleType[] | undefined, chosen: number[]) =>
  (types ?? []).filter((t) => t.active || chosen.includes(t.id))

/** 수정이력에 남은 적용 조건(예: "TYPE_YEAR 2018~2020 D1,D2")을 읽기 쉽게 */
export const applicationLogLabel = (text: string) =>
  text
    .split(' ')
    .map((w) => (PART_SCOPE_LABEL as Record<string, string>)[w] ?? (POWERTRAIN_LABEL as Record<string, string>)[w] ?? w)
    .join(' ')
