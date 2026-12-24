import { formatNumber } from '@/lib/format'
import { toCsv, type LedgerResult, type OutSource, outItemKey } from '@/lib/ledger'
import type { ClosingResult, DocumentDetail, MechanicClosingRow, SettlementData } from '@/types/domain'

/**
 * 정비일지(현장 "자동차 정비일지" 하루 1장 양식).
 * 하루 = 그날(서류 일자, 없으면 등록일) 승인된 출고 문서. 차량별로 묶고, 한 줄 = 출고 품목 한 줄.
 * - 담당자: 출고 문서를 등록한 정비원
 * - 구입처: 대장 선입선출로 그 출고가 나간 입고의 거래처(기간 시작 재고면 "이전 재고", 조정으로 늘린 재고면 "재고 조정")
 * - 근무자·휴무자: 근무조 마감 결과(대시보드의 최근 7일만 있음). 그 밖의 날은 등록한 정비원만 근무자로 봄
 */

export interface JournalLine {
  key: string
  name: string
  partNo: string
  partCode: string | null
  quantity: number | null
  notPart: boolean
  source: string
  /** 구입처를 나눈 것(툴팁과 재고 없음 링크). 부품 아님 줄은 없음 */
  sources?: OutSource[]
  /** 이 줄이 적힌 출고 서류 번호 */
  docNo: string
}

export interface JournalVehicle {
  plateNo: string
  vehicleLabel: string | null
  mechanics: string[]
  /** 그 차량의 그날 출고 서류(여러 장일 수 있음) */
  documents: { id: number; docNo: string }[]
  lines: JournalLine[]
}

export interface JournalDay {
  day: string
  vehicles: JournalVehicle[]
  workers: string[]
  /** null이면 마감 기록이 없어 알 수 없음 */
  offs: string[] | null
}

const WORKED: ClosingResult[] = ['REGISTERED_ALL', 'NO_USAGE', 'ADMIN_CONFIRMED']

const sourceLabel = (s: OutSource) =>
  s.kind === 'OPENING' ? '이전 재고' : s.kind === 'ADJUSTED' ? '재고 조정' : s.kind === 'NONE' ? '재고 없음' : (s.vendor ?? '거래처 미상')

/** 구입처 하나씩의 글자. 거래처 하나면 이름만, 여럿이면 수량을 붙임 */
export const sourceTexts = (sources: OutSource[] = []) =>
  sources.map((s) => (sources.length === 1 ? sourceLabel(s) : `${sourceLabel(s)}(${s.quantity})`))

/** 구입처 글자: 거래처 하나면 그 이름, 여럿이면 "가(2), 나(1)" */
export const formatSource = (sources: OutSource[] | undefined) => sourceTexts(sources).join(', ')

/** 구입처 종류별 설명(툴팁) */
function sourceHelp(s: OutSource) {
  switch (s.kind) {
    case 'OPENING':
      return '조회 기간이 시작되기 전부터 있던 재고에서 나갔습니다. 기간 전 입고는 따지지 않아 거래처를 적지 않습니다.'
    case 'ADJUSTED':
      return '재고 수량을 고쳐서 늘린 재고에서 나갔습니다. 입고 서류가 없어 거래처를 알 수 없습니다.'
    case 'NONE':
      return [
        `조회 기간이 끝날 때까지 기록된 재고보다 ${formatNumber(s.quantity)}만큼 더 출고되어, 어디서 산 부품인지 알 수 없습니다. 창고에 부품이 없었다는 뜻은 아닙니다.`,
        '',
        '확인할 일',
        '· 입고 서류가 빠졌거나 아직 승인 전인지',
        '· 입고 날짜가 조회 기간보다 뒤인지',
        '· 입고 품목이 다른 부품으로 연결됐는지',
        '· 출고한 부품과 수량이 맞는지',
        '· 실제 재고가 더 있었다면 재고 수량 수정(서버 관리자)',
        '',
        '누르면 이 부품의 입출고 내역이 열립니다.',
      ].join('\n')
    case 'VENDOR':
      return s.vendor
        ? '조회 기간 안에 이 거래처에서 들어온 재고에서 나갔습니다. 먼저 들어온 재고부터 쓴 것으로 계산합니다.'
        : '조회 기간 안에 들어온 재고에서 나갔지만, 입고 서류에 거래처가 없습니다.'
  }
}

