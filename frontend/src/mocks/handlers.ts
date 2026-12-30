/**
 * 목업 서버(MSW). 주소·요청·응답 모양은 실제 백엔드(docs/api.md, backend/ 컨트롤러)와 같게 맞춤.
 * 정비원별 확인 기한 자동 넘김, 근무조 시각 계산 같은 세부 규칙은 단순하게 흉내만 냄.
 */
import type { Packaging } from '@/lib/partPackaging'
import { bypass, delay, http, HttpResponse, type JsonBodyType } from 'msw'
import type {
  AuditLogView,
  Dashboard,
  LoginResponse,
  MasterCsvType,
  Settlement,
  ShiftStatusView,
  StockImportPreview,
  StockAlertDetail,
  StockImportRow,
  WeekRow,
} from '@/api/dto'
import { toYmd } from '@/lib/format'
import type { ClosingResult, Direction, DocStatus, PartApplication } from '@/types/domain'
import {
  addDoc,
  aliases,
  applyToStock,
  buildItems,
  closingKey,
  confirmDeadline,
  closings,
  dayAt,
  docs,
  inactiveUserIds,
  isoLocal,
  kindId,
  mechanics,
  partById,
  partByCode,
  partFitsVehicle,
  masterAuditLogs,
  partApplications,
  partGroups,
  partKinds,
  partNumbers,
  partPurchases,
  parts,
  refreshDerived,
  SAMPLE_PHOTOS,
  settings,
  users,
  stockAdjustments,
  stockStatus,
  synonyms,
  vatAmounts,
  vehicleTypes,
  vehicles,
  vendors,
  type DocRecord,
  type ItemSeed,
} from './data/db'
import { exportCsv, ImportError, importFile, parseCsv, toCsv } from './masterImport'
import { vatOf, withVat } from '@/lib/money'
import { convertValues, unitFactor, type UnitKind } from '@/lib/units'
import * as legacy from './legacyImport'
import { toDetailDto, toMechanicDto, toStockRow, toSummaryDto, toUserResponse } from './dto'

const API = import.meta.env.VITE_API_BASE_URL

/** 시연 중 로그인한 사용자. 실제 서버는 세션 쿠키로 판단함 */
let currentUserId: number | null = null
const me = () => currentUserId ?? 1

/** 백엔드 오류 본문 {code, message} */
const fail = (status: number, code: string, message: string) => HttpResponse.json({ code, message }, { status })
const isServerAdmin = () => users.find((u) => u.id === me())?.role === 'SERVER_ADMIN'
const serverAdminRequired = () => fail(403, 'FORBIDDEN', '이 기능을 쓸 권한이 없습니다.')
const stale = () => fail(409, 'STALE_VERSION', '다른 사람이 먼저 이 문서를 고쳤습니다. 화면을 새로고침해 주세요.')

const today = () => toYmd(new Date())
const isToday = (iso: string) => iso.startsWith(today())
const findDoc = (id: unknown) => docs.find((d) => d.id === Number(id))
const myDoc = (id: unknown) => docs.find((d) => d.id === Number(id) && d.registeredById === me())
/** 처리하지 않은 반려 문서 */
const isOpenRejected = (d: DocRecord) => d.status === 'REJECTED' && !d.rejectResolution
/** AI 판독이 재촬영을 요구했는데 아직 다시 찍거나 취소하지 않은 문서 */
const isOpenRetake = (d: DocRecord) => d.status === 'MECHANIC_PENDING' && Boolean(d.retakeReason)

/* ---------- 판독 흉내: 등록 뒤 약 2.5초 대기, 약 4.5초 판독 ---------- */

function advanceReading(doc: DocRecord) {
  if (doc.createdAtMs == null || !doc.pendingTemplate) return
  const elapsed = Date.now() - doc.createdAtMs
  if (elapsed < 2500) doc.readStatus = 'WAITING'
  else if (elapsed < 7000) doc.readStatus = 'READING'
  else {
    doc.readStatus = 'DONE'
    doc.vendorName = doc.pendingHeader?.vendorName ?? null
    doc.plateNo = doc.pendingHeader?.plateNo ?? null
    doc.items = buildItems(doc.pendingTemplate, doc.direction, doc.plateNo)
    doc.pendingTemplate = null
    doc.createdAtMs = null
    doc.mechanicDeadlineAt = confirmDeadline(Date.now())
  }
  refreshDerived(doc)
}

const TEMPLATE: Record<Direction, { header: DocRecord['pendingHeader']; items: ItemSeed[] }> = {
  IN: {
    header: { vendorName: '한라부품상사', plateNo: null },
    items: [
      { raw: '엔진오일 15W-40', method: 'REGISTERED_MATCH', code: 'OIL-IC-001', qty: 20, price: 6500 },
      { raw: '오일필타 일반A', method: 'AI_APPROVED', code: 'FLT-NA-001', qty: 6, price: 12000 },
    ],
  },
  OUT: {
    header: { vendorName: null, plateNo: '제주70자2203' },
    items: [
      { raw: 'B패드 앞', method: 'REGISTERED_WITH_VEHICLE', code: 'BRK-NA-001', qty: 2 },
      { raw: '오일필타', method: 'REGISTERED_WITH_VEHICLE', code: 'FLT-NA-001', qty: 1 },
    ],
  },
}

function registerDoc(direction: Direction, photo: FormDataEntryValue | null, reshootOf: number | null = null) {
  const photoUrl =
    photo instanceof File && photo.size > 0
      ? URL.createObjectURL(photo)
      : direction === 'IN'
        ? SAMPLE_PHOTOS.doc01
        : SAMPLE_PHOTOS.doc05
  const doc = addDoc({
    direction,
    docType: direction === 'IN' ? '거래명세서' : '정비일지',
    registeredById: me(),
    registeredAt: new Date(),
    photoUrl,
    status: 'MECHANIC_PENDING',
    readStatus: 'WAITING',
    items: [],
  })
  doc.reshootOf = reshootOf
  doc.createdAtMs = Date.now()
  doc.pendingTemplate = TEMPLATE[direction].items
  doc.pendingHeader = TEMPLATE[direction].header
  refreshDerived(doc)
  return doc
}

/**
 * 관리팀 재판독 흉내: 약 4초 동안 판독 중으로 보였다가 끝남.
 * 목업은 원본 사진을 실제로 읽지 못하므로 줄은 그대로 둠(백엔드는 새로 읽은 줄로 바꿈).
 */
const rereadStartedAt = new Map<number, number>()

function advanceReread(doc: DocRecord) {
  const started = rereadStartedAt.get(doc.id)
  if (started == null) return
  const elapsed = Date.now() - started
  if (elapsed < 1000) doc.readStatus = 'WAITING'
  else if (elapsed < 4000) doc.readStatus = 'READING'
  else {
    doc.readStatus = 'DONE'
    rereadStartedAt.delete(doc.id)
    // 정비원 재판독이면 확인 기한을 판독이 끝난 때부터 다시 셈
    if (doc.status === 'MECHANIC_PENDING') doc.mechanicDeadlineAt = confirmDeadline(Date.now())
    doc.version++
  }
  refreshDerived(doc)
}

/**
 * 백엔드는 10초마다 확인 기한(판독 끝 + 3분)이 지난 정비원 확인 대기 문서를 관리팀 검토로 넘김(autoForwarded).
 * 목업은 API를 부를 때마다 같은 일을 함. 판독도 함께 진행시켜 아무도 문서를 열지 않아도 넘어가게 함.
 */
function autoForwardOverdue() {
  const now = Date.now()
  for (const doc of docs) {
    advanceReread(doc)
    if (doc.status !== 'MECHANIC_PENDING') continue
    advanceReading(doc)
    if (doc.readStatus !== 'DONE' || !doc.mechanicDeadlineAt) continue
    if (new Date(doc.mechanicDeadlineAt).getTime() > now) continue
    doc.status = 'REVIEW_PENDING'
    doc.autoForwarded = true
    doc.version++
    refreshDerived(doc)
  }
}

/** 결산 계산(백엔드 SettlementService 흉내). 화면 JSON과 엑셀 목업이 같이 씀. 금액은 공급가(부가세 별도) */
function settle(from: string, to: string): Settlement {
  const dayOf = (d: DocRecord) => d.docDate ?? d.registeredAt.slice(0, 10)
  const inRange = (d: DocRecord) => dayOf(d) >= from && dayOf(d) <= to
  const confirmed = docs.filter((d) => d.status === 'CONFIRMED' && inRange(d))
  const unconfirmed = docs.filter((d) => (d.status === 'REVIEW_PENDING' || d.status === 'MECHANIC_PENDING') && inRange(d))

  const byPart = new Map<string, Settlement['byPart'][number]>()
  for (const doc of confirmed) {
    for (const item of doc.items) {
      if (item.notPart || !item.partCode || !item.quantity) continue
      const part = partByCode(item.partCode)!
      const row = byPart.get(part.partCode) ?? {
        partId: part.partId,
        code: part.partCode,
        name: part.partName,
        kindName: part.partKind,
        unit: part.unit,
        start: 0,
        in: 0,
        out: 0,
        adjusted: 0,
        end: part.onHand,
        inAmount: 0,
        inAmountWithVat: 0,
      }
      if (doc.direction === 'IN') {
        row.in += item.quantity
        const money = vatAmounts(item.quantity * (item.unitPrice ?? 0), doc.vatIncluded)
        row.inAmount += money.supply
        row.inAmountWithVat = (row.inAmountWithVat ?? 0) + money.withVat
      } else row.out += item.quantity
      byPart.set(part.partCode, row)
    }
  }
  // 기간 끝 재고 = 현재고 − 기간 뒤의 확정 입출고, 시작 재고 = 끝 − 기간 입고 + 기간 출고
  const later = docs.filter((d) => d.status === 'CONFIRMED' && dayOf(d) > to)
  const movedAfter = (code: string) =>
    later.reduce(
      (sum, d) =>
        sum +
        d.items
          .filter((i) => !i.notPart && i.partCode === code && i.quantity)
          .reduce((s, i) => s + (d.direction === 'IN' ? i.quantity! : -i.quantity!), 0),
      0,
    )
  const adjustedRows = stockAdjustments.map((a) => ({ ...a, day: toYmd(new Date(a.adjustedAt)) }))
  const adjustedSum = (partId: number, test: (day: string) => boolean) =>
    adjustedRows.filter((a) => a.partId === partId && test(a.day)).reduce((sum, a) => sum + a.quantity, 0)
  const partRows = [...byPart.values()]
    .map((r) => {
      const end = r.end - movedAfter(r.code) - adjustedSum(r.partId, (day) => day > to)
      const adjusted = adjustedSum(r.partId, (day) => day >= from && day <= to)
      return { ...r, start: end - r.in + r.out - adjusted, adjusted, end }
    })
    .sort((a, b) => a.code.localeCompare(b.code))

  const byVendor = new Map<string, Settlement['byVendor'][number]>()
  for (const doc of confirmed.filter((d) => d.direction === 'IN')) {
    const vendor = vendors.find((v) => v.name === doc.vendorName)
    const key = doc.vendorName ?? '-'
    const row = byVendor.get(key) ?? {
      vendorId: vendor?.id ?? null,
      vendorName: doc.vendorName,
      documentCount: 0,
      amount: 0,
      amountWithVat: 0,
    }
    const money = vatAmounts(doc.amount ?? 0, doc.vatIncluded)
    row.documentCount++
    row.amount += money.supply
    row.amountWithVat = (row.amountWithVat ?? 0) + money.withVat
    byVendor.set(key, row)
  }

  const byVehicle = new Map<string, Settlement['byVehicle'][number]>()
  for (const doc of confirmed.filter((d) => d.direction === 'OUT' && d.plateNo)) {
    const vehicle = vehicles.find((v) => v.plateNo === doc.plateNo)
    const row = byVehicle.get(doc.plateNo!) ?? {
      vehicleId: vehicle?.id ?? null,
      plateNo: doc.plateNo,
      typeName: vehicle?.vehicleType ?? null,
      documentCount: 0,
      lineCount: 0,
      quantity: 0,
    }
    row.documentCount++
    for (const item of doc.items) {
      if (item.notPart || !item.quantity) continue
      row.lineCount++
      row.quantity += item.quantity
    }
    byVehicle.set(doc.plateNo!, row)
  }

  const docRow = (d: DocRecord) => ({
    id: d.id,
    docNo: d.docNo,
    direction: d.direction,
    status: d.status,
    day: dayOf(d),
    vendorName: d.vendorName,
    plateNo: d.plateNo,
    amount: d.amount == null ? null : vatAmounts(d.amount, d.vatIncluded).supply,
    amountWithVat: d.amount == null ? null : vatAmounts(d.amount, d.vatIncluded).withVat,
    vatIncluded: d.vatIncluded,
    approvedAt: d.approvedAt ? new Date(d.approvedAt).toISOString() : null,
  })
  const inDocs = confirmed.filter((d) => d.direction === 'IN')

  const data: Settlement = {
    from,
    to,
    dateBasis: 'DOC_DATE',
    byPart: partRows,
    byVendor: [...byVendor.values()].sort((a, b) => b.amount - a.amount),
    byVehicle: [...byVehicle.values()].sort((a, b) => b.quantity - a.quantity),
    documents: confirmed.sort((a, b) => dayOf(b).localeCompare(dayOf(a))).map(docRow),
    totalInAmount: inDocs.reduce((sum, d) => sum + vatAmounts(d.amount ?? 0, d.vatIncluded).supply, 0),
    totalInAmountWithVat: inDocs.reduce((sum, d) => sum + vatAmounts(d.amount ?? 0, d.vatIncluded).withVat, 0),
    unconfirmedCount: unconfirmed.length,
    unconfirmed: unconfirmed.map(docRow),
    adjustments: adjustedRows
      .map((a, i) => {
        const part = partById(a.partId)!
        return {
          id: i + 1,
          day: a.day,
          partCode: part.partCode,
          partName: part.partName,
          unit: part.unit,
          quantity: a.quantity,
          reason: a.reason,
          adjustedBy: a.adjustedBy,
        }
      })
      .filter((a) => a.day >= from && a.day <= to),
  }
  return data
}

