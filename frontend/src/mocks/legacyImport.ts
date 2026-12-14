/**
 * 기존 기록 정리 목업(백엔드 ImportService 흉내). 회사가 쓰던 엑셀 대장의 품명 표기를 모아 부품종류에 잇는다.
 * - 목업은 CSV만 읽음(엑셀은 실제 서버에서만). 올린 파일은 남기지 않음
 * - 이미 별칭·부품종류 이름·표준품명으로 연결되는 표기는 후보로 만들지 않음
 * - 줄임말을 풀고 기호를 뺀 글자가 같으면 한 묶음(groupKey)
 * - 등록하면 그 표기가 별칭이 됨
 */
import type {
  CandidateCreateResult,
  CandidateGroup,
  CandidateItem,
  CandidateStatus,
  FilePreview,
  SuggestResult,
} from '@/api/dto'
import { aliases, partKinds, parts } from './data/db'
import { ImportError, parseCsv } from './masterImport'

const MAX_ROWS = 5000
const SAMPLE_ROWS = 5
const NAME_MAX = 200
const SUGGEST_PER_CALL = 5

interface Candidate {
  id: number
  groupKey: string
  /** null = 아직 묻지 않음, '' = 물었지만 제안 없음 */
  suggestedKind: string | null
  rawText: string
  normalized: string
  rawPartNo: string | null
  count: number
  status: CandidateStatus
  partKindName: string | null
  excludeReason: string | null
}

const candidates: Candidate[] = []
let seq = 0

/** 백엔드 Texts.normalize: 공백 없애고 소문자 */
const normalize = (text: string) => text.replace(/\s+/g, '').toLowerCase()

/** 줄임말(백엔드 synonyms 표 흉내). 앞쪽부터 바꿈 */
const SYNONYMS: [string, string][] = [
  ['필타', '필터'],
  ['휠타', '필터'],
  ['b패드', '브레이크패드'],
  ['브레끼', '브레이크'],
  ['e/oil', '엔진오일'],
  ['앞', '전륜'],
  ['뒤', '후륜'],
  ['fr', '전륜'],
  ['rr', '후륜'],
]

const applySynonyms = (text: string) => SYNONYMS.reduce((t, [from, to]) => t.split(from).join(to), normalize(text))
const groupKeyOf = (text: string) => applySynonyms(text).replace(/[^\p{L}\p{N}]/gu, '') || normalize(text)

/** 규칙으로 부품종류 찾기(후보 만들 때 바로 붙는 제안). 종류 이름이 그대로 들어 있을 때만 */
function ruleSuggest(text: string) {
  const key = groupKeyOf(text)
  const hit = partKinds
    .map((k) => k.name)
    .filter((name) => key.includes(groupKeyOf(name)))
    .sort((a, b) => b.length - a.length)
  return hit[0] ?? null
}

/** 'AI 제안' 흉내: 핵심 낱말로 넓게 찾음. 못 찾으면 '' */
function aiSuggest(text: string) {
  const key = groupKeyOf(text)
  const rule = ruleSuggest(text)
  if (rule) return rule
  const words: [string, string][] = [
    ['패드', key.includes('후륜') ? '브레이크 패드(후륜)' : '브레이크 패드(전륜)'],
    ['오일필터', '오일필터'],
    ['에어컨', '에어컨 필터'],
    ['에어', '에어 필터'],
    ['오일', '엔진오일'],
    ['쇼바', key.includes('후륜') ? '쇽업소버(후)' : '쇽업소버(전)'],
    ['벨트', 'V벨트'],
    ['와이퍼', '와이퍼 블레이드'],
  ]
  const names = new Set(partKinds.map((k) => k.name))
  return words.find(([w, kind]) => key.includes(w) && names.has(kind))?.[1] ?? ''
}

