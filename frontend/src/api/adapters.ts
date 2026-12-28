/**
 * 백엔드 응답(dto.ts) → 화면 도메인 타입(types/domain.ts).
 * 이름·모양 차이는 모두 여기서만 맞춤. 화면 코드는 백엔드 필드 이름을 몰라도 됨.
 *
 * 금액: 입고 금액은 부가세 포함 총액으로 보여 줌. 백엔드가 보낸 부가세 포함 값(…WithVat)을 그대로 쓰고
 * (영수증은 적힌 금액에 이미 부가세가 들어 있어 화면에서 10%를 더하면 안 됨, PR #26),
 * 그 값이 없는 예전 응답일 때만 공급가액에 10%를 더함.
 */
import { formatKst } from '@/lib/closing'
import { amountTotal, withVat } from '@/lib/money'
import { lineAmount, unitFactor } from '@/lib/units'
import { DOCUMENT_WARNING_CODES, POWERTRAIN_LABEL } from '@/types/domain'
import type {
  UserAccount,
  Alias,
  StockHistory,
  StockMovement,
  ClosingDay,
  CheckReasonCount,
  ClosingResult,
  CurrentShift,
  DashboardData,
  DocumentDetail,
  DocumentItem,
  DocumentSummary,
  MechanicClosingRow,
  Part,
  PartKind,
  SettingItem,
  SettlementData,
  StockItem,
  User,
  Vehicle,
  DocumentWarningCode,
  VehicleType,
  Vendor,
} from '@/types/domain'
import type {
  UserResponse,
  StockHistoryDto,
  StockHistoryEntryDto,
  AdminDocumentDetail,
  AdminItemView,
  AliasView,
  Dashboard,
  DocumentSummaryDto,
  MechanicDocumentView,
  MechanicItemView,
  MeResponse,
  PartKindView,
  PartView,
  SettingView,
  Settlement,
  ShiftStatusView,
  StockRow,
  VehicleRef,
  VehicleView,
  VehicleTypeView,
  VendorView,
  WeekRow,
} from './dto'

const BASE_URL = import.meta.env.VITE_API_BASE_URL

const toTotal = (supply: number | null | undefined) => (supply == null ? null : withVat(supply))
/** 서버가 보낸 부가세 포함 금액. 없으면(예전 응답) 공급가액에 10%를 더함 */
const totalOf = (withVatValue: number | null | undefined, supply: number | null | undefined) =>
  withVatValue != null ? withVatValue : toTotal(supply)

export const photoUrl = (photoId: number | null) => (photoId == null ? null : `${BASE_URL}/photos/${photoId}`)

/* ---------- 사용자 ---------- */

export const toUser = (u: MeResponse): User => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  shiftType: u.shiftType,
})

export const toUserAccount = (u: UserResponse): UserAccount => ({
  ...toUser(u),
  active: u.active,
  locked: u.locked,
  passwordSet: u.passwordSet,
  passwordTemporary: u.passwordTemporary,
})

/* ---------- 재고 ---------- */

export const toStockItem = (s: StockRow): StockItem => ({
  partId: s.partId,
  partCode: s.code,
  partName: s.name,
  partKind: s.kindName,
  unit: s.unit,
  opening: s.opening,
  confirmedIn: s.confirmedIn,
  confirmedOut: s.confirmedOut,
  adjusted: s.adjusted,
  onHand: s.onHand,
  safetyStock: s.safetyStock,
  status: s.status,
  active: s.active,
  lastVendorName: s.lastVendorName,
})

function toStockMovement(e: StockHistoryEntryDto): StockMovement {
  const common = { approvedAt: e.approvedAt, quantity: e.quantity, balance: e.balanceAfter }
  if (e.direction == null || e.documentId == null)
    return { ...common, direction: null, reason: e.reason ?? '', adjustedBy: e.adjustedBy ?? '' }
  return {
    ...common,
    documentId: e.documentId,
    docNo: e.docNo ?? '',
    direction: e.direction,
    docDate: e.docDate,
    vendorName: e.vendorName,
    plateNo: e.plateNo,
    unitPrice: e.direction === 'IN' ? e.unitPrice : null,
    vatIncluded: e.vatIncluded ?? false,
    amount:
      e.direction !== 'IN'
        ? null
        : e.amountWithVat != null
          ? e.amountWithVat
          : e.unitPrice == null
            ? null
            : e.vatIncluded
              ? e.quantity * e.unitPrice
              : toTotal(e.quantity * e.unitPrice),
  }
}

