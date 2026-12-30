/**
 * 기준 정보 파일 가져오기·내보내기 목업(백엔드 MasterCsvService 흉내).
 * 목업은 CSV만 읽음(엑셀은 실제 서버에서만). 첫 열이 같으면 기존 항목을 고치고, 없으면 추가함.
 * 미리보기는 바꿀 일만 모아 두고 실제로는 바꾸지 않음. 반영은 오류 줄이 하나도 없을 때만.
 */
import type { ImportAction, ImportResult, ImportRowResult, MasterCsvType } from '@/api/dto'
import { MASTER_CSV_COLUMNS } from '@/api/queries'
import { aliases, kindId, partByCode, partKinds, parts, stockStatus, vehicleTypeId, vehicles, vendors } from './data/db'

const LABEL: Record<MasterCsvType, string> = { vehicles: '차량', vendors: '거래처', parts: '부품', aliases: '별칭' }
const LIST_SEPARATOR = ';'
const MAX_ROWS = 5000

export class ImportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/* ---------- CSV ---------- */

/** 따옴표("a,b", "" 이스케이프)와 줄바꿈을 처리하는 작은 CSV 읽기 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const src = text.replace(/^﻿/, '')
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

const escape = (value: unknown) => {
  const s = value == null ? '' : String(value)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** 엑셀에서 한글이 깨지지 않게 BOM을 붙임 */
export const toCsv = (rows: unknown[][]) => '﻿' + rows.map((r) => r.map(escape).join(',')).join('\r\n') + '\r\n'

/* ---------- 내보내기 ---------- */

export function exportCsv(type: MasterCsvType) {
  const use = (active: boolean) => (active ? '사용' : '중지')
  const body: unknown[][] = {
    vehicles: () => vehicles.map((v) => [v.plateNo, v.vehicleType, v.vehicleType, v.modelYear, '사용']),
    vendors: () => vendors.map((v) => [v.name, splitNames(v.aliases).join(LIST_SEPARATOR), use(v.active)]),
    parts: () =>
      parts.map((p) => [p.partCode, p.partName, p.partKind, '전체', '', '', '', '', p.unit, p.safetyStock, p.opening, p.price, '사용']),
    aliases: () => aliases.map((a) => [a.alias, a.partKind, a.fixedCode, a.fixedVendor, use(a.active)]),
  }[type]()
  return { fileName: `${LABEL[type]}.csv`, text: toCsv([MASTER_CSV_COLUMNS[type], ...body]) }
}

/* ---------- 가져오기 ---------- */

const splitNames = (value: string | null | undefined) =>
  (value ?? '')
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean)

type Cells = Record<string, string | null>

class RowError extends Error {}

const required = (c: Cells, column: string) => {
  const v = c[column]
  if (!v) throw new RowError(`‘${column}’을(를) 입력하세요.`)
  return v
}

const whole = (c: Cells, column: string, needed: boolean) => {
  const v = c[column]
  if (!v) {
    if (needed) throw new RowError(`‘${column}’을(를) 입력하세요.`)
    return null
  }
  const n = Number(v.replace(/,/g, ''))
  if (!Number.isInteger(n) || n < 0) throw new RowError(`‘${column}’은(는) 0 이상의 정수여야 합니다: ${v}`)
  return n
}

const activeOf = (c: Cells) => {
  const v = (c['사용'] ?? '').trim()
  if (['', '사용', 'Y', 'y', '예', 'true', '1'].includes(v)) return true
  if (['중지', '사용중지', 'N', 'n', '아니오', 'false', '0'].includes(v)) return false
  throw new RowError(`‘사용’은 ‘사용’ 또는 ‘중지’로 적어 주세요: ${v}`)
}

/** 한 줄 처리 결과. apply는 반영할 때 부를 함수(미리보기에서는 부르지 않음) */
interface Planned {
  action: ImportAction
  changes: string[]
  apply?: () => void
}

const diff = (label: string, before: unknown, after: unknown) =>
  String(before ?? '') === String(after ?? '') ? [] : [`${label}: ${before ?? '-'} → ${after ?? '-'}`]

/** 한 파일 안에서 먼저 추가한 항목을 뒤 줄이 볼 수 있게 이름을 모아 둠 */
interface Pending {
  partCodes: Set<string>
  vendorNames: Set<string>
}

