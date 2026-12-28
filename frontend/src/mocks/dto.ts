/**
 * 목업 DB(화면 도메인 모양) → 백엔드 응답 모양(api/dto.ts).
 * 실제 백엔드와 같은 JSON을 돌려줘야 화면이 목업·실서버에서 같은 코드로 돌아감.
 */
import type {
  AdminDocumentDetail,
  CheckView,
  DocumentSummaryDto,
  MechanicDocumentView,
  StockRow,
  UserResponse,
} from '@/api/dto'
import { unitFactor } from '@/lib/units'
import type { User } from '@/types/domain'
import { CHECK_LABEL, documentChecks, itemCheck, kindId, partByCode, partPurchases, userById, vatAmounts, vehicleByPlate, vendorByName } from './data/db'
import { inactiveUserIds, type DocRecord, type PartRecord } from './data/db'

/** 목업 시각(타임존 없는 로컬 문자열)을 백엔드처럼 ISO UTC로 */
export const toInstant = (local: string | null) => (local ? new Date(local).toISOString() : null)

const idName = (id: number, name: string) => ({ id, name })

export const toUserResponse = (u: User): UserResponse => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  shiftType: u.shiftType,
  active: !inactiveUserIds.has(u.id),
  locked: false,
  passwordSet: true,
  passwordTemporary: false,
})

export const toStockRow = (p: PartRecord): StockRow => ({
  partId: p.partId,
  code: p.partCode,
  name: p.partName,
  kindName: p.partKind,
  partGroup: p.partCode.split('-')[0],
  scope: 'ALL',
  unit: p.unit,
  safetyStock: p.safetyStock,
  opening: p.opening,
  confirmedIn: p.confirmedIn,
  confirmedOut: p.confirmedOut,
  adjusted: p.adjusted,
  onHand: p.onHand,
  status: p.status,
  statusLabel: p.status === 'NEGATIVE' ? '음수' : p.status === 'SHORTAGE' ? '부족' : '정상',
  active: p.active,
  lastVendorName: partPurchases(p.partCode)[0]?.vendorName ?? null,
})

const check = (code: string, blocking = true): CheckView => ({ code, label: CHECK_LABEL[code] ?? code, blocking })

const vehicleTypeName = (doc: DocRecord) => vehicleByPlate(doc.plateNo)?.vehicleType ?? null

export const toSummaryDto = (doc: DocRecord): DocumentSummaryDto => ({
  id: doc.id,
  docNo: doc.docNo,
  direction: doc.direction,
  status: doc.status,
  readStatus: doc.readStatus,
  docType: doc.docType,
  vendorName: vendorByName(doc.vendorName)?.name ?? null,
  rawVendor: doc.vendorName,
  plateNo: vehicleByPlate(doc.plateNo)?.plateNo ?? null,
  rawPlate: doc.plateNo,
  vehicleTypeName: vehicleTypeName(doc),
  docDate: doc.docDate,
  shiftDate: doc.registeredAt.slice(0, 10),
  registeredAt: toInstant(doc.registeredAt)!,
  registeredBy: idName(doc.registeredById, doc.registeredBy),
  mechanicDeadlineAt: doc.mechanicDeadlineAt,
  autoForwarded: doc.autoForwarded,
  itemCount: doc.items.length,
  blockingLineCount: doc.issueCount,
  canApprove: doc.canApprove,
  totalAmount: doc.amount == null ? null : vatAmounts(doc.amount, doc.vatIncluded).supply,
  totalAmountWithVat: doc.amount == null ? null : vatAmounts(doc.amount, doc.vatIncluded).withVat,
  approvedAt: toInstant(doc.approvedAt),
  rejectReason: doc.rejectReason,
  rejectResolution: doc.rejectResolution,
})

const reject = (doc: DocRecord) =>
  doc.rejectReason
    ? {
        reason: doc.rejectReason,
        rejectedAt: new Date().toISOString(),
        rejectedBy: idName(7, userById(7).name),
        resolution: doc.rejectResolution,
        resolvedAt: doc.rejectResolution ? new Date().toISOString() : null,
        newDocument: null,
      }
    : null

/** 차량번호로 찾은 차량(차종·연식·동력) */
function vehicleRef(plateNo: string | null) {
  const vehicle = vehicleByPlate(plateNo)
  return vehicle
    ? {
        id: vehicle.id,
        plateNo: vehicle.plateNo,
        typeCode: vehicle.vehicleType,
        typeName: vehicle.vehicleType,
        powertrain: vehicle.powertrain,
        modelYear: vehicle.modelYear,
      }
    : null
}