/** 품목 입출고 내역 한 페이지 */
export const toStockHistory = (h: StockHistoryDto): StockHistory => ({
  partId: h.partId,
  code: h.code,
  name: h.name,
  unit: h.unit,
  from: h.from,
  to: h.to,
  startBalance: h.startBalance,
  endBalance: h.endBalance,
  inQuantity: h.inQuantity,
  outQuantity: h.outQuantity,
  adjustedQuantity: h.adjustedQuantity,
  inAmount: totalOf(h.inAmountWithVat, h.inAmount) ?? 0,
  totalCount: h.totalCount,
  page: h.page,
  size: h.size,
  movements: h.entries.map(toStockMovement),
})

/* ---------- 문서 ---------- */

export const toDocumentSummary = (d: DocumentSummaryDto): DocumentSummary => ({
  id: d.id,
  docNo: d.docNo,
  direction: d.direction,
  docType: d.docType ?? (d.direction === 'IN' ? '입고 서류' : '정비일지'),
  vendorName: d.vendorName ?? d.rawVendor,
  plateNo: d.plateNo ?? d.rawPlate,
  vehicleLabel: d.vehicleTypeName,
  docDate: d.docDate,
  registeredById: d.registeredBy?.id ?? null,
  registeredBy: d.registeredBy?.name ?? '-',
  registeredAt: d.registeredAt,
  status: d.status,
  readStatus: d.readStatus,
  issueCount: d.blockingLineCount,
  canApprove: d.canApprove,
  autoForwarded: d.autoForwarded,
  itemCount: d.itemCount,
  amount: d.direction === 'IN' ? totalOf(d.totalAmountWithVat, d.totalAmount) : null,
  rejectReason: d.rejectReason,
  rejectResolution: d.rejectResolution,
})

/** 단위 칸과 줄 금액. 금액을 안 주는 예전 응답일 때만 직접 계산함 */
function toItemUnits(i: MechanicItemView | AdminItemView) {
  const units = {
    rawUnit: i.rawUnit ?? null,
    unit: i.unit ?? null,
    unitsPerSet: i.unitsPerSet ?? null,
    stockUnit: i.stockUnit ?? null,
    unitFactor: i.unitFactor ?? 1,
  }
  return { ...units, amount: i.amount !== undefined ? i.amount : lineAmount(i, unitFactor(units)) }
}

function toAdminItem(i: AdminItemView): DocumentItem {
  const blocking = i.checks.filter((c) => c.blocking)
  return {
    id: i.id,
    lineNo: i.lineNo,
    rawName: i.rawName,
    rawPartNo: i.rawPartNo,
    partKind: i.kind?.name ?? null,
    partId: i.part?.id ?? null,
    partCode: i.part?.code ?? null,
    partName: i.part?.name ?? null,
    mappingMethod: i.mappingMethod,
    recommendations: i.recommendations.map((r) => r.name),
    candidates: i.candidates.map((c) => ({ partId: c.partId, code: c.code, name: c.name, fitsVehicle: c.fitsVehicle })),
    quantity: i.quantity,
    unitPrice: i.unitPrice,
    ...toItemUnits(i),
    unitChoices: i.unitChoices ?? (i.unitsPerSet != null ? ['SET', 'EA'] : []),
    notPart: i.notPart,
    issue: i.notPart ? null : (blocking[0]?.label ?? null),
    warnings: i.checks.filter((c) => !c.blocking).map((c) => c.label),
    checkCodes: i.checks.map((c) => c.code),
    referencePrice: i.referencePrice,
    priceDiffPercent: i.priceDiffPercent,
  }
}

