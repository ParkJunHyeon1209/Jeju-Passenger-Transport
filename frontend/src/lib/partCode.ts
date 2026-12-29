import type { ApplicationDraft } from '@/lib/partApplication'
import type { VehicleType } from '@/types/domain'

/** 표준코드 가운데 칸에서 차종이 아닌 값. 나머지는 차종 코드(D1 등) */
export const COMMON_USES = [
  { code: 'ALL', label: '모든 차량' },
  { code: 'IC', label: '디젤버스 전체' },
  { code: 'EV', label: '전기버스 전체' },
]

export const byTypeCode = (a: VehicleType, b: VehicleType) => a.code.localeCompare(b.code, 'en', { numeric: true })

/** 적용 조건에 맞는 가운데 칸. 여러 차종에 쓰면 코드 순서로 맨 앞 차종(D1·D5 → D1). 아직 정할 수 없으면 빈 글 */
export function codeUseOf(d: ApplicationDraft, types: VehicleType[]): string {
  if (d.scope === 'ALL') return 'ALL'
  if (d.scope === 'POWERTRAIN') return d.powertrain === 'DIESEL' ? 'IC' : d.powertrain === 'ELECTRIC' ? 'EV' : ''
  return types.filter((t) => d.typeIds.includes(t.id)).sort(byTypeCode)[0]?.code ?? ''
}

/** 가운데 칸을 골랐을 때의 적용 조건. 연식까지 정하던 중이면 연식은 그대로 둠 */
export function applyCodeUse(d: ApplicationDraft, code: string, types: VehicleType[]): ApplicationDraft {
  if (code === 'ALL') return { ...d, scope: 'ALL' }
  if (code === 'IC' || code === 'EV') return { ...d, scope: 'POWERTRAIN', powertrain: code === 'IC' ? 'DIESEL' : 'ELECTRIC' }
  const type = types.find((t) => t.code === code)
  return type ? { ...d, scope: d.scope === 'TYPE_YEAR' ? 'TYPE_YEAR' : 'TYPE', typeIds: [type.id] } : d
}
