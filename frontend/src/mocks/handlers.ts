import { delay, http, HttpResponse } from 'msw'
import { toYmd } from '@/lib/format'
import type {
  AlertsData,
  ClosingResult,
  CurrentShift,
  DashboardData,
  DocStatus,
  Direction,
  MechanicClosingRow,
  SettlementRow,
  StockStatus,
  UnclosedShift,
} from '@/types/domain'
import {
  addDoc,
  aliases,
  applyToStock,
  buildItems,
  closingKey,
  closings,
  dayAt,
  docs,
  isoLocal,
  mechanics,
  partByCode,
  partFitsVehicle,
  parts,
  refreshDerived,
  SAMPLE_PHOTOS,
  settings,
  SHIFT_TIME,
  toDetail,
  toStockItem,
  toSummary,
  users,
  vehicleByPlate,
  vehicles,
  vendors,
  type DocRecord,
  type ItemSeed,
} from './data/db'

const API = import.meta.env.VITE_API_BASE_URL

/** 시연 중 로그인한 사용자. 실제 서버는 세션 쿠키로 판단함 */
let currentUserId: number | null = null

const fail = (status: number, message: string) => HttpResponse.json({ message }, { status })

const today = () => toYmd(new Date())
const isToday = (iso: string) => iso.startsWith(today())
const withinDays = (iso: string, days: number) => iso.slice(0, 10) >= toYmd(dayAt(-(days - 1)))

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
    const vehicle = vehicleByPlate(doc.plateNo)
    doc.vehicleLabel = vehicle ? `${vehicle.vehicleType} · ${vehicle.modelYear}년식` : null
    doc.items = buildItems(doc.pendingTemplate, doc.direction, doc.plateNo)
    doc.pendingTemplate = null
    doc.createdAtMs = null
    refreshDerived(doc)
  }
}

const TEMPLATE: Record<Direction, { header: DocRecord['pendingHeader']; items: ItemSeed[] }> = {
  IN: {
    header: { vendorName: '한라부품상사', plateNo: null },
    items: [
      { raw: '엔진오일 15W-40', method: 'ALIAS', code: 'OIL-IC-001', qty: 20, price: 6500 },
      { raw: '오일필타 일반A', method: 'AI_APPROVED', code: 'FLT-NA-001', qty: 6, price: 12000 },
    ],
  },
  OUT: {
    header: { vendorName: null, plateNo: '제주70자2203' },
    items: [
      { raw: 'B패드 앞', method: 'ALIAS_VEHICLE', code: 'BRK-NA-001', qty: 2 },
      { raw: '오일필타', method: 'ALIAS_VEHICLE', code: 'FLT-NA-001', qty: 1 },
    ],
  },
}

/* ---------- 근무조 ---------- */

function currentShift(userId: number): CurrentShift {
  const user = users.find((u) => u.id === userId)!
  const date = today()
  const mine = docs.filter((d) => d.registeredById === userId && isToday(d.registeredAt) && d.direction === 'OUT')
  return {
    shiftDate: date,
    shiftType: user.shiftType ?? 'DAY',
    shiftTime: SHIFT_TIME[user.shiftType ?? 'DAY'],
    deadline: isoLocal(dayAt(1, 7, 0)),
    outCount: mine.filter((d) => d.status !== 'CANCELED').length,
    pendingConfirmCount: mine.filter((d) => d.status === 'MECHANIC_PENDING').length,
    result: closings.get(closingKey(userId, date)) ?? null,
  }
}

function unclosedShifts(): UnclosedShift[] {
  const rows: UnclosedShift[] = []
  let id = 0
  for (let offset = -6; offset <= -1; offset++) {
    const date = toYmd(dayAt(offset))
    for (const m of mechanics) {
      id++
      if (closings.has(closingKey(m.id, date))) continue
      rows.push({
        id,
        mechanic: m.name,
        shiftDate: date,
        shiftType: m.shiftType ?? 'DAY',
        outCount: docs.filter((d) => d.registeredById === m.id && d.direction === 'OUT' && d.registeredAt.startsWith(date)).length,
      })
    }
  }
  return rows.reverse()
}

