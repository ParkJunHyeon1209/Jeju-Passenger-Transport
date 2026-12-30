import type { ImportResult, ImportRowResult, PartGroupView, PartKindView, VehicleTypeView } from '@/api/dto'
import { POWERTRAIN_LABEL, type Powertrain } from '@/types/domain'

/**
 * 부품종류·차종 파일 가져오기. 서버에는 이 두 가지를 파일로 받는 API가 없어 화면이 파일을 읽어 판정하고,
 * 오류가 없으면 한 줄씩 추가 API를 부름(queries.ts). 판정은 서버 MasterAdminService의 추가 규칙과 맞춤.
 * 이미 있는 항목은 고치지 않으므로 같은 파일을 다시 올려도 됨.
 */
export type CodeImportType = 'part-kinds' | 'vehicle-types'

export const CODE_COLUMNS: Record<CodeImportType, string[]> = {
  'part-kinds': ['부품종류', '부품군'],
  'vehicle-types': ['차종코드', '차종', '동력원', '제조사', '차급'],
}

/** 파일에 꼭 있어야 하는 열 */
export const CODE_REQUIRED: Record<CodeImportType, string[]> = {
  'part-kinds': ['부품종류', '부품군'],
  'vehicle-types': ['차종코드', '차종', '동력원'],
}

export interface PartKindCreate {
  name: string
  partGroup: string
}

/** code는 영문 대문자·숫자 2~3자리이고, code와 동력원은 만든 뒤 바꿀 수 없음 */
export interface VehicleTypeCreate {
  code: string
  name: string
  powertrain: Powertrain
  maker: string | null
  segment?: string | null
}

type Cells = Record<string, string>

/** 한 줄의 판정. body가 있으면 추가할 줄, 둘 다 없으면 이미 있는 줄 */
type Judged<Body> = { body: Body; changes: string[] } | { error: string } | null

export interface CodeCheck<Body> {
  result: ImportResult
  /** 추가할 줄(파일의 순서) */
  creates: { lineNo: number; body: Body }[]
}

const squash = (text: string) => text.replace(/\s+/g, '').toUpperCase()

const tooLong = (cells: Cells, column: string, max: number) =>
  (cells[column] ?? '').length > max ? `${column}은(는) ${max}자까지 적을 수 있습니다.` : null

const blank = (cells: Cells, column: string) => (cells[column] ? null : `${column} 칸이 비어 있습니다.`)

function check<Body>(fileName: string, rows: Cells[], keyColumn: string, judge: (cells: Cells, lineNo: number) => Judged<Body>): CodeCheck<Body> {
  const creates: CodeCheck<Body>['creates'] = []
  const results = rows.map((cells, i): ImportRowResult => {
    const lineNo = i + 2
    const base = { lineNo, name: cells[keyColumn] || null, changes: [], error: null }
    const judged = judge(cells, lineNo)
    if (!judged) return { ...base, action: 'SAME' }
    if ('error' in judged) return { ...base, action: 'ERROR', error: judged.error }
    creates.push({ lineNo, body: judged.body })
    return { ...base, action: 'CREATE', changes: judged.changes }
  })
  const errors = results.filter((r) => r.error).length
  return {
    result: {
      fileName,
      applied: false,
      created: creates.length,
      updated: 0,
      same: results.length - creates.length - errors,
      errors,
      rows: results,
    },
    creates,
  }
}