/** 가져오기 계열 오류(ImportError)를 {code, message}로 돌려줌. ALREADY_PROCESSED는 409 */
async function importCall<T extends JsonBodyType>(run: () => T | Promise<T>) {
  try {
    return HttpResponse.json(await run())
  } catch (e) {
    if (e instanceof ImportError) return fail(e.code === 'ALREADY_PROCESSED' ? 409 : e.code === 'NOT_FOUND' ? 404 : 400, e.code, e.message)
    throw e
  }
}

/* ---------- 근무조 ---------- */

/** 마감 기한: 근무일 다음 날 07:00 */
const deadlineOf = (date: string) => {
  const d = new Date(`${date}T07:00:00`)
  d.setDate(d.getDate() + 1)
  return d
}

/** 근무 시작·퇴근·마감 시작 시각(백엔드 ShiftCalculator). 야간 퇴근은 자정 */
function shiftTimes(date: string, night: boolean) {
  const at = (key: string) => new Date(`${date}T${settings.find((s) => s.key === key)!.value}:00`)
  const end = night ? new Date(`${date}T24:00:00`) : at('shift.night_start')
  return {
    shiftStartAt: at(night ? 'shift.night_start' : 'shift.day_start').toISOString(),
    shiftEndAt: end.toISOString(),
    closingOpensAt: new Date(end.getTime() - 3600_000).toISOString(),
  }
}

function shiftStatus(userId: number, date: string): ShiftStatusView {
  const user = users.find((u) => u.id === userId)!
  const mine = docs.filter((d) => d.registeredById === userId && d.registeredAt.startsWith(date) && d.direction === 'OUT')
  const outCount = mine.filter((d) => d.status !== 'MECHANIC_CANCELLED' && d.status !== 'REJECTED').length
  const openRejectedCount = docs.filter((d) => d.registeredById === userId && isOpenRejected(d)).length
  const openRetakeCount = docs.filter((d) => d.registeredById === userId && isOpenRetake(d)).length
  const result = closings.get(closingKey(userId, date)) ?? null
  return {
    shiftDate: date,
    shiftType: user.shiftType ?? 'DAY',
    ...shiftTimes(date, user.shiftType === 'NIGHT'),
    outCount,
    pendingMechanicCount: mine.filter((d) => d.status === 'MECHANIC_PENDING').length,
    openRejectedCount,
    openRetakeCount,
    closingDeadlineAt: deadlineOf(date).toISOString(),
    closing: result
      ? { result, resultLabel: result, outCount, closedAt: new Date().toISOString(), processedBy: userId, note: null }
      : null,
    canRegisteredAll: outCount > 0 && openRejectedCount === 0 && openRetakeCount === 0,
    canNoUsage: outCount === 0,
  }
}

/** 정비원별 최근 7일 마감 현황(백엔드 ShiftService.week) */
function week(): WeekRow[] {
  return mechanics.map((m) => ({
    userId: m.id,
    userName: m.name,
    shiftType: m.shiftType ?? 'DAY',
    days: Array.from({ length: 7 }, (_, i) => {
      const date = toYmd(dayAt(i - 6))
      const result = closings.get(closingKey(m.id, date))
      const state = result ?? (deadlineOf(date).getTime() > Date.now() ? 'WAITING' : 'UNCLOSED')
      const outCount = docs.filter(
        (d) =>
          d.registeredById === m.id &&
          d.direction === 'OUT' &&
          d.registeredAt.startsWith(date) &&
          d.status !== 'MECHANIC_CANCELLED',
      ).length
      return { shiftDate: date, state, stateLabel: state, outCount }
    }),
  }))
}

/* ---------- 재고 ---------- */

/** 입고는 +, 출고는 − */
/** 재고에 더해지는 수량. 재고 조정(direction 없음)은 부호가 이미 붙어 있음 */
const signed = (e: { direction: Direction | null; quantity: number }) => (e.direction === 'OUT' ? -e.quantity : e.quantity)

const lowStocks = () =>
  parts
    .filter((p) => p.status !== 'NORMAL')
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'NEGATIVE' ? -1 : 1
      return a.onHand - a.safetyStock - (b.onHand - b.safetyStock)
    })
    .map(toStockRow)

/** 확정 문서의 수량을 재고에 더하거나(sign 1) 뺌(sign -1) */
function applyDoc(doc: DocRecord, sign: 1 | -1) {
  for (const item of doc.items) {
    if (!item.notPart && item.partCode && item.quantity) applyToStock(item.partCode, doc.direction, sign * item.quantity)
  }
}

/* ---------- 문서 수정 공통 ---------- */

/** version을 확인하고 고친 뒤 상세를 돌려줌 */
/* ---------- 수정이력(목업): 문서를 고칠 때마다 한 줄씩 남김 ---------- */

const auditLogs = new Map<number, AuditLogView[]>()
let auditSeq = 1

/** 요청 주소로 무슨 작업인지 이름을 붙임 */
function auditLabel(url: string): string {
  const path = new URL(url).pathname
  const rules: [RegExp, string][] = [
    [/\/items\/\d+\/not-part$/, '부품 아님 표시'],
    [/\/items\/\d+\/recommendation$/, 'AI 추천 승인'],
    [/\/items\/\d+\/kind$/, '부품종류 변경'],
    [/\/items\/\d+\/part$/, '표준코드 선택'],
    [/\/items\/\d+\/values$/, '수량·단가 수정'],
    [/\/items\/\d+\/unit$/, '단위 고르기'],
    [/\/items\/\d+\/remove$/, '줄 삭제'],
    [/\/items$/, '줄 추가'],
    [/\/(header|direction|vehicle)$/, '문서 정보 수정'],
    [/\/reread$/, '재판독'],
    [/\/reresolve$/, '코드 다시 정함'],
    [/\/approve$/, '승인'],
    [/\/reject$/, '반려'],
    [/\/unapprove$/, '승인 취소'],
  ]
  return rules.find(([re]) => re.test(path))?.[1] ?? '수정'
}

function addAudit(doc: DocRecord, url: string, body: Record<string, unknown>, item?: DocRecord['items'][number]) {
  const user = users.find((u) => u.id === me())
  const list = auditLogs.get(doc.id) ?? []
  list.push({
    id: auditSeq++,
    at: new Date().toISOString(),
    action: 'UPDATE',
    actionLabel: auditLabel(url),
    targetType: item ? 'ITEM' : 'DOCUMENT',
    targetId: item?.id ?? doc.id,
    targetLabel: item ? `${item.lineNo}번 줄 · ${item.rawName}` : doc.docNo,
    field: null,
    before: null,
    after: null,
    reason: typeof body.reason === 'string' ? body.reason : null,
    user: user ? { id: user.id, name: user.name } : null,
  })
  auditLogs.set(doc.id, list)
}

/** 기준 정보 변경 이력 한 줄(백엔드 AuditService 흉내). 값이 같으면 남기지 않음 */
function addMasterAudit(
  log: Pick<AuditLogView, 'action' | 'actionLabel' | 'targetType' | 'targetId' | 'targetLabel' | 'field' | 'before' | 'after'>,
) {
  if (log.before === log.after) return
  const user = users.find((u) => u.id === me())
  masterAuditLogs.push({
    id: 100_001 + masterAuditLogs.length,
    at: new Date().toISOString(),
    reason: null,
    user: user ? { id: user.id, name: user.name } : null,
    ...log,
  })
}

const applicationOf = (partId: number): PartApplication =>
  partApplications.find((a) => a.partId === partId)?.application ?? {
    scope: 'ALL',
    powertrain: null,
    yearFrom: null,
    yearTo: null,
    vehicleTypeIds: [],
  }

function setApplication(partId: number, application: PartApplication) {
  const found = partApplications.find((a) => a.partId === partId)
  if (found) found.application = application
  else partApplications.push({ partId, application })
}

/** 백엔드 describeApplication과 같은 모양 */
const describeApplication = (a: PartApplication) =>
  [
    a.scope,
    a.powertrain,
    a.yearFrom == null && a.yearTo == null ? null : `${a.yearFrom ?? ''}~${a.yearTo ?? ''}`,
    vehicleTypes.filter((t) => a.vehicleTypeIds.includes(t.id)).map((t) => t.code).join(','),
  ]
    .filter(Boolean)
    .join(' ')

const partNumberView = (n: (typeof partNumbers)[number]) => {
  const part = partById(n.partId)!
  return {
    ...n,
    partCode: part.partCode,
    partName: part.partName,
    vendorName: vendors.find((v) => v.id === n.vendorId)?.name ?? null,
  }
}

async function editDoc(
  params: Record<string, unknown>,
  request: Request,
  edit: (doc: DocRecord, body: Record<string, unknown>) => Response | void,
) {
  await delay(250)
  const doc = findDoc(params.id)
  if (!doc) return fail(404, 'NOT_FOUND', '문서를 찾을 수 없습니다.')
  const body = (await request.json()) as Record<string, unknown>
  if (body.version !== doc.version) return stale()
  // 줄 삭제는 줄이 없어지므로 고치기 전에 찾아 둠
  const item = params.itemId != null ? doc.items.find((i) => i.id === Number(params.itemId)) : undefined
  const error = edit(doc, body)
  if (error) return error
  addAudit(doc, request.url, body, item)
  doc.version++
  refreshDerived(doc)
  return HttpResponse.json(toDetailDto(doc))
}

async function editItem(
  params: Record<string, unknown>,
  request: Request,
  edit: (doc: DocRecord, item: DocRecord['items'][number], body: Record<string, unknown>) => Response | void,
) {
  return editDoc(params, request, (doc, body) => {
    if (doc.status !== 'REVIEW_PENDING') return fail(409, 'NOT_REVIEW_PENDING', '검토 대기 문서만 고칠 수 있습니다.')
    const item = doc.items.find((i) => i.id === Number(params.itemId))
    if (!item) return fail(404, 'NOT_FOUND', '줄을 찾을 수 없습니다.')
    return edit(doc, item, body)
  })
}

function rememberAlias(rawName: string, kind: string) {
  aliases.push({
    id: aliases.length + 1,
    alias: rawName,
    partKind: kind,
    fixedCode: null,
    fixedVendor: null,
    source: 'OPERATION',
    active: true,
  })
}

function setKind(doc: DocRecord, item: DocRecord['items'][number], kind: string) {
  item.partKind = kind
  item.partId = null
  item.partCode = null
  item.partName = null
  const vehicle = vehicles.find((v) => v.plateNo === doc.plateNo)
  item.candidates = parts
    .filter((p) => p.partKind === kind)
    .map((p) => ({
      partId: p.partId,
      code: p.partCode,
      name: p.partName,
      fitsVehicle: doc.direction === 'OUT' && vehicle ? partFitsVehicle(p, vehicle) : null,
    }))
  item.mappingMethod = 'CANDIDATE_REQUIRED'
}

/**
 * 머리 정보(구분·차량·거래처)가 바뀐 뒤 줄 코드를 다시 정함(백엔드 CodeReresolver 흉내).
 * 부품종류를 아는 줄만: 출고는 차량에 맞는 코드가 하나면 그 코드, 차량이 없으면 차량 미확인, 그 밖에는 후보 선택.
 */
function reresolveLines(doc: DocRecord, only: (item: DocRecord['items'][number]) => boolean) {
  const vehicle = vehicles.find((v) => v.plateNo === doc.plateNo)
  for (const item of doc.items) {
    if (item.notPart || !item.partKind || !only(item)) continue
    const kind = item.partKind
    setKind(doc, item, kind)
    if (doc.direction === 'OUT' && !vehicle) {
      item.mappingMethod = 'VEHICLE_UNKNOWN'
      continue
    }
    const fitting = parts.filter(
      (p) => p.partKind === kind && (doc.direction === 'IN' || !vehicle || partFitsVehicle(p, vehicle)),
    )
    if (fitting.length !== 1) continue
    const [part] = fitting
    item.partId = part.partId
    item.partCode = part.partCode
    item.partName = part.partName
    item.mappingMethod = doc.direction === 'OUT' ? 'REGISTERED_WITH_VEHICLE' : 'REGISTERED_MATCH'
  }
}

/** 사람이 정하지 않은(확인이 필요한) 줄 */
const needsCheck = (item: DocRecord['items'][number]) =>
  ['CANDIDATE_REQUIRED', 'VEHICLE_UNKNOWN', 'NO_TYPE_CODE', 'AI_RECOMMENDED', 'NO_RECOMMENDATION', 'UNREGISTERED'].includes(
    item.mappingMethod ?? '',
  )

/** 머리 정보 수정 공통: 검토 대기 문서만 */
const editHeader = (
  params: Record<string, unknown>,
  request: Request,
  edit: (doc: DocRecord, body: Record<string, unknown>) => Response | void,
) =>
  editDoc(params, request, (doc, body) => {
    if (doc.status !== 'REVIEW_PENDING') return fail(409, 'NOT_EDITABLE', '검토 대기 문서만 고칠 수 있습니다.')
    return edit(doc, body)
  })