/** 구입처 툴팁: 구입처마다 이름과 설명. 설명이 같은 거래처끼리는 한데 묶음 */
export function sourceTitle(sources: OutSource[] = []) {
  const texts = sourceTexts(sources)
  const byHelp = new Map<string, string[]>()
  sources.forEach((s, i) => {
    const help = sourceHelp(s)
    byHelp.set(help, [...(byHelp.get(help) ?? []), texts[i]])
  })
  return [...byHelp].map(([help, names]) => `${names.join(', ')}\n${help}`).join('\n\n')
}

export function buildJournal(
  data: SettlementData,
  details: DocumentDetail[],
  ledger: LedgerResult | undefined,
  closings: MechanicClosingRow[] | undefined,
): JournalDay[] {
  const byId = new Map(details.map((d) => [d.id, d]))
  const days = new Map<string, Map<string, JournalVehicle>>()

  const outs = data.documents
    .filter((d) => d.direction === 'OUT')
    .sort((a, b) => a.day.localeCompare(b.day) || a.id - b.id)

  for (const doc of outs) {
    const detail = byId.get(doc.id)
    if (!detail) continue
    const plateNo = doc.plateNo ?? detail.rawPlate ?? '차량 미확인'
    const vehicles = days.get(doc.day) ?? new Map<string, JournalVehicle>()
    days.set(doc.day, vehicles)
    const vehicle = vehicles.get(plateNo) ?? {
      plateNo,
      vehicleLabel: detail.vehicleLabel,
      mechanics: [],
      documents: [],
      lines: [],
    }
    vehicles.set(plateNo, vehicle)
    vehicle.documents.push({ id: doc.id, docNo: doc.docNo })
    if (detail.registeredBy && !vehicle.mechanics.includes(detail.registeredBy)) vehicle.mechanics.push(detail.registeredBy)
    for (const item of [...detail.items].sort((a, b) => a.lineNo - b.lineNo)) {
      const sources = item.notPart ? undefined : ledger?.outSources.get(outItemKey(doc.id, item.lineNo))
      vehicle.lines.push({
        key: outItemKey(doc.id, item.lineNo),
        name: item.rawName || item.partName || '',
        partNo: item.rawPartNo ?? '',
        partCode: item.partCode,
        quantity: item.quantity,
        notPart: item.notPart,
        source: formatSource(sources),
        sources,
        docNo: doc.docNo,
      })
    }
  }

  // 날짜별 마감 결과(최근 7일)
  const closingByDay = new Map<string, { worked: string[]; off: string[] }>()
  for (const row of closings ?? []) {
    for (const d of row.days) {
      if (d.none || !d.result) continue
      const entry = closingByDay.get(d.date) ?? { worked: [], off: [] }
      closingByDay.set(d.date, entry)
      if (d.result === 'DAY_OFF') entry.off.push(row.mechanic)
      else if (WORKED.includes(d.result)) entry.worked.push(row.mechanic)
    }
  }

  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, vehicles]) => {
      const list = [...vehicles.values()].sort((a, b) => a.plateNo.localeCompare(b.plateNo, 'ko', { numeric: true }))
      const closing = closingByDay.get(day)
      const workers = new Set<string>(closing?.worked ?? [])
      for (const v of list) for (const m of v.mechanics) workers.add(m)
      return {
        day,
        vehicles: list,
        workers: [...workers].sort((a, b) => a.localeCompare(b, 'ko')),
        offs: closing ? [...closing.off].sort((a, b) => a.localeCompare(b, 'ko')) : null,
      }
    })
}

/** 차량 하나의 기록일만(차량별 정비일지). 다른 차량은 빼고 날짜 순서 그대로 */
export function journalForVehicle(days: JournalDay[], plateNo: string): JournalDay[] {
  return days
    .map((d) => ({ ...d, vehicles: d.vehicles.filter((v) => v.plateNo === plateNo) }))
    .filter((d) => d.vehicles.length > 0)
}

/** 12월 6일 (일) */
export function formatShortDate(day: string) {
  const [y, m, d] = day.split('-').map(Number)
  const week = ['일', '월', '화', '수', '목', '금', '토'][new Date(y, m - 1, d).getDay()]
  return `${m}월 ${d}일 (${week})`
}

/** 2026년 11월 2일 월요일 */
export function formatJournalDate(day: string) {
  const [y, m, d] = day.split('-').map(Number)
  const week = ['일', '월', '화', '수', '목', '금', '토'][new Date(y, m - 1, d).getDay()]
  return `${y}년 ${m}월 ${d}일 ${week}요일`
}