export function toDocumentDetail(d: AdminDocumentDetail): DocumentDetail {
  const itemCodes = new Set(d.items.flatMap((i) => i.checks.map((c) => c.code)))
  return {
    id: d.id,
    docNo: d.docNo,
    direction: d.direction,
    docType: d.docType ?? (d.direction === 'IN' ? '입고 서류' : '정비일지'),
    vendorName: d.vendor?.name ?? d.rawVendor,
    plateNo: d.vehicle?.plateNo ?? d.rawPlate,
    vehicleLabel: d.vehicle ? `${d.vehicle.typeName} · ${d.vehicle.modelYear}년식` : null,
    docDate: d.docDate,
    registeredById: d.registeredBy?.id ?? null,
    registeredBy: d.registeredBy?.name ?? '-',
    registeredAt: d.registeredAt,
    status: d.status,
    readStatus: d.readStatus,
    issueCount: d.blockingLineCount,
    canApprove: d.canApprove,
    autoForwarded: d.autoForwarded,
    itemCount: d.items.length,
    amount:
      d.direction !== 'IN'
        ? null
        : d.vatIncluded
          ? amountTotal(d.items)
          : toTotal(d.totalAmount),
    vatIncluded: d.vatIncluded ?? false,
    rejectReason: d.reject?.reason ?? d.cancelReason,
    rejectResolution: d.reject?.resolution ?? null,
    photoUrl: photoUrl(d.photoId),
    items: d.items.map(toAdminItem),
    // 문서 단위 확인 항목 중 승인을 막는 것. 줄에도 같은 코드가 걸린 것은 줄에서 보여 주므로 뺌
    documentIssues: d.checks.filter((c) => c.blocking && !itemCodes.has(c.code)).map((c) => c.label),
    // 승인을 막지 않는 문서 경고 중 머리 정보에 보여 줄 것(정비원 미확인은 머리 배지로 따로 보여 줌)
    documentWarnings: d.checks
      .filter((c) => !c.blocking)
      .map((c) => c.code)
      .filter((code): code is DocumentWarningCode => (DOCUMENT_WARNING_CODES as readonly string[]).includes(code)),
    docDateDiffDays: d.basis?.docDateDiffDays ?? null,
    dateCheckDays: d.basis?.dateCheckDays ?? null,
    priceTolerancePercent: d.basis?.priceTolerancePercent ?? null,
    approvedBy: d.approvedBy?.name ?? null,
    approvedAt: d.approvedAt,
    mechanicDeadlineAt: d.mechanicDeadlineAt,
    version: d.version,
    vendorId: d.vendor?.id ?? null,
    vehicleId: d.vehicle?.id ?? null,
    rawVendor: d.rawVendor,
    rawPlate: d.rawPlate,
    rawDocDate: d.rawDocDate ?? null,
  }
}

function toMechanicItem(i: MechanicItemView): DocumentItem {
  return {
    id: i.id,
    lineNo: i.lineNo,
    rawName: i.rawName,
    rawPartNo: i.rawPartNo,
    partKind: i.kindName,
    partId: null,
    partCode: i.partCode,
    partName: i.partName,
    mappingMethod: i.mappingMethod,
    recommendations: [],
    candidates: [],
    quantity: i.quantity,
    unitPrice: i.unitPrice,
    ...toItemUnits(i),
    unitChoices: [],
    notPart: i.notPart,
    issue: i.needsCheck ? '관리팀 확인 필요' : null,
    warnings: [],
    checkCodes: [],
    referencePrice: null,
    priceDiffPercent: null,
  }
}

/** 정비원 본인 문서. 관리팀 상세와 같은 타입으로 바꿔 화면을 같이 씀 */
export function toMechanicDocument(d: MechanicDocumentView): DocumentDetail {
  const items = d.items.map(toMechanicItem)
  return {
    id: d.id,
    docNo: d.docNo,
    direction: d.direction,
    docType: d.docType ?? (d.direction === 'IN' ? '입고 서류' : '정비일지'),
    vendorName: d.vendorName ?? d.rawVendor,
    plateNo: d.plateNo ?? d.rawPlate,
    // 차종 · 연식 · 동력(M-06 차량 카드)
    vehicleLabel: vehicleLabelOf(d.vehicle),
    docDate: d.docDate,
    registeredById: null,
    registeredBy: '',
    registeredAt: d.registeredAt,
    status: d.status,
    readStatus: d.readStatus,
    issueCount: items.filter((i) => i.issue).length,
    canApprove: false,
    autoForwarded: d.autoForwarded,
    itemCount: items.length,
    amount: d.direction === 'IN' ? toTotal(amountTotal(items)) : null,
    rejectReason: d.reject?.reason ?? null,
    rejectResolution: d.reject?.resolution ?? null,
    retakeReason: d.retakeReason ?? null,
    reshootOfId: d.reshootOf?.id ?? null,
    directionMismatch: d.directionMismatch,
    photoUrl: photoUrl(d.photoId),
    items,
    documentIssues: d.readError ? [d.readError] : [],
    vatIncluded: false,
    documentWarnings: [],
    docDateDiffDays: null,
    dateCheckDays: null,
    priceTolerancePercent: null,
    approvedBy: null,
    approvedAt: null,
    mechanicDeadlineAt: d.mechanicDeadlineAt,
    version: d.version,
    vendorId: d.vendorId,
    vehicleId: d.vehicle?.id ?? null,
    rawVendor: d.rawVendor,
    rawPlate: d.rawPlate,
    rawDocDate: null,
    samePhotoDocs: (d.samePhotoDocs ?? []).map((s) => ({
      id: s.id,
      docNo: s.docNo,
      status: s.status,
      rawPlate: s.rawPlate,
      vehicleId: s.vehicle?.id ?? null,
      plateNo: s.vehicle?.plateNo ?? s.rawPlate,
      vehicleLabel: vehicleLabelOf(s.vehicle),
      items: s.items.map(toMechanicItem),
    })),
  }
}