/** AI 추천을 승인한 줄(표준코드를 고르면 매핑방법이 AI 추천 승인이 됨) */
const approvedByAi = new Set<number>()

const vendorAliasNames = (v: (typeof vendors)[number]) => v.aliases.split(',').map((a) => a.trim()).filter(Boolean)

/** 표기마다 한 번 정한 id. 다른 표기를 지워도 바뀌지 않음 */
const vendorAliasIds = new Map<string, number>()
const vendorAliasId = (vendorId: number, alias: string) => {
  const key = `${vendorId}:${alias}`
  if (!vendorAliasIds.has(key)) vendorAliasIds.set(key, vendorAliasIds.size + 1)
  return vendorAliasIds.get(key)!
}

const vendorView = (v: (typeof vendors)[number]) => ({
  id: v.id,
  name: v.name,
  active: v.active,
  vatIncluded: v.vatIncluded,
  aliases: vendorAliasNames(v).map((alias) => ({ id: vendorAliasId(v.id, alias), alias })),
})

/** 내 정보: 역할에 맞는 자동 로그아웃 시간(설정값)을 함께 줌 */
const toMyInfo = (user: (typeof users)[number]) => {
  const key = `login.idle_minutes_${user.role === 'MECHANIC' ? 'mechanic' : 'admin'}`
  return { ...toUserResponse(user), idleMinutes: Number(settings.find((s) => s.key === key)!.value) }
}

/** 묶음 단위를 부품 칸으로 나눔 */
const packagingFields = (p?: Packaging) => ({
  unitsPerSet: p?.unit === 'SET' ? p.size! : undefined,
  containerCapacity: p?.unit && p.unit !== 'SET' ? p.size! : undefined,
  containerUnit: p?.unit && p.unit !== 'SET' ? p.unit : undefined,
})