export function toDetailDto(doc: DocRecord): AdminDocumentDetail {
  const vendor = vendorByName(doc.vendorName)
  return {
    id: doc.id,
    docNo: doc.docNo,
    direction: doc.direction,
    status: doc.status,
    readStatus: doc.readStatus,
    readError: doc.readStatus === 'FAILED' ? '사진에서 글자를 읽지 못했습니다.' : null,
    docType: doc.docType,
    vendor: vendor ? idName(vendor.id, vendor.name) : null,
    rawVendor: doc.vendorName,
    vehicle: vehicleRef(doc.plateNo),
    rawPlate: doc.writtenPlate ?? doc.plateNo,
    rawDocDate: doc.rawDocDate,
    docDate: doc.docDate,
    shiftDate: doc.registeredAt.slice(0, 10),
    registeredAt: toInstant(doc.registeredAt)!,
    registeredBy: idName(doc.registeredById, doc.registeredBy),
    mechanicDeadlineAt: doc.mechanicDeadlineAt,
    mechanicConfirmedAt: null,
    autoForwarded: doc.autoForwarded,
    approvedBy: doc.approvedBy ? idName(7, doc.approvedBy) : null,
    approvedAt: toInstant(doc.approvedAt),
    cancelReason: null,
    photoId: doc.id,
    version: doc.version,
    canApprove: doc.canApprove,
    blockingLineCount: doc.issueCount,
    basis: { priceTolerancePercent: 30, dateCheckDays: doc.dateCheckDays ?? 30, registeredDate: doc.registeredAt.slice(0, 10), docDateDiffDays: doc.docDateDiffDays },
    checks: [
      ...documentChecks(doc).map((code) => check(code)),
      ...doc.documentWarnings.map((code) => check(code, false)),
      ...(doc.autoForwarded ? [check('MECHANIC_UNCONFIRMED', false)] : []),
    ],
    items: doc.items.map((item) => {
      const code = itemCheck(item, doc.direction)
      const part = item.partCode ? partByCode(item.partCode) : undefined
      return {
        id: item.id,
        itemNo: `${doc.docNo}-${item.lineNo}`,
        lineNo: item.lineNo,
        rawName: item.rawName,
        rawPartNo: item.rawPartNo,
        kind: item.partKind ? idName(kindId(item.partKind), item.partKind) : null,
        part: part ? { id: part.partId, code: part.partCode, name: part.partName } : null,
        mappingMethod: item.mappingMethod,
        mappingLabel: item.mappingMethod,
        recommendations: item.recommendations.map((name) => idName(kindId(name), name)),
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        amount: item.amount,
        rawUnit: item.rawUnit,
        unit: item.unit,
        unitsPerSet: item.unitsPerSet,
        unitChoices: item.unitsPerSet != null ? ['SET', 'EA'] : item.unitChoices,
        unitFactor: unitFactor(item),
        stockUnit: item.stockUnit,
        notPart: item.notPart,
        referencePrice: part?.price ?? null,
        referenceSource: part ? 'INITIAL' : null,
        priceDiffPercent:
          part?.price && item.unitPrice != null
            ? Math.round(((item.unitPrice - part.price) / part.price) * 1000) / 10
            : null,
        checks: [...(code ? [check(code)] : []), ...item.warnings.map((w) => ({ code: 'WARNING', label: w, blocking: false }))],
        candidates: item.candidates.map((c) => ({ ...c, scope: 'TYPE' })),
      }
    }),
    totalAmount: doc.amount == null ? null : vatAmounts(doc.amount, doc.vatIncluded).supply,
    vatIncluded: doc.vatIncluded,
    reject: reject(doc),
    reshootOf: doc.reshootOf ? idName(doc.reshootOf, '') : null,
  }
}

export function toMechanicDto(doc: DocRecord): MechanicDocumentView {
  return {
    id: doc.id,
    docNo: doc.docNo,
    direction: doc.direction,
    status: doc.status,
    readStatus: doc.readStatus,
    readError: doc.readStatus === 'FAILED' && !doc.retakeReason ? '사진에서 글자를 읽지 못했습니다.' : null,
    retakeReason: doc.retakeReason ?? null,
    docType: doc.docType,
    rawVendor: doc.vendorName,
    vendorId: vendorByName(doc.vendorName)?.id ?? null,
    vendorName: vendorByName(doc.vendorName)?.name ?? null,
    rawPlate: doc.plateNo,
    plateNo: vehicleByPlate(doc.plateNo)?.plateNo ?? null,
    docDate: doc.docDate,
    shiftDate: doc.registeredAt.slice(0, 10),
    registeredAt: toInstant(doc.registeredAt)!,
    mechanicDeadlineAt: doc.mechanicDeadlineAt,
    autoForwarded: doc.autoForwarded,
    directionMismatch: false,
    photoId: doc.id,
    items: doc.items.map((item) => ({
      id: item.id,
      lineNo: item.lineNo,
      rawName: item.rawName,
      rawPartNo: item.rawPartNo,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      amount: item.amount,
      rawUnit: item.rawUnit,
      unit: item.unit,
      unitsPerSet: item.unitsPerSet,
      unitFactor: unitFactor(item),
      stockUnit: item.stockUnit,
      mappingMethod: item.mappingMethod,
      needsCheck: Boolean(item.issue),
      notPart: item.notPart,
      kindName: item.partKind,
      partCode: item.partCode,
      partName: item.partName,
    })),
    reject: reject(doc),
    reshootOf: doc.reshootOf ? idName(doc.reshootOf, '') : null,
    version: doc.version,
    vehicle: vehicleRef(doc.plateNo),
  }
}
