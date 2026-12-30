import type { ImportRowResult, VehicleTypeView } from '@/api/dto'
import type { CodeImportType } from './codeImport'
import type { FixRow } from './importFix'

/** 파일에 적혀 있지만 아직 등록되지 않은 부품종류·차종 */
export interface Missing {
  type: CodeImportType
  names: string[]
}

/** 백엔드 MasterCsvService.unknown의 문구: 등록되지 않은 부품종류 "에어드라이어"입니다. … */
const UNKNOWN = /^등록되지 않은 (부품종류|적용차종|차종코드|차종) "(.+?)"입니다/

const squash = (text: string) => text.replace(/\s+/g, '').toUpperCase()

/**
 * 오류 줄에서 먼저 등록해야 할 부품종류·차종을 모음. 서버는 한 줄에 오류를 하나만 알려 부품종류가 없으면
 * 적용차종은 보지 않으므로, 화면이 읽은 줄(rows)이 있으면 적용차종도 함께 찾아 두 번 걸음하지 않게 함.
 * others는 부품종류·차종과 상관없는 오류 줄 수
 */
export function findMissing(results: ImportRowResult[], rows: FixRow[] | null, types: Pick<VehicleTypeView, 'code' | 'name'>[] | undefined) {
  const kinds = new Set<string>()
  const vehicleTypes = new Map<string, string>()
  const failed = new Set<number>()
  let others = 0
  for (const { error, lineNo } of results) {
    if (!error) continue
    const [, column, name] = error.match(UNKNOWN) ?? []
    if (!column) {
      others++
      continue
    }
    failed.add(lineNo)
    if (column === '부품종류') kinds.add(name)
    else vehicleTypes.set(squash(name), name)
  }
  const known = types && new Set(types.flatMap((t) => [squash(t.code), squash(t.name)]))
  if (known)
    for (const { lineNo, cells } of rows ?? [])
      if (failed.has(lineNo))
        for (const name of (cells.적용차종 ?? '').split(';').map((s) => s.trim()))
          if (name && !known.has(squash(name))) vehicleTypes.set(squash(name), name)
  const missing: Missing[] = []
  if (kinds.size) missing.push({ type: 'part-kinds', names: [...kinds] })
  if (vehicleTypes.size) missing.push({ type: 'vehicle-types', names: [...vehicleTypes.values()].sort() })
  return { missing, others }
}