/** 차종 · 연식 · 동력(M-06 차량 카드) */
const vehicleLabelOf = (v: VehicleRef | null | undefined) =>
  v ? `${v.typeName} · ${v.modelYear}년식 · ${POWERTRAIN_LABEL[v.powertrain]}` : null

/* ---------- 근무조 ---------- */

/** 서버가 준 근무 시작·퇴근 시각을 'HH:mm ~ HH:mm'(KST)으로. 자정 퇴근은 24:00 */
const shiftTime = (startAt: string, endAt: string) => {
  const time = (iso: string) => formatKst(new Date(iso)).split(' ')[1]
  const end = time(endAt)
  return `${time(startAt)} ~ ${end === '00:00' ? '24:00' : end}`
}

/**
 * 서버는 [지금 근무조, 바로 전 근무조]를 줌.
 * 바로 전 근무조를 아직 마감하지 않았고 기한도 안 지났으면 그것을 먼저 마감하게 함.
 */
export function toCurrentShift(list: ShiftStatusView[], now = Date.now()): CurrentShift | null {
  const [current, previous] = list
  const target =
    previous && !previous.closing && Date.parse(previous.closingDeadlineAt) > now ? previous : current
  return target ? toShift(target) : null
}

export const toShift = (s: ShiftStatusView): CurrentShift => ({
  shiftDate: s.shiftDate,
  shiftType: s.shiftType,
  shiftTime: shiftTime(s.shiftStartAt, s.shiftEndAt),
  opensAt: s.closingOpensAt,
  deadline: s.closingDeadlineAt,
  outCount: s.outCount,
  pendingConfirmCount: s.pendingMechanicCount,
  openRejectedCount: s.openRejectedCount,
  openRetakeCount: s.openRetakeCount ?? 0,
  result: s.closing?.result ?? null,
  canRegisteredAll: s.canRegisteredAll,
  canNoUsage: s.canNoUsage,
})

const CLOSING_RESULTS: ClosingResult[] = ['REGISTERED_ALL', 'NO_USAGE', 'DAY_OFF', 'ADMIN_CONFIRMED']

export const toMechanicClosingRow = (w: WeekRow): MechanicClosingRow => ({
  mechanicId: w.userId,
  mechanic: w.userName,
  shiftType: w.shiftType,
  days: w.days.map(
    (c): ClosingDay => ({
      date: c.shiftDate,
      result: CLOSING_RESULTS.includes(c.state as ClosingResult) ? (c.state as ClosingResult) : null,
      open: c.state === 'WAITING',
      none: c.state === 'NONE',
      outCount: c.outCount,
    }),
  ),
})

/* ---------- 대시보드 ---------- */

export function toDashboard(d: Dashboard): DashboardData {
  const closings = d.week.map(toMechanicClosingRow)
  return {
    todayRegistered: {
      total: d.today.registeredIn + d.today.registeredOut,
      in: d.today.registeredIn,
      out: d.today.registeredOut,
    },
    todayApproved: d.today.approved,
    reviewPending: { total: d.reviewPending, blocked: d.reviewBlocked, approvable: d.reviewApprovable },
    readFailed: d.readFailed,
    unclosedShifts: d.unclosedShifts,
    lowStock: { total: d.stockNegative + d.stockShortage, negative: d.stockNegative },
    mechanicClosings: closings,
    lowStocks: d.stockAlerts.map(toStockItem),
  }
}