function planRow(type: MasterCsvType, c: Cells, pending: Pending): Planned {
  const active = activeOf(c)
  switch (type) {
    case 'vehicles': {
      const plate = required(c, '차량번호').replace(/\s+/g, '')
      // 목업은 차종코드와 차종 이름이 같음. 둘 중 하나만 적어도 됨
      const typeCode = c['차종코드'] ?? required(c, '차종')
      if (!vehicles.some((v) => v.vehicleType === typeCode))
        throw new RowError(`등록되지 않은 차종코드 "${typeCode}"입니다. 이름을 확인하고, 새 차종이면 차종을 먼저 추가해 주세요.`)
      const year = whole(c, '연식', true)!
      const found = vehicles.find((v) => v.plateNo === plate)
      if (found) {
        const changes = [...diff('차종', found.vehicleType, typeCode), ...diff('연식', found.modelYear, year)]
        return changes.length
          ? { action: 'UPDATE', changes, apply: () => Object.assign(found, { vehicleType: typeCode, modelYear: year }) }
          : { action: 'SAME', changes }
      }
      return {
        action: 'CREATE',
        changes: [`차량 추가: ${plate} (${typeCode}, ${year})`],
        apply: () =>
          vehicles.push({
            id: Math.max(0, ...vehicles.map((v) => v.id)) + 1,
            plateNo: plate,
            typeId: vehicleTypeId(typeCode),
            vehicleType: typeCode,
            powertrain: typeCode.startsWith('전기') ? 'ELECTRIC' : 'DIESEL',
            modelYear: year,
            active: true,
          }),
      }
    }

    case 'vendors': {
      const name = required(c, '거래처명')
      const names = splitNames(c['표기'])
      const found = vendors.find((v) => v.name === name)
      pending.vendorNames.add(name)
      if (found) {
        const existing = splitNames(found.aliases)
        const added = names.filter((n) => !existing.includes(n))
        const changes = [...added.map((n) => `표기 추가: ${n}`), ...diff('사용', found.active ? '사용' : '중지', active ? '사용' : '중지')]
        return changes.length
          ? {
              action: 'UPDATE',
              changes,
              apply: () => Object.assign(found, { aliases: [...existing, ...added].join(', '), active }),
            }
          : { action: 'SAME', changes }
      }
      return {
        action: 'CREATE',
        changes: [`거래처 추가: ${name}${names.length ? ` (표기 ${names.join(', ')})` : ''}`],
        apply: () =>
          vendors.push({ id: Math.max(0, ...vendors.map((v) => v.id)) + 1, name, aliases: names.join(', '), vatIncluded: null, active }),
      }
    }

    case 'parts': {
      const code = required(c, '표준코드').toUpperCase()
      const name = required(c, '품명')
      const kind = required(c, '부품종류')
      if (!partKinds.some((k) => k.name === kind))
        throw new RowError(`등록되지 않은 부품종류 "${kind}"입니다. 이름을 확인해 주세요.`)
      const unit = c['단위'] || '개'
      const safety = whole(c, '안전재고', false) ?? 0
      const opening = whole(c, '기초재고', false) ?? 0
      const price = whole(c, '초기단가', false)
      pending.partCodes.add(code)
      const found = partByCode(code)
      if (found) {
        const changes = [
          ...diff('품명', found.partName, name),
          ...diff('부품종류', found.partKind, kind),
          ...diff('단위', found.unit, unit),
          ...diff('안전재고', found.safetyStock, safety),
          ...diff('기초재고', found.opening, opening),
          ...(price != null ? diff('초기단가', found.price, price) : []),
        ]
        if (!changes.length) return { action: 'SAME', changes }
        return {
          action: 'UPDATE',
          changes,
          apply: () => {
            Object.assign(found, { partName: name, partKind: kind, unit, safetyStock: safety, opening, price: price ?? found.price })
            found.onHand = found.opening + found.confirmedIn - found.confirmedOut + found.adjusted
            found.status = stockStatus(found.onHand, found.safetyStock)
          },
        }
      }
      return {
        action: 'CREATE',
        changes: [`부품 추가: ${code} ${name}`],
        apply: () => {
          kindId(kind)
          parts.push({
            partId: Math.max(0, ...parts.map((p) => p.partId)) + 1,
            partCode: code,
            partName: name,
            partKind: kind,
            unit,
            opening,
            confirmedIn: 0,
            confirmedOut: 0,
            adjusted: 0,
            onHand: opening,
            safetyStock: safety,
            status: stockStatus(opening, safety),
            active: true, lastVendorName: null,
            price: price ?? 0,
          })
        },
      }
    }

    case 'aliases': {
      const text = required(c, '별칭')
      const kind = required(c, '부품종류')
      if (!partKinds.some((k) => k.name === kind)) throw new RowError(`등록되지 않은 부품종류 "${kind}"입니다. 이름을 확인해 주세요.`)
      const fixedCode = c['고정코드']?.toUpperCase() || null
      if (fixedCode && !partByCode(fixedCode) && !pending.partCodes.has(fixedCode))
        throw new RowError(`등록되지 않은 표준코드입니다: ${fixedCode}`)
      const fixedVendor = c['고정거래처'] || null
      if (fixedVendor && !vendors.some((v) => v.name === fixedVendor) && !pending.vendorNames.has(fixedVendor))
        throw new RowError(`등록되지 않은 거래처입니다: ${fixedVendor}`)
      const normalized = text.replace(/\s/g, '')
      const found = aliases.find((a) => a.alias.replace(/\s/g, '') === normalized && a.fixedVendor === fixedVendor)
      if (found) {
        const changes = [
          ...diff('부품종류', found.partKind, kind),
          ...diff('고정코드', found.fixedCode, fixedCode),
          ...diff('사용', found.active ? '사용' : '중지', active ? '사용' : '중지'),
        ]
        return changes.length
          ? { action: 'UPDATE', changes, apply: () => Object.assign(found, { partKind: kind, fixedCode, active }) }
          : { action: 'SAME', changes }
      }
      return {
        action: 'CREATE',
        changes: [`별칭 추가: ${text} → ${kind}`],
        apply: () =>
          aliases.push({
            id: Math.max(0, ...aliases.map((a) => a.id)) + 1,
            alias: text,
            partKind: kind,
            fixedCode,
            fixedVendor,
            source: 'INITIAL',
            active,
          }),
      }
    }
  }
}