/** 이미 부품종류로 연결되는 글자: 사용 중인 일반 별칭, 부품종류 이름, 표준품명 */
function linkedTexts() {
  const set = new Set<string>()
  partKinds.forEach((k) => set.add(normalize(k.name)))
  aliases.filter((a) => a.active && !a.fixedVendor).forEach((a) => set.add(normalize(a.alias)))
  parts.forEach((p) => set.add(normalize(p.partName)))
  return set
}

async function readTable(file: File) {
  const name = file.name.toLowerCase()
  if (name.endsWith('.xlsx') || name.endsWith('.xls'))
    throw new ImportError('FILE_TYPE', '목업에서는 CSV만 읽을 수 있습니다. 엑셀 파일은 실제 서버에서 올려 주세요.')
  if (!name.endsWith('.csv')) throw new ImportError('FILE_TYPE', '엑셀(.xlsx, .xls)이나 CSV 파일만 올릴 수 있습니다.')
  const [header, ...rows] = parseCsv(await file.text())
  if (!header) throw new ImportError('FILE_EMPTY', '빈 파일입니다.')
  if (rows.length > MAX_ROWS) throw new ImportError('TOO_MANY_ROWS', `한 번에 ${MAX_ROWS}줄까지 올릴 수 있습니다.`)
  return { columns: header.map((h) => h.trim()), rows }
}

export async function previewFile(file: File): Promise<FilePreview> {
  const { columns, rows } = await readTable(file)
  return { fileName: file.name, columns, sample: rows.slice(0, SAMPLE_ROWS), rowCount: rows.length }
}

export async function createCandidates(
  file: File,
  nameColumn: string,
  partNoColumn: string | null,
): Promise<CandidateCreateResult> {
  const { columns, rows } = await readTable(file)
  const column = (name: string) => {
    const at = columns.indexOf(name)
    if (at < 0) throw new ImportError('COLUMN_NOT_FOUND', `파일에 없는 열입니다: ${name}`)
    return at
  }
  const nameAt = column(nameColumn)
  const partNoAt = partNoColumn ? column(partNoColumn) : null

  const found = new Map<string, { text: string; partNo: string | null; count: number }>()
  let skipped = 0
  for (const row of rows) {
    const text = row[nameAt]?.trim() ?? ''
    const key = normalize(text)
    if (!key || text.length > NAME_MAX) {
      skipped++
      continue
    }
    const f = found.get(key) ?? { text, partNo: null, count: 0 }
    f.count++
    if (!f.partNo && partNoAt != null) f.partNo = row[partNoAt]?.trim() || null
    found.set(key, f)
  }

  const linked = linkedTexts()
  const listed = new Set(candidates.map((c) => c.normalized))
  let created = 0
  let alreadyLinked = 0
  let alreadyListed = 0
  for (const [key, f] of found) {
    if (linked.has(key)) alreadyLinked++
    else if (listed.has(key)) alreadyListed++
    else {
      addCandidate(f.text, f.partNo, f.count)
      created++
    }
  }
  return { rowCount: rows.length, distinctNames: found.size, created, alreadyLinked, alreadyListed, skipped }
}

function addCandidate(text: string, partNo: string | null, count: number) {
  candidates.push({
    id: ++seq,
    groupKey: groupKeyOf(text),
    suggestedKind: ruleSuggest(text),
    rawText: text,
    normalized: normalize(text),
    rawPartNo: partNo,
    count,
    status: 'PENDING',
    partKindName: null,
    excludeReason: null,
  })
}

/** 많이 나온 묶음부터 */
export function groups(status: CandidateStatus): CandidateGroup[] {
  const byKey = new Map<string, Candidate[]>()
  candidates
    .filter((c) => c.status === status)
    .sort((a, b) => b.count - a.count || a.id - b.id)
    .forEach((c) => byKey.set(c.groupKey, [...(byKey.get(c.groupKey) ?? []), c]))
  return [...byKey.values()]
    .map((g) => ({
      groupKey: g[0].groupKey,
      suggestedKind: g.find((c) => c.suggestedKind != null)?.suggestedKind ?? null,
      status,
      count: g.reduce((sum, c) => sum + c.count, 0),
      partKindName: g[0].partKindName,
      excludeReason: g[0].excludeReason,
      items: g.map<CandidateItem>((c) => ({ id: c.id, rawText: c.rawText, rawPartNo: c.rawPartNo, count: c.count })),
    }))
    .sort((a, b) => b.count - a.count)
}