/** 부품군은 이름과 영문 코드(BRK)를 모두 받음 */
export function checkPartKinds(fileName: string, rows: Cells[], kinds: PartKindView[], groups: PartGroupView[]) {
  const seen = new Map<string, number>()
  return check<PartKindCreate>(fileName, rows, '부품종류', (cells, lineNo) => {
    const name = cells.부품종류
    const missing = blank(cells, '부품종류') ?? tooLong(cells, '부품종류', 100) ?? blank(cells, '부품군')
    if (missing) return { error: missing }
    const before = seen.get(name)
    if (before) return { error: `${before}번 줄과 같은 부품종류입니다. 한 줄만 남겨 주세요.` }
    seen.set(name, lineNo)
    const group = groups.find((g) => squash(g.name) === squash(cells.부품군) || g.code === cells.부품군.toUpperCase())
    if (!group)
      return { error: `등록되지 않은 부품군입니다: ${cells.부품군}. 이름을 확인하고, 새 부품군이면 ‘부품 추가’ 창에서 먼저 추가해 주세요.` }
    const found = kinds.find((k) => k.name === name)
    if (found && found.partGroup !== group.name)
      return { error: `부품군이 등록된 것과 다릅니다: 지금은 ‘${found.partGroup}’입니다. 이미 있는 부품종류는 파일로 바꿀 수 없습니다.` }
    return found ? null : { body: { name, partGroup: group.name }, changes: [`부품군 ${group.name}`] }
  })
}

export function checkVehicleTypes(fileName: string, rows: Cells[], types: VehicleTypeView[]) {
  const codes = new Map<string, number>()
  const names = new Map<string, number>()
  return check<VehicleTypeCreate>(fileName, rows, '차종코드', (cells, lineNo) => {
    const { 차종코드: code, 차종: name } = cells
    const maker = cells.제조사 || null
    const segment = cells.차급 || null
    const missing = blank(cells, '차종코드') ?? blank(cells, '차종') ?? blank(cells, '동력원')
    if (missing) return { error: missing }
    if (!/^[A-Z0-9]{2,3}$/.test(code)) return { error: '차종코드는 영문 대문자와 숫자 2~3자리입니다(예: E6).' }
    const long = tooLong(cells, '차종', 100) ?? tooLong(cells, '제조사', 50) ?? tooLong(cells, '차급', 50)
    if (long) return { error: long }
    const powertrain = (Object.keys(POWERTRAIN_LABEL) as Powertrain[]).find((p) => POWERTRAIN_LABEL[p] === cells.동력원)
    if (!powertrain) return { error: `동력원은 디젤 또는 전기로 적어 주세요: ${cells.동력원}` }

    const sameCode = codes.get(code)
    if (sameCode) return { error: `${sameCode}번 줄과 같은 차종코드입니다. 한 줄만 남겨 주세요.` }
    const sameName = names.get(squash(name))
    if (sameName) return { error: `${sameName}번 줄과 차종 이름이 같습니다. 한 줄만 남겨 주세요.` }
    codes.set(code, lineNo)
    names.set(squash(name), lineNo)

    const found = types.find((t) => t.code === code)
    if (found) {
      if (squash(found.name) !== squash(name))
        return { error: `이미 다른 차종이 쓰는 차종코드입니다: ${code}는 ‘${found.name}’입니다.` }
      if (found.powertrain !== powertrain)
        return { error: `동력원이 등록된 것과 다릅니다: 지금은 ${POWERTRAIN_LABEL[found.powertrain]}입니다. 동력원은 만든 뒤 바꿀 수 없습니다.` }
      return null
    }
    const other = types.find((t) => squash(t.name) === squash(name))
    if (other) return { error: `이미 있는 차종 이름입니다: ${other.name}의 코드는 ${other.code}입니다.` }
    const changes = [`차종 ${name}`, `동력원 ${POWERTRAIN_LABEL[powertrain]}`]
    if (maker) changes.push(`제조사 ${maker}`)
    if (segment) changes.push(`차급 ${segment}`)
    return { body: { code, name, powertrain, maker, segment }, changes }
  })
}

/** 지금 등록된 목록을 양식의 줄로 */
export const kindRows = (kinds: PartKindView[]) =>
  [...kinds].sort((a, b) => a.partGroup.localeCompare(b.partGroup) || a.name.localeCompare(b.name)).map((k) => [k.name, k.partGroup])

export const typeRows = (types: VehicleTypeView[]) =>
  [...types]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((t) => [t.code, t.name, POWERTRAIN_LABEL[t.powertrain], t.maker ?? '', t.segment ?? ''])