export async function importFile(type: MasterCsvType, file: File, apply: boolean): Promise<ImportResult> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.xlsx') || name.endsWith('.xls'))
    throw new ImportError('FILE_TYPE', '목업에서는 CSV만 읽을 수 있습니다. 엑셀 파일은 실제 서버에서 가져와 주세요.')
  if (!name.endsWith('.csv')) throw new ImportError('FILE_TYPE', '엑셀(.xlsx, .xls)이나 CSV 파일만 올릴 수 있습니다.')

  const [header = [], ...rows] = parseCsv(await file.text())
  const columns = header.map((h) => h.trim())
  const missing = MASTER_CSV_COLUMNS[type].filter((c) => c !== '차종' && !columns.includes(c))
  if (missing.length)
    throw new ImportError(
      'COLUMNS_MISSING',
      `열이 빠졌습니다: ${missing.join(', ')}. 내보낸 파일의 첫 줄을 그대로 두고 고쳐 주세요.`,
    )
  if (rows.length > MAX_ROWS) throw new ImportError('TOO_MANY_ROWS', `한 번에 ${MAX_ROWS}줄까지 올릴 수 있습니다.`)

  const results: (ImportRowResult & { run?: () => void })[] = []
  const seen = new Map<string, number>()
  const pending: Pending = { partCodes: new Set(), vendorNames: new Set() }
  rows.forEach((values, index) => {
    const lineNo = index + 2
    const cells: Cells = Object.fromEntries(columns.map((col, i) => [col, values[i]?.trim() || null]))
    const first = cells[MASTER_CSV_COLUMNS[type][0]]
    try {
      const key = `${(first ?? '').replace(/\s/g, '').toLowerCase()}|${type === 'aliases' ? (cells['고정거래처'] ?? '') : ''}`
      const before = seen.get(key)
      if (before) throw new RowError(`${before}번 줄과 같은 값입니다.`)
      seen.set(key, lineNo)
      const planned = planRow(type, cells, pending)
      results.push({ lineNo, name: first, action: planned.action, changes: planned.changes, error: null, run: planned.apply })
    } catch (e) {
      if (!(e instanceof RowError)) throw e
      results.push({ lineNo, name: first, action: 'ERROR', changes: [], error: e.message })
    }
  })

  const count = (a: ImportAction) => results.filter((r) => r.action === a).length
  const errors = count('ERROR')
  const applied = apply && errors === 0
  if (applied) results.forEach((r) => r.run?.())
  return {
    fileName: file.name,
    applied,
    created: count('CREATE'),
    updated: count('UPDATE'),
    same: count('SAME'),
    errors,
    rows: results.map(({ run: _run, ...r }) => r),
  }
}