/** 날짜 목록의 '전체'(주소의 day 값) */
export const ALL_DAYS = 'all'

/** 화면에 펼칠 날들. '전체'면 모두, 고른 날에 기록이 없으면 마지막 기록일 */
export const pickJournalDays = (days: JournalDay[], day: string) =>
  day === ALL_DAYS ? days : [days.find((d) => d.day === day) ?? days.at(-1)].filter((d) => d !== undefined)

/** 묶음(차량 또는 날짜) 하나의 줄. 품목이 없는 서류도 화면처럼 한 줄 적음 */
const vehicleLines = (first: string, v: JournalVehicle) => {
  const mechanics = v.mechanics.join(', ')
  if (v.lines.length === 0) return [[first, mechanics, '품목 없음', '', '', '', v.documents.map((d) => d.docNo).join(', ')]]
  return v.lines.map((l) => [first, mechanics, l.name, l.quantity, l.source, l.partNo, l.docNo])
}

const LINE_HEADER = ['담당자', '정비내역 및 사용부품', '수량', '구입처', '품번', '문서번호']

/** 마감 기록이 없어 모르는 날은 빈칸 */
const offNames = (day: JournalDay) => (day.offs ? day.offs.join(', ') || '없음' : '')

/** 일자별 정비일지: 화면에 펼친 하루 */
export function journalDayCsv(day: JournalDay) {
  return toCsv([
    ['일자', formatJournalDate(day.day)],
    ['정비대수', day.vehicles.length],
    ['근무자', day.workers.join(', ')],
    ['휴무자', offNames(day)],
    [],
    ['차량번호', ...LINE_HEADER],
    ...day.vehicles.flatMap((v) => vehicleLines(v.plateNo, v)),
  ])
}

/** 일자별 정비일지 '전체': 엑셀에서 거르기 쉽게 한 표에 일자 열을 두고, 날마다의 근무자는 아래에 모음 */
export function journalAllCsv(days: JournalDay[]) {
  return toCsv([
    ['일자', '차량번호', ...LINE_HEADER],
    ...days.flatMap((d) => d.vehicles.flatMap((v) => vehicleLines(v.plateNo, v).map((line) => [d.day, ...line]))),
    [],
    ['날짜별 근무'],
    ['일자', '정비대수', '근무자', '휴무자'],
    ...days.map((d) => [d.day, d.vehicles.length, d.workers.join(', '), offNames(d)]),
  ])
}

/** 차량별 정비일지: 고른 차량 한 대(days는 journalForVehicle 결과) */
export function vehicleJournalCsv(days: JournalDay[], plateNo: string, vehicleLabel: string, periodLabel: string) {
  return toCsv([
    ['차량번호', plateNo],
    ['차종', vehicleLabel],
    ['기간', periodLabel],
    [],
    ['날짜', ...LINE_HEADER],
    ...days.flatMap((d) => d.vehicles.flatMap((v) => vehicleLines(d.day, v))),
  ])
}

/** 화면에서 쪽을 나눌 때의 한 줄(부품 한 줄). 품목이 없는 서류도 한 줄이라 line이 null */
export interface JournalEntry {
  day: JournalDay
  vehicle: JournalVehicle
  line: JournalLine | null
}

export const journalEntries = (days: JournalDay[]): JournalEntry[] =>
  days.flatMap((day) =>
    day.vehicles.flatMap((vehicle): JournalEntry[] =>
      vehicle.lines.length > 0
        ? vehicle.lines.map((line) => ({ day, vehicle, line }))
        : [{ day, vehicle, line: null }],
    ),
  )

/** 한 쪽의 줄을 다시 날짜 → 차량으로 묶음. 두 쪽에 걸친 차량은 쪽마다 차량 칸이 다시 나옴 */
export function groupJournalEntries(entries: JournalEntry[]) {
  const days: { day: JournalDay; vehicles: JournalVehicle[] }[] = []
  let source: JournalVehicle | undefined
  for (const { day, vehicle, line } of entries) {
    if (days.at(-1)?.day !== day) {
      days.push({ day, vehicles: [] })
      source = undefined
    }
    const { vehicles } = days.at(-1)!
    if (source !== vehicle) vehicles.push({ ...vehicle, lines: [] })
    source = vehicle
    if (line) vehicles.at(-1)!.lines.push(line)
  }
  return days
}