function mechanicClosings(): MechanicClosingRow[] {
  return mechanics.map((m) => ({
    mechanic: m.name,
    shiftType: m.shiftType ?? 'DAY',
    days: Array.from({ length: 7 }, (_, i) => {
      const date = toYmd(dayAt(i - 6))
      return { date, result: closings.get(closingKey(m.id, date)) ?? null }
    }),
  }))
}

/* ---------- 재고 ---------- */

function lowStocks() {
  return parts
    .filter((p) => p.status !== 'NORMAL')
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'NEGATIVE' ? -1 : 1
      return a.onHand - a.safetyStock - (b.onHand - b.safetyStock)
    })
    .map(toStockItem)
}

const attentionDocs = () =>
  docs.filter(
    (d) =>
      (d.status === 'REVIEW_PENDING' || d.status === 'MECHANIC_PENDING') &&
      (d.readStatus !== 'DONE' || d.items.length === 0 || d.items.some((i) => i.mappingMethod === 'VEHICLE_UNKNOWN')),
  )

export const handlers = [
  /* ---------- 로그인 ---------- */

  http.post(`${API}/auth/login`, async ({ request }) => {
    await delay(400)
    const { email } = (await request.json()) as { email: string }
    const user = users.find((u) => u.email === email.trim().toLowerCase())
    if (!user) return fail(401, '관리팀이 등록한 이메일만 로그인할 수 있습니다.')
    currentUserId = user.id
    return HttpResponse.json(user)
  }),

  http.post(`${API}/auth/logout`, () => {
    currentUserId = null
    return new HttpResponse(null, { status: 204 })
  }),

  /* ---------- 정비원 ---------- */

  http.get(`${API}/me/shift`, async () => {
    await delay(200)
    return HttpResponse.json(currentShift(currentUserId ?? 1))
  }),

  http.post(`${API}/me/shift/closing`, async ({ request }) => {
    await delay(400)
    const { result } = (await request.json()) as { result: ClosingResult }
    const userId = currentUserId ?? 1
    const shift = currentShift(userId)
    if (result === 'NO_USE' && shift.outCount > 0) return fail(409, '이번 근무조에 출고 등록이 있어 "쓴 부품 없음"을 고를 수 없습니다.')
    if (result === 'DONE' && shift.pendingConfirmCount > 0)
      return fail(409, `확인하지 않은 문서가 ${shift.pendingConfirmCount}건 있습니다. 먼저 판독 결과를 확인해 주세요.`)
    closings.set(closingKey(userId, shift.shiftDate), result)
    return HttpResponse.json(currentShift(userId))
  }),

  /* ---------- 문서 ---------- */

  http.get(`${API}/documents`, async ({ request }) => {
    await delay(250)
    const params = new URL(request.url).searchParams
    const status = params.get('status') as DocStatus | 'ALL' | null
    let result = [...docs]
    if (params.get('mine')) result = result.filter((d) => d.registeredById === (currentUserId ?? 1))
    if (status && status !== 'ALL') result = result.filter((d) => d.status === status)
    result.forEach(advanceReading)
    result.sort((a, b) => b.registeredAt.localeCompare(a.registeredAt))
    const limit = Number(params.get('limit') ?? 0)
    return HttpResponse.json((limit ? result.slice(0, limit) : result).map(toSummary))
  }),

  http.post(`${API}/documents`, async ({ request }) => {
    await delay(700)
    const form = await request.formData()
    const direction = form.get('direction') as Direction
    const photo = form.get('photo')
    const photoUrl =
      photo instanceof File && photo.size > 0
        ? URL.createObjectURL(photo)
        : direction === 'IN'
          ? SAMPLE_PHOTOS.doc01
          : SAMPLE_PHOTOS.doc05
    const doc = addDoc({
      direction,
      docType: direction === 'IN' ? '거래명세서' : '정비일지',
      registeredById: currentUserId ?? 1,
      registeredAt: new Date(),
      photoUrl,
      status: 'MECHANIC_PENDING',
      readStatus: 'WAITING',
      items: [],
    })
    doc.createdAtMs = Date.now()
    doc.pendingTemplate = TEMPLATE[direction].items
    doc.pendingHeader = TEMPLATE[direction].header
    return HttpResponse.json(toSummary(doc), { status: 201 })
  }),

  http.get(`${API}/documents/:id`, async ({ params }) => {
    await delay(200)
    const doc = docs.find((d) => d.id === Number(params.id))
    if (!doc) return fail(404, '문서를 찾을 수 없습니다.')
    advanceReading(doc)
    return HttpResponse.json(toDetail(doc))
  }),

  http.post(`${API}/documents/:id/mechanic-confirm`, async ({ params }) => {
    await delay(400)
    const doc = docs.find((d) => d.id === Number(params.id))
    if (!doc) return fail(404, '문서를 찾을 수 없습니다.')
    if (doc.status !== 'MECHANIC_PENDING') return fail(409, '이미 처리된 문서입니다.')
    doc.status = 'REVIEW_PENDING'
    doc.version++
    return HttpResponse.json(toDetail(doc))
  }),

  http.post(`${API}/documents/:id/mechanic-cancel`, async ({ params }) => {
    await delay(400)
    const doc = docs.find((d) => d.id === Number(params.id))
    if (!doc) return fail(404, '문서를 찾을 수 없습니다.')
    doc.status = 'CANCELED'
    doc.version++
    return HttpResponse.json(toDetail(doc))
  }),

  http.patch(`${API}/documents/:id/items/:itemId`, async ({ params, request }) => {
    await delay(300)
    const doc = docs.find((d) => d.id === Number(params.id))
    const item = doc?.items.find((i) => i.id === Number(params.itemId))
    if (!doc || !item) return fail(404, '줄을 찾을 수 없습니다.')
    const body = (await request.json()) as {
      partCode?: string | null
      quantity?: number | null
      unitPrice?: number | null
      notPart?: boolean
      remember?: boolean
      viaRecommendation?: boolean
    }
    if (body.partCode !== undefined) {
      const part = body.partCode ? partByCode(body.partCode) : undefined
      item.partCode = part?.partCode ?? null
      item.partName = part?.partName ?? null
      if (part) {
        item.partKind = part.partKind
        item.mappingMethod = body.viaRecommendation ? 'AI_APPROVED' : 'ADMIN_SELECTED'
      }
      if (part && body.remember) {
        aliases.push({
          id: aliases.length + 1,
          alias: item.rawName,
          partKind: part.partKind,
          fixedCode: null,
          fixedVendor: null,
          source: 'OPERATION',
          active: true,
        })
      }
    }
    if (body.quantity !== undefined) item.quantity = body.quantity
    if (body.unitPrice !== undefined) item.unitPrice = body.unitPrice
    if (body.notPart !== undefined) item.notPart = body.notPart
    doc.version++
    refreshDerived(doc)
    return HttpResponse.json(toDetail(doc))
  }),

  http.post(`${API}/documents/:id/approve`, async ({ params, request }) => {
    await delay(500)
    const doc = docs.find((d) => d.id === Number(params.id))
    if (!doc) return fail(404, '문서를 찾을 수 없습니다.')
    const { version } = (await request.json()) as { version: number }
    if (version !== doc.version) return fail(409, '다른 사람이 먼저 이 문서를 고쳤습니다. 화면을 새로고침해 주세요.')
    if (doc.status !== 'REVIEW_PENDING') return fail(409, '검토 대기 문서만 승인할 수 있습니다.')
    if (doc.issueCount > 0) return fail(422, `승인을 막는 문제가 ${doc.issueCount}개 남아 있습니다.`)
    for (const item of doc.items) {
      if (!item.notPart && item.partCode && item.quantity) applyToStock(item.partCode, doc.direction, item.quantity)
    }
    doc.status = 'CONFIRMED'
    doc.approvedBy = users.find((u) => u.id === currentUserId)?.name ?? '현은지'
    doc.approvedAt = isoLocal(new Date())
    doc.version++
    return HttpResponse.json(toDetail(doc))
  }),

  http.post(`${API}/documents/:id/cancel`, async ({ params, request }) => {
    await delay(400)
    const doc = docs.find((d) => d.id === Number(params.id))
    if (!doc) return fail(404, '문서를 찾을 수 없습니다.')
    const { reason } = (await request.json()) as { reason: string }
    if (!reason?.trim()) return fail(422, '취소 사유를 적어 주세요.')
    if (doc.status === 'CANCELED') return fail(409, '이미 취소된 문서입니다.')
    // 승인 취소: 재고는 승인 문서로 매번 계산하므로 반영분을 빼 줌(PRD 7장 바)
    if (doc.status === 'CONFIRMED') {
      for (const item of doc.items) {
        if (!item.notPart && item.partCode && item.quantity) applyToStock(item.partCode, doc.direction, -item.quantity)
      }
    }
    doc.status = 'CANCELED'
    doc.version++
    return HttpResponse.json(toDetail(doc))
  }),

  /* ---------- 재고 ---------- */

  http.get(`${API}/stocks`, async ({ request }) => {
    await delay(250)
    const params = new URL(request.url).searchParams
    const statuses = params.getAll('status') as StockStatus[]
    const vehicle = vehicleByPlate(params.get('vehicle'))
    let result = statuses.length ? parts.filter((p) => statuses.includes(p.status)) : parts
    if (vehicle) result = result.filter((p) => partFitsVehicle(p, vehicle))
    if (statuses.length) return HttpResponse.json(lowStocks().filter((s) => result.some((r) => r.partCode === s.partCode)))
    return HttpResponse.json(result.map(toStockItem))
  }),

  /* ---------- 대시보드·누락 경고 ---------- */

  http.get(`${API}/dashboard`, async () => {
    await delay(300)
    const alive = docs.filter((d) => d.status !== 'CANCELED')
    const todays = alive.filter((d) => isToday(d.registeredAt))
    const pending = docs.filter((d) => d.status === 'REVIEW_PENDING')
    const approvedToday = docs.filter((d) => d.status === 'CONFIRMED' && d.approvedAt && isToday(d.approvedAt))
    const low = lowStocks()

    const data: DashboardData = {
      todayRegistered: {
        total: todays.length,
        in: todays.filter((d) => d.direction === 'IN').length,
        out: todays.filter((d) => d.direction === 'OUT').length,
      },
      reviewPending: { total: pending.length, blocked: pending.filter((d) => d.issueCount > 0).length },
      lowStock: { total: low.length, negative: low.filter((s) => s.status === 'NEGATIVE').length },
      todayApproved: {
        count: approvedToday.length,
        inAmount: approvedToday.reduce((sum, d) => sum + (d.amount ?? 0), 0),
      },
      alerts: {
        unclosedShifts: unclosedShifts().length,
        readFailed: docs.filter((d) => d.readStatus === 'FAILED' && d.status !== 'CANCELED').length,
        vehicleUnknown: pending.filter((d) => d.items.some((i) => i.mappingMethod === 'VEHICLE_UNKNOWN')).length,
      },
      mechanicOutbound7d: mechanics
        .map((m) => ({
          name: m.name,
          count: alive.filter((d) => d.direction === 'OUT' && d.registeredById === m.id && withinDays(d.registeredAt, 7)).length,
        }))
        .sort((a, b) => b.count - a.count),
      documents7d: Array.from({ length: 7 }, (_, i) => {
        const date = toYmd(dayAt(i - 6))
        const day = alive.filter((d) => d.registeredAt.startsWith(date))
        return {
          date,
          in: day.filter((d) => d.direction === 'IN').length,
          out: day.filter((d) => d.direction === 'OUT').length,
        }
      }),
      lowStocks: low,
    }
    return HttpResponse.json(data)
  }),

  http.get(`${API}/alerts`, async () => {
    await delay(300)
    const data: AlertsData = {
      unclosedShifts: unclosedShifts(),
      attentionDocuments: attentionDocs().map(toSummary),
      lowStocks: lowStocks(),
      mechanicClosings: mechanicClosings(),
    }
    return HttpResponse.json(data)
  }),

  http.post(`${API}/closings/resolve`, async ({ request }) => {
    await delay(300)
    const { mechanic, shiftDate, result } = (await request.json()) as {
      mechanic: string
      shiftDate: string
      result: ClosingResult
    }
    const user = mechanics.find((m) => m.name === mechanic)
    if (!user) return fail(404, '정비원을 찾을 수 없습니다.')
    closings.set(closingKey(user.id, shiftDate), result)
    return new HttpResponse(null, { status: 204 })
  }),

  /* ---------- 결산 ---------- */

  http.get(`${API}/settlement`, async ({ request }) => {
    await delay(400)
    const params = new URL(request.url).searchParams
    const from = params.get('from') ?? '0000-00-00'
    const to = params.get('to') ?? '9999-99-99'
    const inRange = (d: DocRecord) => d.docDate >= from && d.docDate <= to
    const confirmed = docs.filter((d) => d.status === 'CONFIRMED' && inRange(d))
    const unapproved = docs.filter((d) => (d.status === 'REVIEW_PENDING' || d.status === 'MECHANIC_PENDING') && inRange(d))

    const rows = new Map<string, SettlementRow>()
    for (const doc of confirmed) {
      for (const item of doc.items) {
        if (item.notPart || !item.partCode || !item.quantity) continue
        const part = partByCode(item.partCode)!
        const row = rows.get(part.partCode) ?? {
          partCode: part.partCode,
          partName: part.partName,
          startQty: 0,
          inQty: 0,
          outQty: 0,
          endQty: part.onHand,
          inAmount: 0,
        }
        if (doc.direction === 'IN') {
          row.inQty += item.quantity
          row.inAmount += item.quantity * (item.unitPrice ?? 0)
        } else row.outQty += item.quantity
        rows.set(part.partCode, row)
      }
    }
    const result = [...rows.values()]
      // 목업 재고는 이력과 따로 맞춘 값이라, 시작 재고가 음수가 되지 않게 보정하고 끝 재고를 다시 계산함
      .map((r) => {
        const startQty = Math.max(0, r.endQty - r.inQty + r.outQty)
        return { ...r, startQty, endQty: startQty + r.inQty - r.outQty }
      })
      .sort((a, b) => a.partCode.localeCompare(b.partCode))

    const byVendor = new Map<string, { vendor: string; count: number; amount: number }>()
    for (const doc of confirmed.filter((d) => d.direction === 'IN')) {
      const key = doc.vendorName ?? '(거래처 없음)'
      const row = byVendor.get(key) ?? { vendor: key, count: 0, amount: 0 }
      row.count++
      row.amount += doc.amount ?? 0
      byVendor.set(key, row)
    }

    return HttpResponse.json({
      rows: result,
      vendors: [...byVendor.values()].sort((a, b) => b.amount - a.amount),
      documents: confirmed.sort((a, b) => b.docDate.localeCompare(a.docDate)).map(toSummary),
      unapprovedCount: unapproved.length,
    })
  }),

  /* ---------- 기준 정보 ---------- */

  http.get(`${API}/vehicles`, () => HttpResponse.json(vehicles)),
  http.get(`${API}/vendors`, () => HttpResponse.json(vendors)),
  http.get(`${API}/aliases`, () => HttpResponse.json(aliases)),
  http.get(`${API}/settings`, () => HttpResponse.json(settings)),
  http.get(`${API}/users`, () => HttpResponse.json(users)),
]