export const handlers = [
  // 모든 요청 전에 자동 넘김 처리(응답을 돌려주지 않으므로 다음 핸들러로 이어짐)
  http.all(`${API}/*`, () => {
    autoForwardOverdue()
  }),

  /* ---------- 로그인 ---------- */

  http.get(`${API}/auth/login-options`, () => HttpResponse.json({ devLoginEnabled: true })),

  http.get(`${API}/auth/me`, () => {
    const user = users.find((u) => u.id === currentUserId)
    if (!user) return fail(401, 'UNAUTHORIZED', '로그인이 필요합니다.')
    return HttpResponse.json(toMyInfo(user))
  }),

  http.post(`${API}/auth/login`, async ({ request }) => {
    await delay(400)
    const { email } = (await request.json()) as { email: string; password?: string }
    const user = users.find((u) => u.email === email.trim().toLowerCase())
    if (!user) return fail(401, 'LOGIN_FAILED', '이메일 또는 비밀번호가 맞지 않습니다.')
    currentUserId = user.id
    // 목업은 개발 DB처럼 비밀번호를 확인하지 않고 바로 로그인(next: DONE)
    const body: LoginResponse = { next: 'DONE', user: toMyInfo(user) }
    return HttpResponse.json(body)
  }),

  // 목업은 비밀번호를 저장하지 않으므로 'wrong'만 틀린 비밀번호로 봄
  http.post(`${API}/auth/password/change`, async ({ request }) => {
    await delay(300)
    const user = users.find((u) => u.id === currentUserId)
    if (!user) return fail(401, 'UNAUTHORIZED', '로그인이 필요합니다.')
    const { currentPassword, newPassword } = (await request.json()) as { currentPassword: string; newPassword: string }
    if (currentPassword === 'wrong')
      return fail(401, 'LOGIN_FAILED', '지금 비밀번호가 맞지 않습니다. 1번 틀렸고, 5번 틀리면 잠깁니다.')
    if (newPassword.length < 8) return fail(400, 'PASSWORD_WEAK', '비밀번호는 8자 이상이어야 합니다.')
    if (newPassword === currentPassword) return fail(400, 'PASSWORD_SAME', '지금과 다른 비밀번호로 정해 주세요.')
    const body: LoginResponse = { next: 'DONE', user: toMyInfo(user) }
    return HttpResponse.json(body)
  }),

  http.post(`${API}/auth/logout`, () => {
    currentUserId = null
    return new HttpResponse(null, { status: 200 })
  }),

  /* ---------- 정비원: 근무조 ---------- */

  http.get(`${API}/shift/mine`, async () => {
    await delay(200)
    return HttpResponse.json([shiftStatus(me(), today()), shiftStatus(me(), toYmd(dayAt(-1)))])
  }),

  http.post(`${API}/shift/mine`, async ({ request }) => {
    await delay(400)
    const { shiftDate, result } = (await request.json()) as { shiftDate: string; result: ClosingResult }
    const status = shiftStatus(me(), shiftDate)
    if (deadlineOf(shiftDate).getTime() < Date.now()) return fail(409, 'CLOSING_EXPIRED', '마감 기한이 지났습니다.')
    if (result === 'NO_USAGE' && !status.canNoUsage)
      return fail(409, 'HAS_OUT', '이번 근무조에 출고 등록이 있어 "쓴 부품 없음"을 고를 수 없습니다.')
    if (result === 'REGISTERED_ALL' && !status.canRegisteredAll)
      return fail(409, 'CANNOT_CLOSE', '출고 등록이 없거나 처리하지 않은 반려·재촬영 요구 문서가 있습니다.')
    closings.set(closingKey(me(), shiftDate), result)
    return HttpResponse.json(shiftStatus(me(), shiftDate))
  }),

  /* ---------- 정비원: 내 문서 (/documents/:id 보다 먼저) ---------- */

  http.get(`${API}/documents/mine`, async () => {
    await delay(250)
    const mine = docs
      .filter((d) => d.registeredById === me())
      .sort((a, b) => b.registeredAt.localeCompare(a.registeredAt))
      .slice(0, 15)
    mine.forEach(advanceReading)
    return HttpResponse.json(mine.map(toMechanicDto))
  }),

  http.get(`${API}/documents/mine/rejected`, async () => {
    await delay(200)
    // 처리하지 않은 반려 문서 + AI 판독이 재촬영을 요구한 문서(정비원 홈 '다시 찍어야 할 문서')
    const list = docs
      .filter((d) => d.registeredById === me() && (isOpenRejected(d) || isOpenRetake(d)))
      .sort((a, b) => b.registeredAt.localeCompare(a.registeredAt))
    return HttpResponse.json(list.map(toMechanicDto))
  }),

  http.post(`${API}/documents/mine`, async ({ request }) => {
    await delay(700)
    const form = await request.formData()
    const doc = registerDoc(form.get('direction') as Direction, form.get('photo'))
    return HttpResponse.json(toMechanicDto(doc))
  }),

  http.get(`${API}/documents/mine/:id`, async ({ params }) => {
    await delay(200)
    const doc = myDoc(params.id)
    if (!doc) return fail(404, 'NOT_FOUND', '문서를 찾을 수 없습니다.')
    advanceReading(doc)
    return HttpResponse.json(toMechanicDto(doc))
  }),

  http.post(`${API}/documents/mine/:id/confirm`, async ({ params }) => {
    await delay(400)
    const doc = myDoc(params.id)
    if (!doc) return fail(404, 'NOT_FOUND', '문서를 찾을 수 없습니다.')
    if (doc.status !== 'MECHANIC_PENDING') return fail(409, 'NOT_MECHANIC_PENDING', '이미 처리된 문서입니다.')
    if (doc.retakeReason) return fail(409, 'RETAKE_REQUIRED', 'AI 판독이 다시 찍기를 요청한 문서입니다. 다시 찍거나 등록을 취소해 주세요.')
    doc.status = 'REVIEW_PENDING'
    doc.version++
    return HttpResponse.json(toMechanicDto(doc))
  }),

  http.post(`${API}/documents/mine/:id/cancel`, async ({ params }) => {
    await delay(400)
    const doc = myDoc(params.id)
    if (!doc) return fail(404, 'NOT_FOUND', '문서를 찾을 수 없습니다.')
    if (doc.status !== 'MECHANIC_PENDING') return fail(409, 'NOT_MECHANIC_PENDING', '이미 처리된 문서입니다.')
    doc.status = 'MECHANIC_CANCELLED'
    doc.version++
    // 반려 문서를 다시 찍은 문서를 취소하면 원래 반려 문서를 반려 미처리로 되돌림(다시 찍기·등록 취소를 다시 할 수 있게)
    const original = doc.reshootOf ? myDoc(String(doc.reshootOf)) : null
    if (original && original.status === 'REJECTED' && original.rejectResolution === 'RESHOT') {
      original.rejectResolution = null
      original.version++
    }
    return HttpResponse.json(toMechanicDto(doc))
  }),

  http.post(`${API}/documents/mine/:id/reread`, async ({ params }) => {
    await delay(400)
    const doc = myDoc(params.id)
    if (!doc) return fail(404, 'NOT_FOUND', '문서를 찾을 수 없습니다.')
    if (doc.status !== 'MECHANIC_PENDING') return fail(409, 'NOT_MECHANIC_PENDING', '이미 처리된 문서입니다.')
    if (doc.readStatus === 'WAITING' || doc.readStatus === 'READING')
      return fail(409, 'READ_IN_PROGRESS', '이미 판독 중입니다.')
    rereadStartedAt.set(doc.id, Date.now())
    doc.readStatus = 'WAITING'
    doc.mechanicDeadlineAt = null
    doc.version++
    refreshDerived(doc)
    return HttpResponse.json(toMechanicDto(doc))
  }),

  http.post(`${API}/documents/mine/:id/direction`, async ({ params, request }) => {
    await delay(400)
    const doc = myDoc(params.id)
    if (!doc) return fail(404, 'NOT_FOUND', '문서를 찾을 수 없습니다.')
    if (doc.status !== 'MECHANIC_PENDING') return fail(409, 'NOT_MECHANIC_PENDING', '이미 처리된 문서입니다.')
    const { direction } = (await request.json()) as { direction: Direction }
    if (direction !== doc.direction) {
      doc.direction = direction
      doc.version++
      refreshDerived(doc)
    }
    return HttpResponse.json(toMechanicDto(doc))
  }),

  http.post(`${API}/documents/mine/:id/withdraw`, async ({ params }) => {
    await delay(400)
    const doc = myDoc(params.id)
    if (doc && isOpenRetake(doc)) {
      doc.status = 'MECHANIC_CANCELLED'
      doc.version++
      return HttpResponse.json(toMechanicDto(doc))
    }
    if (!doc || !isOpenRejected(doc))
      return fail(409, 'NOT_OPEN_REJECTED', '처리하지 않은 반려·재촬영 요구 문서가 아닙니다.')
    doc.rejectResolution = 'WITHDRAWN'
    doc.version++
    return HttpResponse.json(toMechanicDto(doc))
  }),

  http.post(`${API}/documents/mine/:id/reshoot`, async ({ params, request }) => {
    await delay(700)
    const original = myDoc(params.id)
    if (!original || !(isOpenRejected(original) || isOpenRetake(original)))
      return fail(409, 'NOT_OPEN_REJECTED', '처리하지 않은 반려·재촬영 요구 문서가 아닙니다.')
    const form = await request.formData()
    const doc = registerDoc(original.direction, form.get('photo'), original.id)
    // 재촬영 요구 문서는 관리팀에 간 적이 없으므로 취소로 닫음. 반려 문서는 다시 촬영으로 기록
    if (isOpenRetake(original)) original.status = 'MECHANIC_CANCELLED'
    else original.rejectResolution = 'RESHOT'
    original.version++
    return HttpResponse.json(toMechanicDto(doc))
  }),

  /* ---------- 관리팀: 문서 ---------- */

  http.get(`${API}/documents`, async ({ request }) => {
    await delay(250)
    const params = new URL(request.url).searchParams
    const statuses = (params.getAll('status').flatMap((s) => s.split(',')) as DocStatus[]).filter(Boolean)
    const wanted = statuses.length ? statuses : ['REVIEW_PENDING']
    const direction = params.get('direction') as Direction | null
    // 등록한 정비원 id, 등록일 기간(끝일 포함). 비우면 거르지 않음(백엔드 PR #26)
    const registeredBy = params.get('registeredBy') ? Number(params.get('registeredBy')) : null
    const from = params.get('from')
    const to = params.get('to')
    const limit = Math.min(Math.max(Number(params.get('limit') ?? 200), 1), 500)
    const result = docs
      .filter((d) => wanted.includes(d.status) && (!direction || d.direction === direction))
      .filter((d) => registeredBy == null || d.registeredById === registeredBy)
      .filter((d) => (!from || d.registeredAt.slice(0, 10) >= from) && (!to || d.registeredAt.slice(0, 10) <= to))
      .sort((a, b) => b.registeredAt.localeCompare(a.registeredAt))
      .slice(0, limit)
    result.forEach(advanceReading)
    return HttpResponse.json(result.map(toSummaryDto))
  }),

  // 검토 목록의 한 페이지
  http.get(`${API}/documents/page`, async ({ request }) => {
    await delay(250)
    const params = new URL(request.url).searchParams
    const wanted = params.getAll('status').flatMap((s) => s.split(',')) as DocStatus[]
    const direction = params.get('direction')
    const keyword = (params.get('keyword') ?? '').trim().toLowerCase()
    const page = Math.max(0, Number(params.get('page') ?? 0))
    const size = Math.min(Math.max(1, Number(params.get('size') ?? 20)), 200)
    const found = docs
      .filter((d) => wanted.includes(d.status) && (!direction || d.direction === direction))
      .filter((d) => [d.docNo, d.vendorName, d.plateNo, d.registeredBy, d.docType].some((v) => v?.toLowerCase().includes(keyword)))
      .sort((a, b) => b.registeredAt.localeCompare(a.registeredAt) || b.id - a.id)
    const entries = found.slice(page * size, (page + 1) * size)
    entries.forEach(advanceReading)
    return HttpResponse.json({ totalCount: found.length, page, size, entries: entries.map(toSummaryDto) })
  }),

  http.get(`${API}/documents/:id`, async ({ params }) => {
    await delay(200)
    const doc = findDoc(params.id)
    if (!doc) return fail(404, 'NOT_FOUND', '문서를 찾을 수 없습니다.')
    advanceReading(doc)
    return HttpResponse.json(toDetailDto(doc))
  }),

  http.get(`${API}/documents/:id/audit-logs`, async ({ params }) => {
    await delay(200)
    const doc = findDoc(params.id)
    if (!doc) return fail(404, 'NOT_FOUND', '문서를 찾을 수 없습니다.')
    const registered: AuditLogView = {
      id: 0,
      at: new Date(doc.registeredAt).toISOString(),
      action: 'CREATE',
      actionLabel: '등록',
      targetType: 'DOCUMENT',
      targetId: doc.id,
      targetLabel: doc.docNo,
      field: null,
      before: null,
      after: null,
      reason: null,
      user: doc.registeredById ? { id: doc.registeredById, name: doc.registeredBy } : null,
    }
    // 최근 것부터
    return HttpResponse.json([...(auditLogs.get(doc.id) ?? [])].reverse().concat(registered))
  }),

  http.put(`${API}/documents/:id/direction`, ({ params, request }) =>
    editHeader(params, request, (doc, body) => {
      const direction = body.direction as Direction
      if (direction !== 'IN' && direction !== 'OUT') return fail(400, 'INVALID_INPUT', '구분이 올바르지 않습니다.')
      if (direction === doc.direction) return
      doc.direction = direction
      doc.docType = direction === 'IN' ? '거래명세서' : '정비일지'
      if (doc.readStatus === 'DONE') reresolveLines(doc, () => true)
    }),
  ),

  http.put(`${API}/documents/:id/vehicle`, ({ params, request }) =>
    editHeader(params, request, (doc, body) => {
      const vehicle = vehicles.find((v) => v.id === Number(body.vehicleId))
      if (!vehicle) return fail(404, 'NOT_FOUND', '차량을 찾을 수 없습니다.')
      if (doc.plateNo === vehicle.plateNo) return
      doc.plateNo = vehicle.plateNo
      // 관리팀이 차량을 직접 골랐으므로 끝 4자리 경고는 끔
      doc.plateLastDigits = false
      doc.vehicleLabel = `${vehicle.vehicleType} · ${vehicle.modelYear}년식`
      if (doc.direction === 'OUT') reresolveLines(doc, (i) => needsCheck(i) || i.mappingMethod === 'REGISTERED_WITH_VEHICLE')
    }),
  ),

  http.put(`${API}/documents/:id/header`, ({ params, request }) =>
    editHeader(params, request, (doc, body) => {
      const docDate = (body.docDate as string | null) ?? null
      // 관리팀이 일자를 고치면 서버가 붙인 연도가 아니므로 연도 보완 경고를 끔
      if (docDate !== doc.docDate) doc.yearFilled = false
      doc.docDate = docDate
      const vendorId = body.vendorId == null ? null : Number(body.vendorId)
      const vendor = vendorId == null ? null : vendors.find((v) => v.id === vendorId)
      if (vendorId != null && !vendor) return fail(404, 'NOT_FOUND', '거래처를 찾을 수 없습니다.')
      const name = vendor?.name ?? null
      if (name === doc.vendorName) return
      doc.vendorName = name
      if (doc.direction === 'IN') reresolveLines(doc, needsCheck)
    }),
  ),

  http.put(`${API}/documents/:id/items/:itemId/not-part`, ({ params, request }) =>
    editItem(params, request, (_doc, item, body) => {
      item.notPart = Boolean(body.notPart)
    }),
  ),

  http.post(`${API}/documents/:id/items/:itemId/recommendation`, ({ params, request }) =>
    editItem(params, request, (doc, item, body) => {
      const kind = String(body.kindName)
      if (!item.recommendations.includes(kind)) return fail(400, 'INVALID_INPUT', '추천에 없는 부품종류입니다.')
      setKind(doc, item, kind)
      approvedByAi.add(item.id)
    }),
  ),

  http.put(`${API}/documents/:id/items/:itemId/kind`, ({ params, request }) =>
    editItem(params, request, (doc, item, body) => {
      const kind = partKinds.find((k) => k.id === Number(body.partKindId))
      if (!kind) return fail(404, 'NOT_FOUND', '부품종류를 찾을 수 없습니다.')
      setKind(doc, item, kind.name)
      approvedByAi.delete(item.id)
      if (body.remember) rememberAlias(item.rawName, kind.name)
    }),
  ),

  http.put(`${API}/documents/:id/items/:itemId/part`, ({ params, request }) =>
    editItem(params, request, (_doc, item, body) => {
      const part = partById(Number(body.partId))
      if (!part) return fail(404, 'NOT_FOUND', '부품을 찾을 수 없습니다.')
      item.partId = part.partId
      item.partCode = part.partCode
      item.partName = part.partName
      item.partKind = part.partKind
      item.mappingMethod = approvedByAi.has(item.id) ? 'AI_APPROVED' : 'MANAGER_SELECTED'
      if (body.remember) rememberAlias(item.rawName, part.partKind)
    }),
  ),

  http.put(`${API}/documents/:id/items/:itemId/values`, ({ params, request }) =>
    editItem(params, request, (_doc, item, body) => {
      item.quantity = (body.quantity as number | null) ?? null
      item.unitPrice = (body.unitPrice as number | null) ?? null
    }),
  ),

  http.put(`${API}/documents/:id/items/:itemId/unit`, ({ params, request }) =>
    editItem(params, request, (_doc, item, body) => {
      if (item.unitsPerSet == null && !item.stockUnit)
        return fail(400, 'NOT_SET_PART', 'SET나 용량으로 환산하는 부품이 아니라 단위를 고를 수 없습니다.')
      const before = unitFactor(item)
      item.unit = body.unit as UnitKind
      item.unitFactor = item.unit === 'CONTAINER' ? (item.containerCapacity ?? 1) : 1
      Object.assign(item, convertValues(item, before, unitFactor(item), item.stockUnit))
    }),
  ),

  http.post(`${API}/documents/:id/items`, ({ params, request }) =>
    editDoc(params, request, (doc, body) => {
      if (doc.status !== 'REVIEW_PENDING') return fail(409, 'NOT_REVIEW_PENDING', '검토 대기 문서만 고칠 수 있습니다.')
      if (doc.readStatus === 'WAITING' || doc.readStatus === 'READING')
        return fail(409, 'READ_IN_PROGRESS', '판독이 끝난 뒤 줄을 추가할 수 있습니다.')
      const rawName = String(body.rawName ?? '').trim()
      if (!rawName) return fail(400, 'NAME_REQUIRED', '품명을 입력하세요.')
      const quantity = (body.quantity as number | null) ?? null
      const unitPrice = (body.unitPrice as number | null) ?? null
      if ((quantity ?? 0) < 0 || (unitPrice ?? 0) < 0) return fail(400, 'NEGATIVE_VALUE', '수량과 단가는 0 이상이어야 합니다.')
      const rawPartNo = String(body.rawPartNo ?? '').trim() || undefined
      // 등록된 별칭이면 부품종류를 정하고 후보를 고르게 함, 아니면 미등록 품명
      const alias = aliases.find((a) => a.active && a.alias.replace(/\s/g, '') === rawName.replace(/\s/g, ''))
      const [item] = buildItems(
        [
          {
            raw: rawName,
            partNo: rawPartNo,
            method: alias ? 'CANDIDATE_REQUIRED' : 'UNREGISTERED',
            kind: alias?.partKind,
            qty: quantity,
            price: unitPrice,
          },
        ],
        doc.direction,
        doc.plateNo,
      )
      item.lineNo = Math.max(0, ...doc.items.map((i) => i.lineNo)) + 1
      doc.items.push(item)
      if (doc.readStatus === 'FAILED') doc.readStatus = 'DONE'
    }),
  ),

  http.post(`${API}/documents/:id/items/:itemId/remove`, ({ params, request }) =>
    editItem(params, request, (doc, item, body) => {
      if (!String(body.reason ?? '').trim()) return fail(400, 'REASON_REQUIRED', '품목을 삭제하는 사유를 입력하세요.')
      doc.items = doc.items.filter((i) => i !== item)
    }),
  ),

  http.post(`${API}/documents/:id/reread`, ({ params, request }) =>
    editDoc(params, request, (doc) => {
      if (doc.status !== 'REVIEW_PENDING')
        return fail(409, 'NOT_EDITABLE', '검토 대기 문서만 고칠 수 있습니다. 확정 문서는 승인 취소한 뒤 고치세요.')
      if (doc.readStatus === 'WAITING' || doc.readStatus === 'READING')
        return fail(409, 'READ_IN_PROGRESS', '이미 판독 중입니다.')
      doc.readStatus = 'WAITING'
      rereadStartedAt.set(doc.id, Date.now())
    }),
  ),

  http.post(`${API}/documents/:id/reresolve`, ({ params, request }) =>
    editDoc(params, request, (doc) => {
      if (doc.status !== 'REVIEW_PENDING') return fail(409, 'NOT_EDITABLE', '검토 대기 문서만 고칠 수 있습니다.')
      if (doc.readStatus !== 'DONE') return fail(409, 'READ_NOT_DONE', '판독이 끝난 문서만 코드를 다시 정할 수 있습니다.')
      // 사람이 고른 줄은 그대로 두고, 고정 코드가 있는 별칭만 다시 연결함(실제 서버는 전체 규칙을 다시 돌림)
      for (const item of doc.items) {
        if (item.mappingMethod === 'MANAGER_SELECTED' || item.mappingMethod === 'AI_APPROVED') continue
        const alias = aliases.find((a) => a.active && a.alias === item.rawName && a.fixedCode)
        const part = alias?.fixedCode ? partByCode(alias.fixedCode) : undefined
        if (!part) continue
        Object.assign(item, {
          partKind: part.partKind,
          partId: part.partId,
          partCode: part.partCode,
          partName: part.partName,
          mappingMethod: 'REGISTERED_MATCH',
        })
      }
    }),
  ),

  http.post(`${API}/documents/:id/approve`, ({ params, request }) =>
    editDoc(params, request, (doc) => {
      if (doc.status !== 'REVIEW_PENDING') return fail(409, 'NOT_REVIEW_PENDING', '검토 대기 문서만 승인할 수 있습니다.')
      refreshDerived(doc)
      if (!doc.canApprove) return fail(409, 'NOT_APPROVABLE', '승인을 막는 확인 항목이 남아 있습니다.')
      applyDoc(doc, 1)
      doc.status = 'CONFIRMED'
      doc.approvedBy = users.find((u) => u.id === currentUserId)?.name ?? '현은지'
      doc.approvedAt = isoLocal(new Date())
    }),
  ),

  http.post(`${API}/documents/:id/reject`, ({ params, request }) =>
    editDoc(params, request, (doc, body) => {
      if (doc.status !== 'REVIEW_PENDING') return fail(409, 'NOT_REVIEW_PENDING', '검토 대기 문서만 반려할 수 있습니다.')
      const reason = String(body.reason ?? '').trim()
      if (!reason) return fail(400, 'REASON_REQUIRED', '반려 사유를 입력하세요. 정비원에게 그대로 보입니다.')
      doc.status = 'REJECTED'
      doc.rejectReason = reason
      doc.rejectResolution = null
    }),
  ),

  http.post(`${API}/documents/:id/unapprove`, ({ params, request }) =>
    editDoc(params, request, (doc, body) => {
      if (doc.status !== 'CONFIRMED') return fail(409, 'NOT_CONFIRMED', '확정된 문서만 승인 취소할 수 있습니다.')
      if (!String(body.reason ?? '').trim()) return fail(400, 'REASON_REQUIRED', '승인 취소 사유를 입력하세요.')
      applyDoc(doc, -1)
      doc.status = 'REVIEW_PENDING'
      doc.approvedBy = null
      doc.approvedAt = null
    }),
  ),

  /* ---------- 사진 ---------- */

  http.get(`${API}/photos/:id`, async ({ params }) => {
    const doc = findDoc(params.id)
    if (!doc?.photoUrl) return fail(404, 'NOT_FOUND', '사진을 찾을 수 없습니다.')
    const photo = await fetch(bypass(new URL(doc.photoUrl, location.href)))
    return new HttpResponse(await photo.blob(), { headers: { 'Content-Type': 'image/jpeg' } })
  }),

  /* ---------- 재고 ---------- */

  http.get(`${API}/stock`, async ({ request }) => {
    await delay(250)
    const vehicleId = Number(new URL(request.url).searchParams.get('vehicleId') ?? 0)
    const vehicle = vehicles.find((v) => v.id === vehicleId)
    const list = vehicle ? parts.filter((p) => partFitsVehicle(p, vehicle)) : parts
    return HttpResponse.json(list.map(toStockRow))
  }),

  // 백엔드는 .xlsx(시트 '재고 현황')를 주지만 목업은 엑셀을 못 만들어 같은 열의 CSV로 줌
  http.get(`${API}/stock/excel`, async ({ request }) => {
    await delay(400)
    const vehicleId = Number(new URL(request.url).searchParams.get('vehicleId') ?? 0)
    const vehicle = vehicles.find((v) => v.id === vehicleId)
    const list = (vehicle ? parts.filter((p) => partFitsVehicle(p, vehicle)) : parts).map(toStockRow)
    const header = ['표준코드', '품명', '부품종류', '단위', '기초재고', '입고', '출고', '조정', '현재고', '안전재고', '상태', '사용']
    const rows = list.map((r) => [
      r.code, r.name, r.kindName, r.unit, r.opening, r.confirmedIn, r.confirmedOut, r.adjusted, r.onHand, r.safetyStock, r.statusLabel, r.active ? '사용' : '중지',
    ])
    const fileName = `재고현황_${new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })}.csv`
    return new HttpResponse(toCsv([header, ...rows]), {
      headers: {
        'Content-Type': 'text/csv; charset=UTF-8',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      },
    })
  }),

  http.post(`${API}/stock/:partId/adjustments`, async ({ params, request }) => {
    await delay(250)
    const user = users.find((u) => u.id === me())
    if (user?.role !== 'SERVER_ADMIN') return fail(403, 'FORBIDDEN', '이 기능을 쓸 권한이 없습니다.')
    const part = partById(Number(params.partId))
    if (!part) return fail(404, 'NOT_FOUND', '표준코드를 찾을 수 없습니다.')
    const body = (await request.json()) as { onHand: number; expectedOnHand: number; reason: string }
    if (body.onHand < 0) return fail(400, 'NEGATIVE_VALUE', '수량은 0 이상으로 입력하세요.')
    if (!body.reason?.trim()) return fail(400, 'REASON_REQUIRED', '재고를 수정하는 사유를 입력하세요.')
    if (body.expectedOnHand !== part.onHand)
      return fail(409, 'STOCK_CHANGED', `그사이 재고가 ${part.onHand}(으)로 바뀌었습니다. 새 재고를 확인한 뒤 다시 시도하세요.`)
    const quantity = body.onHand - part.onHand
    if (quantity === 0) return fail(400, 'SAME_QUANTITY', '지금 재고와 같은 수량입니다.')
    stockAdjustments.push({
      partId: part.partId,
      quantity,
      before: part.onHand,
      after: body.onHand,
      reason: body.reason.trim(),
      adjustedBy: user.name,
      adjustedAt: new Date().toISOString(),
    })
    part.adjusted += quantity
    part.onHand = body.onHand
    part.status = stockStatus(part.onHand, part.safetyStock)
    return HttpResponse.json(toStockRow(part))
  }),

  // 재고 파일 미리보기(목업은 CSV만 읽음). 저장하지 않음
  http.post(`${API}/stock/import/preview`, async ({ request }) => {
    await delay(400)
    if (!isServerAdmin()) return serverAdminRequired()
    const file = (await request.formData()).get('file')
    if (!(file instanceof File)) return fail(400, 'FILE_REQUIRED', '파일을 골라 주세요.')
    if (!file.name.toLowerCase().endsWith('.csv')) return fail(400, 'FILE_TYPE', '목업에서는 CSV 파일만 읽습니다.')
    const [head = [], ...lines] = parseCsv(await file.text())
    const columns = head.map((c) => c.trim())
    const codeAt = columns.indexOf('표준코드')
    const quantityAt = columns.includes('수량') ? columns.indexOf('수량') : columns.indexOf('현재고')
    const reasonAt = columns.indexOf('사유')
    if (codeAt < 0 || quantityAt < 0)
      return fail(400, 'COLUMNS_MISSING', "첫 줄에 '표준코드' 열과 '수량'(또는 '현재고') 열이 있어야 합니다.")
    const seen = new Set<string>()
    const rows = lines.map((cells, i): StockImportRow => {
      const code = cells[codeAt]?.trim() || null
      const part = parts.find((p) => p.partCode === code?.toUpperCase())
      const text = (cells[quantityAt] ?? '').trim().replaceAll(',', '')
      const after = /^[+-]?\d+(\.\d*)?$/.test(text) ? Number(text) : null
      const same = part != null && after === part.onHand
      const error = !code
        ? '표준코드가 비어 있습니다.'
        : seen.has(code.toUpperCase())
          ? '앞 줄과 같은 표준코드입니다.'
          : !part
            ? '등록되지 않은 표준코드입니다.'
            : after == null
              ? '수량이 비어 있거나 숫자가 아닙니다.'
              : after < 0 && !same
                ? '수량은 0 이상으로 입력하세요.'
                : null
      if (code) seen.add(code.toUpperCase())
      return {
        lineNo: i + 2,
        code: part?.partCode ?? code,
        partId: part?.partId ?? null,
        name: part?.partName ?? null,
        unit: part?.unit ?? null,
        before: part?.onHand ?? null,
        after,
        reason: reasonAt < 0 ? null : cells[reasonAt]?.trim() || null,
        status: error ? 'ERROR' : same ? 'SAME' : 'CHANGE',
        error,
      }
    })
    const count = (status: StockImportRow['status']) => rows.filter((r) => r.status === status).length
    return HttpResponse.json({
      fileName: file.name,
      changed: count('CHANGE'),
      same: count('SAME'),
      errors: count('ERROR'),
      rows,
    } satisfies StockImportPreview)
  }),

  // 여러 품목 한꺼번에 조정. 하나라도 안 되면 모두 저장하지 않음
  http.post(`${API}/stock/adjustments`, async ({ request }) => {
    await delay(400)
    const user = users.find((u) => u.id === me())
    if (user?.role !== 'SERVER_ADMIN') return serverAdminRequired()
    const { items } = (await request.json()) as {
      items: { partId: number; onHand: number; expectedOnHand: number; reason: string }[]
    }
    for (const i of items) {
      const part = partById(i.partId)
      if (!part) return fail(404, 'NOT_FOUND', '표준코드를 찾을 수 없습니다.')
      if (!i.reason?.trim()) return fail(400, 'REASON_REQUIRED', `${part.partCode}: 재고를 수정하는 사유를 입력하세요.`)
      if (i.expectedOnHand !== part.onHand)
        return fail(409, 'STOCK_CHANGED', `${part.partCode}: 그사이 재고가 ${part.onHand}(으)로 바뀌었습니다.`)
    }
    for (const i of items) {
      const part = partById(i.partId)!
      const quantity = i.onHand - part.onHand
      stockAdjustments.push({
        partId: part.partId,
        quantity,
        before: part.onHand,
        after: i.onHand,
        reason: i.reason.trim(),
        adjustedBy: user.name,
        adjustedAt: new Date().toISOString(),
      })
      part.adjusted += quantity
      part.onHand = i.onHand
      part.status = stockStatus(part.onHand, part.safetyStock)
    }
    return HttpResponse.json({ adjusted: items.length })
  }),

  // 재고 수정 이력(모든 품목, 최근 것부터)
  http.get(`${API}/stock/adjustments`, async ({ request }) => {
    await delay(250)
    const q = new URL(request.url).searchParams
    const from = q.get('from') ?? '0000-01-01'
    const to = q.get('to') ?? '9999-12-31'
    const keyword = (q.get('keyword') ?? '').trim().toLowerCase()
    const page = Math.max(0, Number(q.get('page') ?? 0))
    const size = Math.min(Math.max(1, Number(q.get('size') ?? 50)), 200)
    const found = stockAdjustments
      .map((a, i) => {
        const part = partById(a.partId)!
        return { ...a, id: i + 1, partCode: part.partCode, partName: part.partName, unit: part.unit }
      })
      .filter((a) => {
        const day = toYmd(new Date(a.adjustedAt))
        return (
          day >= from &&
          day <= to &&
          [a.partCode, a.partName, a.reason, a.adjustedBy].some((v) => v.toLowerCase().includes(keyword))
        )
      })
      .reverse()
    return HttpResponse.json({
      from,
      to,
      totalCount: found.length,
      page,
      size,
      entries: found.slice(page * size, (page + 1) * size),
    })
  }),

  // 승인된 문서의 그 코드 줄과 재고 조정, 기간은 승인일·조정일 기준
  http.get(`${API}/stock/:partId/history`, async ({ params, request }) => {
    await delay(250)
    const part = partById(Number(params.partId))
    if (!part) return fail(404, 'NOT_FOUND', '표준코드를 찾을 수 없습니다.')
    const q = new URL(request.url).searchParams
    const from = q.get('from') ?? '0000-01-01'
    const to = q.get('to') ?? '9999-12-31'
    const page = Math.max(0, Number(q.get('page') ?? 0))
    const size = Math.min(Math.max(1, Number(q.get('size') ?? 50)), 200)

    // 전체 이력(최신순). 각 줄의 잔량은 현재고에서 거꾸로 계산(누적 입출고가 확정 문서와 같으므로 맨 아래는 기초재고)
    const fromDocs = docs
      .filter((d) => d.status === 'CONFIRMED' && d.approvedAt)
      .flatMap((d) =>
        d.items
          .filter((i) => !i.notPart && i.partCode === part.partCode && i.quantity)
          .map((i) => ({
            documentId: d.id,
            docNo: d.docNo,
            direction: d.direction,
            docDate: d.docDate,
            approvedAt: new Date(d.approvedAt!).toISOString(),
            day: toYmd(new Date(d.approvedAt!)),
            vendorName: d.vendorName,
            plateNo: d.plateNo,
            quantity: i.quantity!,
            unitPrice: d.direction === 'IN' ? i.unitPrice : null,
            vatIncluded: d.direction === 'IN' && d.vatIncluded,
            amountWithVat:
              d.direction === 'IN' && i.unitPrice != null
                ? vatAmounts(i.quantity! * i.unitPrice, d.vatIncluded).withVat
                : null,
            reason: null,
            adjustedBy: null,
          })),
      )
    const fromAdjustments = stockAdjustments
      .filter((a) => a.partId === part.partId)
      .map((a) => ({
        documentId: null,
        docNo: null,
        direction: null,
        docDate: null,
        approvedAt: a.adjustedAt,
        day: toYmd(new Date(a.adjustedAt)),
        vendorName: null,
        plateNo: null,
        quantity: a.quantity,
        unitPrice: null,
        vatIncluded: false,
        amountWithVat: null,
        reason: a.reason,
        adjustedBy: a.adjustedBy,
      }))
    const all = [...fromAdjustments, ...fromDocs].sort((a, b) => b.approvedAt.localeCompare(a.approvedAt))
    let balance = part.onHand
    const withBalance = all.map((e) => {
      const row = { ...e, balanceAfter: balance }
      balance -= signed(e)
      return row
    })

    const inRange = withBalance.filter((e) => e.day >= from && e.day <= to)
    const after = withBalance.filter((e) => e.day > to)
    const endBalance = after.length ? after.at(-1)!.balanceAfter - signed(after.at(-1)!) : part.onHand
    const inQuantity = inRange.filter((e) => e.direction === 'IN').reduce((s, e) => s + e.quantity, 0)
    const adjustedQuantity = inRange.filter((e) => e.direction === null).reduce((s, e) => s + e.quantity, 0)
    const outQuantity = inRange.filter((e) => e.direction === 'OUT').reduce((s, e) => s + e.quantity, 0)
    return HttpResponse.json({
      partId: part.partId,
      code: part.partCode,
      name: part.partName,
      unit: part.unit,
      from,
      to,
      startBalance: endBalance - inQuantity + outQuantity - adjustedQuantity,
      endBalance,
      inQuantity,
      outQuantity,
      adjustedQuantity,
      inAmount: inRange.reduce((s, e) => s + vatAmounts((e.unitPrice ?? 0) * e.quantity, e.vatIncluded).supply, 0),
      inAmountWithVat: inRange.reduce((s, e) => s + (e.amountWithVat ?? 0), 0),
      totalCount: inRange.length,
      page,
      size,
      entries: inRange.slice(page * size, (page + 1) * size).map(({ day: _day, ...e }) => e),
    })
  }),

  http.get(`${API}/stock/alerts`, async () => {
    await delay(200)
    return HttpResponse.json(lowStocks())
  }),

  http.get(`${API}/stock/alerts/:partId`, async ({ params }) => {
    await delay(200)
    const part = partById(Number(params.partId))
    if (!part) return fail(404, 'NOT_FOUND', '표준코드을(를) 찾을 수 없습니다.')
    if (part.status === 'NORMAL')
      return fail(404, 'NOT_IN_ALERTS', '지금은 부족·음수 재고가 아닌 품목입니다.')
    return HttpResponse.json({
      partId: part.partId,
      code: part.partCode,
      name: part.partName,
      unit: part.unit,
      vendors: partPurchases(part.partCode),
      partNumbers: partNumbers
        .filter((n) => n.partId === part.partId)
        .map((n) => ({ partNo: n.partNo, vendorName: vendors.find((v) => v.id === n.vendorId)?.name ?? null })),
    } satisfies StockAlertDetail)
  }),

  /* ---------- 리포트 ---------- */

  http.get(`${API}/report/dashboard`, async () => {
    const approvedInToday = () => docs.filter((d) => d.direction === 'IN' && d.approvedAt && isToday(d.approvedAt))
    await delay(300)
    const todays = docs.filter((d) => isToday(d.registeredAt) && d.status !== 'MECHANIC_CANCELLED')
    const review = docs.filter((d) => d.status === 'REVIEW_PENDING')
    const low = lowStocks()
    const approvable = review.filter((d) => d.canApprove).length
    const data: Dashboard = {
      today: {
        date: today(),
        approved: docs.filter((d) => d.approvedAt && isToday(d.approvedAt)).length,
        rejected: 0,
        inAmount: approvedInToday().reduce((sum, d) => sum + vatAmounts(d.amount ?? 0, d.vatIncluded).supply, 0),
        inAmountWithVat: approvedInToday().reduce((sum, d) => sum + vatAmounts(d.amount ?? 0, d.vatIncluded).withVat, 0),
        registeredIn: todays.filter((d) => d.direction === 'IN').length,
        registeredOut: todays.filter((d) => d.direction === 'OUT').length,
      },
      reviewPending: review.length,
      reviewApprovable: approvable,
      reviewBlocked: review.length - approvable,
      autoForwarded: review.filter((d) => d.autoForwarded).length,
      readFailed: docs.filter((d) => d.readStatus === 'FAILED').length,
      mechanicPending: docs.filter((d) => d.status === 'MECHANIC_PENDING').length,
      openRejected: docs.filter((d) => d.status === 'REJECTED' && !d.rejectResolution).length,
      unclosedShifts: week().reduce((sum, row) => sum + row.days.filter((d) => d.state === 'UNCLOSED').length, 0),
      checkDocuments: 0,
      stockNegative: low.filter((s) => s.status === 'NEGATIVE').length,
      stockShortage: low.filter((s) => s.status === 'SHORTAGE').length,
      readingJobsWaiting: 0,
      trend: Array.from({ length: 7 }, (_, i) => {
        const date = toYmd(dayAt(i - 6))
        const day = docs.filter((d) => d.registeredAt.startsWith(date))
        return {
          date,
          in: day.filter((d) => d.direction === 'IN').length,
          out: day.filter((d) => d.direction === 'OUT').length,
        }
      }),
      week: week(),
      stockAlerts: low,
    }
    return HttpResponse.json(data)
  }),

  http.get(`${API}/report/settlement`, async ({ request }) => {
    await delay(400)
    const params = new URL(request.url).searchParams
    return HttpResponse.json(settle(params.get('from') ?? '0000-00-00', params.get('to') ?? '9999-99-99'))
  }),

  // 백엔드는 .xlsx 7개 시트를 주지만 목업은 엑셀을 못 만들어 요약·코드별·거래처별·증빙 문서를 CSV 한 파일에 이어 붙임
  http.get(`${API}/report/settlement/excel`, async ({ request }) => {
    await delay(500)
    const params = new URL(request.url).searchParams
    const from = params.get('from') ?? '0000-00-00'
    const to = params.get('to') ?? '9999-99-99'
    const s = settle(from, to)
    const SEP = '(부가세 별도)'
    const rows: unknown[][] = [
      ['[요약]'],
      ['항목', '값'],
      ['기간', `${from} ~ ${to}`],
      ['확정 문서 수', s.documents.length],
      [`입고 금액 합계${SEP}`, s.totalInAmount],
      ['부가세(10%)', vatOf(s.totalInAmount)],
      ['입고 금액 합계(부가세 포함)', withVat(s.totalInAmount)],
      ['확정되지 않은 문서 수(이 결산에 빠져 있음)', s.unconfirmedCount],
      [],
      ['[코드별]'],
      ['표준코드', '품명', '부품종류', '단위', '기간 시작 재고', '입고', '출고', '기간 끝 재고', `입고금액${SEP}`],
      ...s.byPart.map((p) => [p.code, p.name, p.kindName, p.unit, p.start, p.in, p.out, p.end, p.inAmount]),
      [],
      ['[거래처별]'],
      ['거래처', '문서 수', `입고금액${SEP}`, '부가세(10%)', '입고금액(부가세 포함)'],
      ...s.byVendor.map((v) => [v.vendorName, v.documentCount, v.amount, vatOf(v.amount), withVat(v.amount)]),
      [],
      ['[증빙 문서]'],
      ['문서번호', '구분', '서류 일자', '거래처', '차량번호', `금액${SEP}`],
      ...s.documents.map((d) => [d.docNo, d.direction === 'IN' ? '입고' : '출고', d.day, d.vendorName, d.plateNo, d.amount]),
    ]
    const fileName = `결산_${from}_${to}.csv`
    return new HttpResponse(toCsv(rows), {
      headers: {
        'Content-Type': 'text/csv; charset=UTF-8',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      },
    })
  }),

  /* ---------- 기준 정보 ---------- */

  /* ---------- 기준 정보 파일 (/master/vehicles 보다 먼저) ---------- */

  http.get(`${API}/master/csv/:type`, ({ params }) => {
    const { fileName, text } = exportCsv(params.type as MasterCsvType)
    return new HttpResponse(text, {
      headers: {
        'Content-Type': 'text/csv; charset=UTF-8',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      },
    })
  }),

  ...(['/preview', ''] as const).map((suffix) =>
    http.post(`${API}/master/csv/:type${suffix}`, async ({ params, request }) => {
      await delay(500)
      if (!isServerAdmin()) return serverAdminRequired()
      const file = (await request.formData()).get('file')
      if (!(file instanceof File)) return fail(400, 'FILE_REQUIRED', '파일을 골라 주세요.')
      try {
        return HttpResponse.json(await importFile(params.type as MasterCsvType, file, suffix === ''))
      } catch (e) {
        if (e instanceof ImportError) return fail(400, e.code, e.message)
        throw e
      }
    }),
  ),

  /* ---------- 기존 기록 정리 ---------- */

  http.post(`${API}/import/preview`, async ({ request }) => {
    await delay(400)
    if (!isServerAdmin()) return serverAdminRequired()
    const file = (await request.formData()).get('file')
    if (!(file instanceof File)) return fail(400, 'FILE_REQUIRED', '파일을 골라 주세요.')
    return importCall(() => legacy.previewFile(file))
  }),

  http.post(`${API}/import/candidates`, async ({ request }) => {
    await delay(600)
    if (!isServerAdmin()) return serverAdminRequired()
    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File)) return fail(400, 'FILE_REQUIRED', '파일을 골라 주세요.')
    const nameColumn = String(form.get('nameColumn') ?? '')
    const partNoColumn = form.get('partNoColumn')
    return importCall(() => legacy.createCandidates(file, nameColumn, partNoColumn ? String(partNoColumn) : null))
  }),

  http.get(`${API}/import/candidates`, async ({ request }) => {
    await delay(200)
    if (!isServerAdmin()) return serverAdminRequired()
    const status = new URL(request.url).searchParams.get('status') ?? 'PENDING'
    if (!['PENDING', 'REGISTERED', 'EXCLUDED'].includes(status))
      return fail(400, 'INVALID_INPUT', '상태 값이 올바르지 않습니다.')
    return HttpResponse.json(legacy.groups(status as 'PENDING'))
  }),

  http.post(`${API}/import/candidates/suggest`, async () => {
    await delay(900)
    if (!isServerAdmin()) return serverAdminRequired()
    return HttpResponse.json(legacy.suggest())
  }),

  http.post(`${API}/import/candidates/:action`, async ({ params, request }) => {
    await delay(300)
    if (!isServerAdmin()) return serverAdminRequired()
    const body = (await request.json()) as { ids?: unknown; partKindId?: unknown; reason?: unknown }
    return importCall(() => {
      if (params.action === 'register') return { count: legacy.register(body.ids, body.partKindId) }
      if (params.action === 'exclude') return { count: legacy.exclude(body.ids, body.reason) }
      if (params.action === 'restore') return { count: legacy.restore(body.ids) }
      throw new ImportError('NOT_FOUND', '없는 주소입니다.')
    })
  }),

  http.get(`${API}/master/vehicle-types`, () =>
    HttpResponse.json(vehicleTypes),
  ),
  http.get(`${API}/master/vehicles`, () =>
    HttpResponse.json(
      vehicles.map((v) => ({
        id: v.id,
        plateNo: v.plateNo,
        typeId: v.typeId,
        typeCode: v.vehicleType,
        typeName: v.vehicleType,
        powertrain: v.powertrain,
        modelYear: v.modelYear,
        active: v.active,
      })),
    ),
  ),

  /* ---------- 기준 정보 추가 (백엔드 MasterAdminService.create*와 같은 검사) ---------- */

  http.get(`${API}/master/parts/next-code`, ({ request }) => {
    const prefix = new URL(request.url).searchParams.get('prefix')?.trim() ?? ''
    if (!/^[A-Z]{3}-[A-Z0-9]{2,3}$/.test(prefix))
      return fail(400, 'INVALID_PREFIX', '부품군-적용 형식으로 입력하세요(예: BRK-D1).')
    const max = Math.max(
      0,
      ...parts.filter((p) => p.partCode.startsWith(`${prefix}-`)).map((p) => Number(p.partCode.split('-')[2]) || 0),
    )
    return HttpResponse.json({ code: `${prefix}-${String(max + 1).padStart(3, '0')}` })
  }),

  http.post(`${API}/master/aliases`, async ({ request }) => {
    await delay(300)
    const body = (await request.json()) as {
      aliasText: string
      partKindId: number
      fixedPartId: number | null
      fixedVendorId: number | null
    }
    const text = body.aliasText?.trim()
    if (!text) return fail(400, 'ALIAS_REQUIRED', '별칭 표기를 입력하세요.')
    const kind = partKinds.find((k) => k.id === body.partKindId)
    if (!kind) return fail(404, 'NOT_FOUND', '부품종류를 찾을 수 없습니다.')
    const fixed = body.fixedPartId == null ? null : partById(body.fixedPartId)
    if (body.fixedPartId != null && !fixed) return fail(404, 'NOT_FOUND', '부품을 찾을 수 없습니다.')
    if (fixed && fixed.partKind !== kind.name)
      return fail(400, 'FIXED_PART_KIND', '고정 코드는 고른 부품종류의 부품이어야 합니다.')
    const vendor = body.fixedVendorId == null ? null : vendors.find((v) => v.id === body.fixedVendorId)
    if (body.fixedVendorId != null && !vendor) return fail(404, 'NOT_FOUND', '거래처를 찾을 수 없습니다.')
    const normalized = text.replace(/\s/g, '')
    if (aliases.some((a) => a.alias.replace(/\s/g, '') === normalized && a.fixedVendor === (vendor?.name ?? null)))
      return fail(409, 'ALIAS_EXISTS', '같은 표기(같은 고정거래처)의 별칭이 이미 있습니다.')
    const id = Math.max(0, ...aliases.map((a) => a.id)) + 1
    aliases.push({
      id,
      alias: text,
      partKind: kind.name,
      fixedCode: fixed?.partCode ?? null,
      fixedVendor: vendor?.name ?? null,
      source: 'OPERATION',
      active: true,
    })
    return HttpResponse.json({ id })
  }),

  http.post(`${API}/master/parts`, async ({ request }) => {
    await delay(300)
    const body = (await request.json()) as {
      code: string
      name: string
      partKindId: number
      scope: string | null
      powertrain: string | null
      yearFrom: number | null
      yearTo: number | null
      vehicleTypeIds: number[]
      unit: string
      safetyStock: number
      openingStock?: number
      lastPrice: number | null
      packaging?: Packaging
    }
    const code = body.code?.trim() ?? ''
    if (!/^[A-Z]{3}-[A-Z0-9]{2,3}-\d{3}$/.test(code))
      return fail(400, 'INVALID_CODE', '표준코드 형식은 부품군-적용-번호입니다(예: BRK-D1-007).')
    if (partByCode(code)) return fail(409, 'CODE_EXISTS', '이미 있는 표준코드입니다.')
    if (!body.name?.trim() || !body.unit?.trim()) return fail(400, 'PART_REQUIRED', '표준품명과 단위를 입력하세요.')
    const kind = partKinds.find((k) => k.id === body.partKindId)
    if (!kind) return fail(404, 'NOT_FOUND', '부품종류를 찾을 수 없습니다.')
    if (!body.scope) return fail(400, 'SCOPE_REQUIRED', '적용범위를 고르세요.')
    if (body.scope === 'POWERTRAIN' && !body.powertrain)
      return fail(400, 'POWERTRAIN_REQUIRED', '적용 동력원을 고르세요.')
    if (body.scope === 'TYPE' && !body.vehicleTypeIds?.length)
      return fail(400, 'TYPES_REQUIRED', '적용 차종을 하나 이상 고르세요.')
    if (body.scope === 'TYPE_YEAR' && (!body.vehicleTypeIds?.length || (body.yearFrom == null && body.yearTo == null)))
      return fail(400, 'TYPE_YEAR_REQUIRED', '적용 차종과 연식(시작 또는 끝)을 입력하세요.')
    const [groupCode, useCode] = code.split('-')
    if (partGroups.find((g) => g.name === kind.partGroup)?.code !== groupCode)
      return fail(400, 'CODE_GROUP_MISMATCH', '표준코드의 앞 세 글자가 부품종류와 맞지 않습니다.')
    const uses =
      body.scope === 'ALL'
        ? ['ALL']
        : body.scope === 'POWERTRAIN'
          ? [body.powertrain === 'DIESEL' ? 'IC' : 'EV']
          : vehicleTypes.filter((t) => body.vehicleTypeIds.includes(t.id)).map((t) => t.code)
    if (!uses.includes(useCode)) return fail(400, 'CODE_USE_MISMATCH', '표준코드의 가운데 칸이 적용범위와 맞지 않습니다.')
    const opening = body.openingStock ?? 0
    const safety = body.safetyStock ?? 0
    const partId = Math.max(0, ...parts.map((p) => p.partId)) + 1
    parts.push({
      partId,
      partCode: code,
      partName: body.name.trim(),
      partKind: kind.name,
      unit: body.unit.trim(),
      opening,
      confirmedIn: 0,
      confirmedOut: 0,
      adjusted: 0,
      onHand: opening,
      safetyStock: safety,
      status: stockStatus(opening, safety),
      active: true,
      lastVendorName: null,
      price: body.lastPrice ?? 0,
      ...packagingFields(body.packaging),
    })
    return HttpResponse.json({ id: partId, code })
  }),

  http.post(`${API}/master/part-groups`, async ({ request }) => {
    await delay(300)
    const body = (await request.json()) as { code: string; name: string }
    const code = body.code?.trim()
    const name = body.name?.trim()
    if (!code || !name) return fail(400, 'GROUP_REQUIRED', '부품군 이름과 영문 코드를 모두 입력하세요.')
    if (!/^[A-Z]{3}$/.test(code)) return fail(400, 'INVALID_GROUP_CODE', '부품군 코드는 영문 대문자 3글자입니다(예: BRK).')
    const byCode = partGroups.find((g) => g.code === code)
    if (byCode) return fail(409, 'GROUP_EXISTS', `${code}는 이미 '${byCode.name}' 부품군이 쓰는 코드입니다.`)
    const byName = partGroups.find((g) => g.name.replace(/\s+/g, '') === name.replace(/\s+/g, ''))
    if (byName) return fail(409, 'GROUP_EXISTS', `이미 있는 부품군입니다: ${byName.code} ${byName.name}`)
    const group = { id: Math.max(0, ...partGroups.map((g) => g.id)) + 1, code, name }
    partGroups.push(group)
    return HttpResponse.json(group)
  }),

  http.post(`${API}/master/part-kinds`, async ({ request }) => {
    await delay(300)
    const body = (await request.json()) as { name: string; partGroup: string }
    const name = body.name?.trim()
    const partGroup = body.partGroup?.trim()
    if (!name || !partGroup) return fail(400, 'KIND_REQUIRED', '부품종류 이름과 부품군을 입력하세요.')
    if (!partGroups.some((g) => g.name === partGroup))
      return fail(400, 'GROUP_NOT_FOUND', '등록되지 않은 부품군입니다. 부품군을 먼저 추가해 주세요.')
    if (partKinds.some((k) => k.name === name)) return fail(409, 'KIND_EXISTS', '이미 있는 부품종류입니다.')
    const kind = { id: Math.max(0, ...partKinds.map((k) => k.id)) + 1, name, partGroup }
    partKinds.push(kind)
    return HttpResponse.json({ ...kind, codeCount: 0 })
  }),

  http.post(`${API}/master/vehicle-types`, async ({ request }) => {
    await delay(300)
    const body = (await request.json()) as { code: string; name: string; powertrain: 'ELECTRIC' | 'DIESEL'; maker: string | null; segment?: string | null }
    const name = body.name?.trim()
    if (!/^[A-Z0-9]{2,3}$/.test(body.code?.trim() ?? ''))
      return fail(400, 'INVALID_TYPE_CODE', '차종 코드는 영문 대문자와 숫자 2~3자리입니다(예: E6).')
    if (!name || !body.powertrain) return fail(400, 'TYPE_REQUIRED', '차종 이름과 동력원을 입력하세요.')
    const code = body.code.trim()
    if (vehicleTypes.some((t) => t.code === code || t.name === name))
      return fail(409, 'TYPE_EXISTS', '이미 있는 차종 코드 또는 이름입니다.')
    const type = { id: Math.max(0, ...vehicleTypes.map((t) => t.id)) + 1, code, name, powertrain: body.powertrain, maker: body.maker, segment: body.segment ?? null, active: true }
    vehicleTypes.push(type)
    return HttpResponse.json(type)
  }),

  http.put(`${API}/master/vehicle-types/:id`, async ({ params, request }) => {
    const found = vehicleTypes.find((t) => t.id === Number(params.id))
    if (!found) return fail(404, 'NOT_FOUND', '차종을 찾을 수 없습니다.')
    const body = (await request.json()) as { name: string; maker: string | null; segment: string | null }
    const name = body.name?.trim()
    if (!name) return fail(400, 'TYPE_REQUIRED', '차종 이름을 입력하세요.')
    if (vehicleTypes.some((t) => t !== found && t.name === name)) return fail(409, 'TYPE_EXISTS', '이미 있는 차종 이름입니다.')
    Object.assign(found, { name, maker: body.maker, segment: body.segment })
    vehicles.filter((v) => v.typeId === found.id).forEach((v) => (v.vehicleType = name))
    return HttpResponse.json(found)
  }),

  /* ---------- 품번 · 표기 묶기 규칙 · 변경 이력 · 서버 상태 ---------- */

  http.get(`${API}/master/part-numbers`, () => HttpResponse.json(partNumbers.map(partNumberView))),
  http.post(`${API}/master/part-numbers`, async ({ request }) => {
    const body = (await request.json()) as { partId: number; partNo: string; vendorId: number | null }
    const partNo = body.partNo?.trim()
    const part = partById(body.partId)
    if (!part) return fail(404, 'NOT_FOUND', '표준코드를 찾을 수 없습니다.')
    if (!partNo) return fail(400, 'PART_NO_REQUIRED', '품번을 입력하세요.')
    const same = partNumbers.find((n) => n.partNo === partNo && n.vendorId === body.vendorId)
    if (same) return fail(409, 'PART_NO_EXISTS', `이미 ${partById(same.partId)!.partCode}에 있는 품번입니다.`)
    const added = { id: Math.max(0, ...partNumbers.map((n) => n.id)) + 1, partId: part.partId, partNo, vendorId: body.vendorId }
    partNumbers.push(added)
    return HttpResponse.json(partNumberView(added))
  }),
  http.put(`${API}/master/part-numbers/:id`, async ({ params, request }) => {
    const found = partNumbers.find((n) => n.id === Number(params.id))
    if (!found) return fail(404, 'NOT_FOUND', '품번을 찾을 수 없습니다.')
    const body = (await request.json()) as { partId: number; partNo: string; vendorId: number | null }
    const partNo = body.partNo?.trim()
    if (!partById(body.partId)) return fail(404, 'NOT_FOUND', '표준코드를 찾을 수 없습니다.')
    if (!partNo) return fail(400, 'PART_NO_REQUIRED', '품번을 입력하세요.')
    const same = partNumbers.find((n) => n !== found && n.partNo === partNo && n.vendorId === body.vendorId)
    if (same) return fail(409, 'PART_NO_EXISTS', `이미 ${partById(same.partId)!.partCode}에 있는 품번입니다.`)
    Object.assign(found, { partId: body.partId, partNo, vendorId: body.vendorId })
    return HttpResponse.json(partNumberView(found))
  }),
  http.delete(`${API}/master/part-numbers/:id`, ({ params }) => {
    const index = partNumbers.findIndex((n) => n.id === Number(params.id))
    if (index < 0) return fail(404, 'NOT_FOUND', '품번을 찾을 수 없습니다.')
    partNumbers.splice(index, 1)
    return new HttpResponse(null, { status: 200 })
  }),

  http.get(`${API}/master/synonyms`, () => HttpResponse.json([...synonyms].sort((a, b) => a.sortOrder - b.sortOrder))),
  http.post(`${API}/master/synonyms`, async ({ request }) => {
    const body = (await request.json()) as { fromText: string; toText: string; sortOrder: number | null; note: string | null }
    if (!body.fromText?.trim()) return fail(400, 'SYNONYM_REQUIRED', '줄임말을 입력하세요.')
    const added = {
      ...body,
      id: Math.max(0, ...synonyms.map((s) => s.id)) + 1,
      sortOrder: body.sortOrder ?? Math.max(0, ...synonyms.map((s) => s.sortOrder)) + 1,
    }
    synonyms.push(added)
    return HttpResponse.json(added)
  }),
  http.put(`${API}/master/synonyms/:id`, async ({ params, request }) => {
    const found = synonyms.find((s) => s.id === Number(params.id))
    if (!found) return fail(404, 'NOT_FOUND', '줄임말을 찾을 수 없습니다.')
    const body = (await request.json()) as { fromText: string; toText: string; sortOrder: number | null; note: string | null }
    if (!body.fromText?.trim()) return fail(400, 'SYNONYM_REQUIRED', '줄임말을 입력하세요.')
    Object.assign(found, { ...body, sortOrder: body.sortOrder ?? found.sortOrder })
    return HttpResponse.json(found)
  }),
  http.delete(`${API}/master/synonyms/:id`, ({ params }) => {
    const index = synonyms.findIndex((s) => s.id === Number(params.id))
    if (index < 0) return fail(404, 'NOT_FOUND', '줄임말을 찾을 수 없습니다.')
    synonyms.splice(index, 1)
    return new HttpResponse(null, { status: 200 })
  }),

  http.get(`${API}/audit`, () =>
    HttpResponse.json(
      [...masterAuditLogs, ...[...auditLogs.values()].flat()].sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id).slice(0, 200),
    ),
  ),

  http.get(`${API}/system/health`, () =>
    isServerAdmin()
      ? HttpResponse.json({
          database: true,
          photoStorageWritable: true,
          readMode: 'SIMULATION',
          aiBaseUrlSet: false,
          aiApiKeySet: false,
          readingJobsWaiting: 0,
          readingJobsFailed: 0,
        })
      : serverAdminRequired(),
  ),

  http.post(`${API}/master/vehicles`, async ({ request }) => {
    await delay(300)
    const body = (await request.json()) as { plateNo: string; vehicleTypeId: number; modelYear: number | null }
    if (!body.plateNo?.trim() || body.modelYear == null)
      return fail(400, 'VEHICLE_REQUIRED', '차량번호와 연식을 입력하세요.')
    const plate = body.plateNo.replace(/\s+/g, '')
    if (vehicles.some((v) => v.plateNo === plate)) return fail(409, 'PLATE_EXISTS', '이미 있는 차량번호입니다.')
    const type = vehicleTypes.find((t) => t.id === body.vehicleTypeId)
    if (!type) return fail(404, 'NOT_FOUND', '차종을 찾을 수 없습니다.')
    const id = Math.max(0, ...vehicles.map((v) => v.id)) + 1
    vehicles.push({
      id,
      plateNo: plate,
      typeId: type.id,
      vehicleType: type.name,
      powertrain: type.powertrain,
      modelYear: body.modelYear,
      active: true,
    })
    return HttpResponse.json({ id, plateNo: plate })
  }),

  http.post(`${API}/master/vendors`, async ({ request }) => {
    await delay(300)
    const { name } = (await request.json()) as { name: string }
    const n = name?.trim()
    if (!n) return fail(400, 'VENDOR_REQUIRED', '거래처명을 입력하세요.')
    if (vendors.some((v) => v.name === n)) return fail(409, 'VENDOR_EXISTS', '이미 있는 거래처입니다.')
    const id = Math.max(0, ...vendors.map((v) => v.id)) + 1
    vendors.push({ id, name: n, aliases: '', vatIncluded: null, active: true })
    return HttpResponse.json({ id, name: n })
  }),

  /* ---------- 기준 정보 수정·삭제(사용 중지) ---------- */

  http.put(`${API}/master/:type/:id/active`, async ({ params, request }) => {
    await delay(300)
    const id = Number(params.id)
    const { active } = (await request.json()) as { active: boolean }
    const target =
      params.type === 'aliases'
        ? aliases.find((a) => a.id === id)
        : params.type === 'parts'
          ? partById(id)
          : params.type === 'vehicles'
            ? vehicles.find((v) => v.id === id)
            : params.type === 'vendors'
              ? vendors.find((v) => v.id === id)
              : params.type === 'vehicle-types'
                ? vehicleTypes.find((t) => t.id === id)
                : undefined
    if (!target) return fail(404, 'NOT_FOUND', '항목을 찾을 수 없습니다.')
    target.active = active
    return HttpResponse.json({ id, active })
  }),

  http.put(`${API}/master/aliases/:id`, async ({ params, request }) => {
    await delay(300)
    const found = aliases.find((a) => a.id === Number(params.id))
    if (!found) return fail(404, 'NOT_FOUND', '별칭을 찾을 수 없습니다.')
    const body = (await request.json()) as { partKindId: number; fixedPartId: number | null }
    const kind = partKinds.find((k) => k.id === body.partKindId)
    if (!kind) return fail(400, 'INVALID_INPUT', '부품종류를 골라 주세요.')
    const fixed = body.fixedPartId == null ? null : partById(body.fixedPartId)
    if (fixed && fixed.partKind !== kind.name)
      return fail(400, 'FIXED_PART_KIND', '고정 코드는 고른 부품종류의 부품이어야 합니다.')
    Object.assign(found, { partKind: kind.name, fixedCode: fixed?.partCode ?? null })
    return HttpResponse.json({ id: found.id })
  }),

  http.put(`${API}/master/parts/:id`, async ({ params, request }) => {
    await delay(300)
    const found = partById(Number(params.id))
    if (!found) return fail(404, 'NOT_FOUND', '부품을 찾을 수 없습니다.')
    const body = (await request.json()) as { name: string; unit: string; safetyStock: number; openingStock?: number; packaging?: Packaging } & Partial<PartApplication>
    // 안 보내면 기초재고는 그대로(백엔드와 같음)
    const opening = body.openingStock ?? found.opening
    if (opening !== found.opening && (found.confirmedIn > 0 || found.confirmedOut > 0 || stockAdjustments.some((a) => a.partId === found.partId)))
      return fail(409, 'OPENING_LOCKED', '확정된 입출고나 재고 조정이 있는 부품은 기초재고를 바꿀 수 없습니다.')
    if (body.packaging && body.unit.trim() !== found.unit && (found.opening || found.confirmedIn || found.confirmedOut))
      return fail(409, 'STOCK_UNIT_LOCKED', `재고·단가·서류 기록이 있는 부품은 재고 단위를 ${found.unit}에서 ${body.unit.trim()}로 바꿀 수 없습니다.`)
    if (body.packaging) Object.assign(found, packagingFields(body.packaging))
    if (body.name?.trim()) found.partName = body.name.trim()
    if (body.unit?.trim()) found.unit = body.unit.trim()
    found.safetyStock = body.safetyStock
    found.opening = opening
    found.onHand = found.opening + found.confirmedIn - found.confirmedOut + found.adjusted
    found.status = stockStatus(found.onHand, found.safetyStock)
    if (body.scope) {
      const next: PartApplication = {
        scope: body.scope,
        powertrain: body.powertrain ?? null,
        yearFrom: body.yearFrom ?? null,
        yearTo: body.yearTo ?? null,
        vehicleTypeIds: body.vehicleTypeIds ?? [],
      }
      addMasterAudit({
        action: 'PART_UPDATE',
        actionLabel: '부품 정보 변경',
        targetType: 'PART',
        targetId: found.partId,
        targetLabel: found.partCode,
        field: 'application',
        before: describeApplication(applicationOf(found.partId)),
        after: describeApplication(next),
      })
      setApplication(found.partId, next)
    }
    return HttpResponse.json({ id: found.partId })
  }),

  http.put(`${API}/master/vehicles/:id`, async ({ params, request }) => {
    await delay(300)
    const found = vehicles.find((v) => v.id === Number(params.id))
    if (!found) return fail(404, 'NOT_FOUND', '차량을 찾을 수 없습니다.')
    const body = (await request.json()) as { plateNo?: string; vehicleTypeId: number; modelYear: number }
    const type = vehicleTypes.find((t) => t.id === body.vehicleTypeId)
    if (!type) return fail(400, 'INVALID_INPUT', '차종을 골라 주세요.')
    const plate = body.plateNo?.replace(/\s+/g, '') || found.plateNo
    if (vehicles.some((v) => v.id !== found.id && v.plateNo === plate)) return fail(409, 'PLATE_EXISTS', '이미 있는 차량번호입니다.')
    Object.assign(found, { plateNo: plate, typeId: type.id, vehicleType: type.name, powertrain: type.powertrain, modelYear: body.modelYear })
    return HttpResponse.json({ id: found.id })
  }),

  http.put(`${API}/master/vendors/:id`, async ({ params, request }) => {
    await delay(300)
    const found = vendors.find((v) => v.id === Number(params.id))
    if (!found) return fail(404, 'NOT_FOUND', '거래처를 찾을 수 없습니다.')
    const { name } = (await request.json()) as { name: string }
    const next = name?.trim()
    if (!next) return fail(400, 'INVALID_INPUT', '거래처명을 입력해 주세요.')
    if (vendors.some((v) => v.id !== found.id && v.name === next))
      return fail(409, 'DUPLICATE', '같은 이름의 거래처가 이미 있습니다.')
    // 옛 이름은 표기로 남김(백엔드와 같음)
    const names = vendorAliasNames(found)
    if (next !== found.name && !names.includes(found.name)) found.aliases = [...names, found.name].join(', ')
    found.name = next
    return HttpResponse.json(vendorView(found))
  }),
  http.put(`${API}/master/vendors/:id/vat-included`, async ({ params, request }) => {
    const found = vendors.find((v) => v.id === Number(params.id))
    if (!found) return fail(404, 'NOT_FOUND', '거래처를 찾을 수 없습니다.')
    found.vatIncluded = ((await request.json()) as { vatIncluded: boolean | null }).vatIncluded
    return HttpResponse.json(vendorView(found))
  }),
  http.post(`${API}/master/vendors/:id/aliases`, async ({ params, request }) => {
    const found = vendors.find((v) => v.id === Number(params.id))
    if (!found) return fail(404, 'NOT_FOUND', '거래처를 찾을 수 없습니다.')
    const alias = ((await request.json()) as { alias?: string }).alias?.trim()
    if (!alias) return fail(400, 'ALIAS_REQUIRED', '거래처 표기를 입력하세요.')
    const names = vendorAliasNames(found)
    if (names.includes(alias)) return fail(409, 'ALIAS_EXISTS', '이미 있는 거래처 표기입니다.')
    // 다른 거래처의 이름·표기와 겹치면 막음. 띄어쓰기는 무시하고 중지한 거래처는 보지 않음(백엔드와 같음)
    const key = (text: string) => text.replace(/\s+/g, '').toUpperCase()
    const owner = vendors.find(
      (v) => v.id !== found.id && v.active && [v.name, ...vendorAliasNames(v)].some((n) => key(n) === key(alias)),
    )
    if (owner)
      return fail(409, 'ALIAS_EXISTS', `"${alias}" 표기는 이미 ${owner.name}에 있습니다. 한 거래처에만 적어 주세요.`)
    found.aliases = [...names, alias].join(', ')
    return HttpResponse.json(vendorView(found))
  }),
  http.delete(`${API}/master/vendors/aliases/:aliasId`, ({ params }) => {
    const aliasId = Number(params.aliasId)
    const found = vendors.find((v) => vendorView(v).aliases.some((a) => a.id === aliasId))
    if (!found) return fail(404, 'NOT_FOUND', '거래처 표기를 찾을 수 없습니다.')
    found.aliases = vendorView(found).aliases.filter((a) => a.id !== aliasId).map((a) => a.alias).join(', ')
    return HttpResponse.json(vendorView(found))
  }),
  http.get(`${API}/master/vendors`, () => HttpResponse.json(vendors.map(vendorView))),
  http.get(`${API}/master/aliases`, () =>
    HttpResponse.json(
      aliases.map((a) => {
        const fixed = a.fixedCode ? partByCode(a.fixedCode) : undefined
        return {
          id: a.id,
          aliasText: a.alias,
          kindId: kindId(a.partKind),
          kindName: a.partKind,
          fixedPartId: fixed?.partId ?? null,
          fixedPartCode: a.fixedCode,
          fixedVendorId: null,
          fixedVendorName: a.fixedVendor,
          source: a.source,
          active: a.active,
          createdBy: null,
          createdAt: null,
        }
      }),
    ),
  ),
  http.get(`${API}/master/part-groups`, () => HttpResponse.json(partGroups)),
  http.get(`${API}/master/part-kinds`, () =>
    HttpResponse.json(
      partKinds.map((k) => ({
        ...k,
        codeCount: parts.filter((p) => p.partKind === k.name).length,
      })),
    ),
  ),
  http.get(`${API}/master/parts`, () =>
    HttpResponse.json(
      parts.map((p) => ({
        id: p.partId,
        code: p.partCode,
        name: p.partName,
        kindId: kindId(p.partKind),
        kindName: p.partKind,
        ...applicationOf(p.partId),
        active: p.active,
        unitsPerSet: p.unitsPerSet ?? null,
        containerCapacity: p.containerCapacity ?? null,
        containerUnit: p.containerUnit ?? null,
      })),
    ),
  ),
  http.get(`${API}/settings`, () => (isServerAdmin() ? HttpResponse.json(settings) : serverAdminRequired())),
  // 관리팀은 정비원별 현황에 필요한 정비원만 봄
  http.get(`${API}/users`, () =>
    HttpResponse.json(users.filter((u) => isServerAdmin() || u.role === 'MECHANIC').map(toUserResponse)),
  ),

  /* ---------- 설정 화면: 사용자 등록, 설정값 바꾸기 (백엔드 UserAdminController·SettingService와 같은 검사) ---------- */

  http.post(`${API}/users`, async ({ request }) => {
    await delay(300)
    if (!isServerAdmin()) return serverAdminRequired()
    const body = (await request.json()) as {
      name: string
      email: string
      role: 'MECHANIC' | 'ADMIN' | 'SERVER_ADMIN' | null
      shiftType: 'DAY' | 'NIGHT' | null
      password?: string
    }
    const name = body.name?.trim()
    const email = body.email?.trim().toLowerCase()
    if (!name || !email || !/^[^\s@]+@[^\s@]+$/.test(email) || !body.role)
      return fail(400, 'INVALID_INPUT', '이름, 올바른 이메일, 역할을 입력하세요.')
    if (body.role === 'SERVER_ADMIN')
      return fail(
        400,
        'SERVER_ADMIN_NOT_READY',
        '서버 관리자는 비밀번호를 정하고 로그인할 수 있는 사람에게만 넘길 수 있습니다. 관리팀으로 먼저 등록하세요.',
      )
    if (users.some((u) => u.email === email)) return fail(409, 'EMAIL_EXISTS', '이미 등록된 이메일입니다.')
    if ((body.password ?? '').length < 8) return fail(400, 'PASSWORD_WEAK', '비밀번호는 8자 이상이어야 합니다.')
    const user = {
      id: Math.max(0, ...users.map((u) => u.id)) + 1,
      name,
      email,
      role: body.role,
      shiftType: body.role === 'MECHANIC' ? body.shiftType : null,
    }
    users.push(user)
    return HttpResponse.json(toUserResponse(user))
  }),

  // 가짜 사용자는 잠기지 않으므로 잠금 해제는 두지 않음. 서류를 등록한 사람은 실제 서버처럼 지울 수 없음
  http.delete(`${API}/users/:id`, async ({ params }) => {
    await delay(300)
    if (!isServerAdmin()) return serverAdminRequired()
    const index = users.findIndex((u) => u.id === Number(params.id))
    if (index < 0) return fail(404, 'NOT_FOUND', '사용자를 찾을 수 없습니다.')
    if (docs.some((d) => d.registeredBy === users[index].name))
      return fail(409, 'USER_HAS_RECORDS', '로그인했거나 등록한 기록이 있어 삭제할 수 없습니다. 대신 사용 중지해 주세요.')
    users.splice(index, 1)
    return new HttpResponse(null, { status: 200 })
  }),
  http.put(`${API}/users/:id/active`, async ({ params, request }) => {
    await delay(300)
    if (!isServerAdmin()) return serverAdminRequired()
    const user = users.find((u) => u.id === Number(params.id))
    if (!user) return fail(404, 'NOT_FOUND', '사용자를 찾을 수 없습니다.')
    if (((await request.json()) as { active: boolean }).active) inactiveUserIds.delete(user.id)
    else inactiveUserIds.add(user.id)
    return HttpResponse.json(toUserResponse(user))
  }),
  http.put(`${API}/users/:id`, async ({ params, request }) => {
    await delay(300)
    if (!isServerAdmin()) return serverAdminRequired()
    const user = users.find((u) => u.id === Number(params.id))
    if (!user) return fail(404, 'NOT_FOUND', '사용자를 찾을 수 없습니다.')
    const { name, email, role, shiftType, password } = (await request.json()) as typeof user & { password?: string }
    if (password && password.length < 8) return fail(400, 'PASSWORD_WEAK', '비밀번호는 8자 이상이어야 합니다.')
    if (users.some((u) => u.email === email && u !== user))
      return fail(409, 'EMAIL_EXISTS', '이미 다른 사용자가 쓰는 이메일입니다.')
    // 서버 관리자는 1명: 새로 정하면 앞사람은 관리팀이 됨
    if (role === 'SERVER_ADMIN') for (const u of users) if (u.role === 'SERVER_ADMIN') u.role = 'ADMIN'
    Object.assign(user, { name, email, role, shiftType: role === 'MECHANIC' ? shiftType : null })
    return HttpResponse.json(toUserResponse(user))
  }),

  http.put(`${API}/settings/:key`, async ({ params, request }) => {
    await delay(300)
    if (!isServerAdmin()) return serverAdminRequired()
    const found = settings.find((s) => s.key === params.key)
    if (!found) return fail(404, 'NOT_FOUND', '설정 항목을 찾을 수 없습니다.')
    const value = ((await request.json()) as { value: string | null }).value?.trim() ?? ''
    const invalid = () => fail(400, 'INVALID_SETTING', `${found.key} 값의 형식이 올바르지 않습니다(${found.type}).`)
    if (value) {
      if (found.type === 'INT' && !(/^\d+$/.test(value) && Number(value) <= 1_000_000)) return invalid()
      if (found.type === 'TIME' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return invalid()
      if (found.type === 'DATE' && Number.isNaN(Date.parse(value))) return invalid()
      if (found.type === 'MODE' && !['AI', 'SIMULATION'].includes(value.toUpperCase())) return invalid()
      if (found.type === 'URL' && !/^https?:\/\//.test(value)) return invalid()
      if (found.type === 'JSON') {
        try {
          JSON.parse(value)
        } catch {
          return invalid()
        }
      }
    }
    // 비우면 기본값을 씀(실제 서버는 빈 값을 저장하고 읽을 때 기본값으로 바꿈)
    found.value = value || found.defaultValue
    return HttpResponse.json(found)
  }),
]