/** 문서 상세들에서 승인을 막는 확인 항목을 까닭별로 셈(많은 순). 부품 아님 줄은 빼고, 줄과 겹치는 문서 항목은 줄에서만 셈 */
export function toCheckReasonCounts(docs: AdminDocumentDetail[]): CheckReasonCount[] {
  const counts = new Map<string, CheckReasonCount>()
  const add = (check: { code: string; label: string }) => {
    const found = counts.get(check.code)
    if (found) found.count += 1
    else counts.set(check.code, { code: check.code, label: check.label, count: 1 })
  }
  for (const doc of docs) {
    const lineChecks = doc.items.filter((i) => !i.notPart).flatMap((i) => i.checks.filter((c) => c.blocking))
    const lineCodes = new Set(lineChecks.map((c) => c.code))
    lineChecks.forEach(add)
    doc.checks.filter((c) => c.blocking && !lineCodes.has(c.code)).forEach(add)
  }
  return [...counts.values()].sort((a, b) => b.count - a.count)
}

/* ---------- 결산 ---------- */

export const toSettlement = (s: Settlement): SettlementData => ({
  rows: s.byPart.map((p) => ({
    partCode: p.code,
    partName: p.name,
    startQty: p.start,
    inQty: p.in,
    outQty: p.out,
    adjustedQty: p.adjusted,
    endQty: p.end,
    inAmount: totalOf(p.inAmountWithVat, p.inAmount) ?? 0,
    inSupply: p.inAmount,
  })),
  vendors: s.byVendor.map((v) => ({
    vendor: v.vendorName ?? '미확인',
    count: v.documentCount,
    amount: totalOf(v.amountWithVat, v.amount) ?? 0,
    supply: v.amount,
  })),
  vehicles: s.byVehicle.map((v) => ({
    plateNo: v.plateNo ?? '미확인',
    vehicleLabel: v.typeName,
    count: v.documentCount,
    lineCount: v.lineCount,
    outQty: v.quantity,
  })),
  documents: s.documents.map((d) => ({
    id: d.id,
    docNo: d.docNo,
    direction: d.direction,
    day: d.day,
    vendorName: d.vendorName,
    plateNo: d.plateNo,
    amount: d.direction === 'IN' ? totalOf(d.amountWithVat, d.amount) : null,
    supply: d.direction === 'IN' ? d.amount : null,
  })),
  totalInAmount: totalOf(s.totalInAmountWithVat, s.totalInAmount) ?? 0,
  totalInSupply: s.totalInAmount,
  unapprovedCount: s.unconfirmedCount,
  adjustments: s.adjustments,
})

/* ---------- 기준 정보 ---------- */

export const toVehicle = (v: VehicleView): Vehicle => ({
  id: v.id,
  plateNo: v.plateNo,
  typeId: v.typeId,
  vehicleType: v.typeName,
  powertrain: v.powertrain,
  modelYear: v.modelYear,
  active: v.active,
})

export const toVehicleType = (t: VehicleTypeView): VehicleType => ({
  id: t.id,
  code: t.code,
  name: t.name,
  powertrain: t.powertrain,
  maker: t.maker,
  segment: t.segment,
  active: t.active,
})

export const toVendor = (v: VendorView): Vendor => ({
  id: v.id,
  name: v.name,
  aliases: v.aliases.map((a) => a.alias).join(', '),
  aliasList: v.aliases,
  vatIncluded: v.vatIncluded ?? null,
  active: v.active,
})

export const toAlias = (a: AliasView): Alias => ({
  id: a.id,
  alias: a.aliasText,
  partKind: a.kindName,
  fixedCode: a.fixedPartCode,
  fixedVendor: a.fixedVendorName,
  source: a.source,
  active: a.active,
})

export const toPartKind = (k: PartKindView): PartKind => ({ id: k.id, name: k.name, partGroup: k.partGroup })

export const toPart = (p: PartView): Part => ({
  id: p.id,
  code: p.code,
  name: p.name,
  kindName: p.kindName,
  active: p.active,
  unitsPerSet: p.unitsPerSet ?? null,
  containerCapacity: p.containerCapacity ?? null,
  containerUnit: p.containerUnit ?? null,
  application: {
    scope: p.scope,
    powertrain: p.powertrain,
    yearFrom: p.yearFrom,
    yearTo: p.yearTo,
    vehicleTypeIds: p.vehicleTypeIds,
  },
})

export const toSetting = (s: SettingView): SettingItem => {
  // 서버 설명은 "이름. 자세한 설명" 모양. 첫 문장만 이름으로 씀
  const end = s.description.indexOf('. ')
  return {
    key: s.key,
    label: end < 0 ? s.description : s.description.slice(0, end),
    value: s.value,
    type: s.type,
    defaultValue: s.defaultValue,
    group: s.group,
    description: end < 0 ? '' : s.description.slice(end + 2),
    // 비어 있으면 서버가 기본값을 씀
    changed: s.value !== '' && s.value !== s.defaultValue,
  }
}