/** 제안이 없는 묶음만, 한 번에 몇 개씩 */
export function suggest(): SuggestResult {
  const targets = groups('PENDING').filter((g) => g.suggestedKind == null)
  const now = targets.slice(0, SUGGEST_PER_CALL)
  let suggested = 0
  for (const g of now) {
    const picked = aiSuggest(g.items[0].rawText)
    candidates.filter((c) => c.groupKey === g.groupKey && c.status === 'PENDING').forEach((c) => (c.suggestedKind = picked))
    if (picked) suggested++
  }
  return { suggested, remaining: targets.length - now.length }
}

function pending(ids: unknown) {
  if (!Array.isArray(ids) || ids.length === 0) throw new ImportError('IDS_REQUIRED', '표기를 하나 이상 고르세요.')
  const targets = candidates.filter((c) => ids.includes(c.id) && c.status === 'PENDING')
  if (!targets.length) throw new ImportError('ALREADY_PROCESSED', '이미 처리한 표기입니다. 목록을 새로 고쳐 주세요.')
  return targets
}

export function register(ids: unknown, partKindId: unknown) {
  const kind = partKinds.find((k) => k.id === Number(partKindId))
  if (!kind) throw new ImportError('NOT_FOUND', '부품종류를 찾을 수 없습니다.')
  const targets = pending(ids)
  for (const t of targets) {
    const existing = aliases.find((a) => normalize(a.alias) === t.normalized && !a.fixedVendor)
    if (existing) {
      existing.partKind = kind.name
      existing.active = true
    } else
      aliases.push({
        id: Math.max(0, ...aliases.map((a) => a.id)) + 1,
        alias: t.rawText,
        partKind: kind.name,
        fixedCode: null,
        fixedVendor: null,
        source: 'INITIAL',
        active: true,
      })
    t.status = 'REGISTERED'
    t.partKindName = kind.name
  }
  return targets.length
}

export function exclude(ids: unknown, reason: unknown) {
  const targets = pending(ids)
  const r = typeof reason === 'string' && reason.trim() ? reason.trim() : null
  targets.forEach((t) => {
    t.status = 'EXCLUDED'
    t.excludeReason = r
  })
  return targets.length
}

export function restore(ids: unknown) {
  if (!Array.isArray(ids) || ids.length === 0) throw new ImportError('IDS_REQUIRED', '표기를 하나 이상 고르세요.')
  const targets = candidates.filter((c) => ids.includes(c.id) && c.status === 'EXCLUDED')
  targets.forEach((t) => {
    t.status = 'PENDING'
    t.excludeReason = null
  })
  return targets.length
}

/* ---------- 시연용: 예전에 한 번 올린 대장에서 남은 후보 ---------- */

;(
  [
    ['오일필타', 'OF-1001', 14],
    ['오일 휠타', null, 3],
    ['B패드 앞', '58101-D1', 11],
    ['브레끼 패드 앞', null, 2],
    ['뒤 쇼바', null, 6],
    ['에어컨휠타', null, 5],
    ['V-벨트 (발전기)', '25212-2A', 4],
    ['와이퍼고무', null, 3],
    ['장갑(면)', null, 9],
    ['세척제', null, 2],
  ] as [string, string | null, number][]
)
  // 이미 연결되는 표기는 실제로도 후보가 되지 않으므로 뺌
  .filter(([text]) => !linkedTexts().has(normalize(text)))
  .forEach(([text, partNo, count]) => addCandidate(text, partNo, count))
