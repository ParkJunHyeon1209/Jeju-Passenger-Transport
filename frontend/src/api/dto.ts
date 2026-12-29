/**
 * 백엔드(Spring) 응답 모양. backend/src/main/java/com/jeju/inventory 의 record와 같은 이름·필드.
 * BigDecimal은 JSON 숫자, Instant는 ISO UTC 문자열, LocalDate는 'YYYY-MM-DD'.
 * 화면은 이 타입을 직접 쓰지 않고 `adapters.ts`로 바꾼 도메인 타입을 씀.
 */
import type {
  ClosingResult,
  Direction,
  DocStatus,
  MappingMethod,
  PartScope,
  Powertrain,
  ReadStatus,
  Role,
  ShiftType,
  StockStatus,
  UnitKind,
  StockUnit,
} from '@/types/domain'

export interface IdName {
  id: number
  name: string
}

/* ---------- 로그인 (auth/AuthController) ---------- */

export type LoginStep = 'DONE' | 'PASSWORD_CHANGE'

export interface MeResponse {
  id: number
  name: string
  email: string
  role: Role
  shiftType: ShiftType | null
}

/** GET /auth/me와 로그인 응답의 내 정보 */
export interface MyInfoResponse extends MeResponse {
  /** 자동 로그아웃까지의 시간(분). 서버 설정값 */
  idleMinutes: number
}

export interface LoginResponse {
  next: LoginStep
  user: MyInfoResponse | null
}

export interface UserResponse extends MeResponse {
  active: boolean
  locked: boolean
  passwordSet: boolean
  passwordTemporary: boolean
}

/* ---------- 문서 (document/DocumentViews) ---------- */

export type RejectResolution = 'RESHOT' | 'WITHDRAWN'

export interface CheckView {
  code: string
  label: string
  blocking: boolean
}

export interface VehicleRef {
  id: number
  plateNo: string
  typeCode: string
  typeName: string
  powertrain: Powertrain
  modelYear: number
}

export interface PartRef {
  id: number
  code: string
  name: string
}

export interface RejectView {
  reason: string
  rejectedAt: string
  rejectedBy: IdName | null
  resolution: RejectResolution | null
  resolvedAt: string | null
  newDocument: IdName | null
}

export interface MechanicItemView {
  id: number
  lineNo: number
  rawName: string
  rawPartNo: string | null
  quantity: number | null
  unitPrice: number | null
  mappingMethod: MappingMethod
  needsCheck: boolean
  notPart: boolean
  kindName: string | null
  partCode: string | null
  partName: string | null
  /** 아래 네 칸의 뜻은 AdminItemView와 같음(PR #116). 예전 응답에는 없음 */
  rawUnit?: string | null
  unit?: UnitKind | null
  unitsPerSet?: number | null
  amount?: number | null
  /** 적힌 수량에 곱해 둔 수(PR #153). 예전 응답에는 없음 */
  unitFactor?: number
  /** 오일류의 재고 단위. 그 밖은 null(PR #153) */
  stockUnit?: StockUnit | null
}

export interface MechanicDocumentView {
  id: number
  docNo: string
  direction: Direction
  status: DocStatus
  readStatus: ReadStatus
  readError: string | null
  /**
   * AI 판독이 사진 품질(흐림·잘림·서류 아님 등) 때문에 다시 찍으라고 한 사유. 없으면 null.
   * 시스템 오류로 인한 판독 실패(readError)와 다름. 백엔드 미구현이라 없으면 null로 봄
   */
  retakeReason?: string | null
  docType: string | null
  rawVendor: string | null
  /** 연결된 거래처. 등록된 거래처를 찾지 못했으면 null(거래처 미확인) */
  vendorId: number | null
  vendorName: string | null
  rawPlate: string | null
  plateNo: string | null
  docDate: string | null
  shiftDate: string | null
  registeredAt: string
  mechanicDeadlineAt: string | null
  autoForwarded: boolean
  directionMismatch: boolean
  photoId: number | null
  items: MechanicItemView[]
  reject: RejectView | null
  reshootOf: IdName | null
  version: number
  /** 연결된 차량(차종·연식·동력, M-06 차량 카드) */
  vehicle?: VehicleRef | null
  /** 같은 사진에서 나온 다른 서류(출고 한 장에 차량이 여러 대면 차량마다 나뉨). 없으면 빈 목록 */
  samePhotoDocs?: SamePhotoDocDto[]
}

export interface SamePhotoDocDto {
  id: number
  docNo: string
  status: DocStatus
  rawPlate: string | null
  vehicle: VehicleRef | null
  items: MechanicItemView[]
}

export interface DocumentSummaryDto {
  id: number
  docNo: string
  direction: Direction
  status: DocStatus
  readStatus: ReadStatus
  docType: string | null
  vendorName: string | null
  rawVendor: string | null
  plateNo: string | null
  rawPlate: string | null
  vehicleTypeName: string | null
  docDate: string | null
  shiftDate: string | null
  registeredAt: string
  registeredBy: IdName | null
  mechanicDeadlineAt: string | null
  autoForwarded: boolean
  itemCount: number
  blockingLineCount: number
  canApprove: boolean
  /** 공급가액 합계(부가세 제외) */
  totalAmount: number | null
  /** 부가세 포함 합계. 영수증은 적힌 금액 그대로(PR #26) */
  totalAmountWithVat?: number | null
  approvedAt: string | null
  rejectReason: string | null
  rejectResolution: RejectResolution | null
}

/** 검토 목록의 한 페이지(GET /documents/page). totalCount는 조건에 맞는 전체 건수 */
export interface DocumentPageDto {
  totalCount: number
  /** 0부터 */
  page: number
  size: number
  entries: DocumentSummaryDto[]
}

export interface Candidate {
  partId: number
  code: string
  name: string
  scope: string
  fitsVehicle: boolean | null
}

export interface AdminItemView {
  id: number
  itemNo: string
  lineNo: number
  rawName: string
  rawPartNo: string | null
  kind: IdName | null
  part: PartRef | null
  mappingMethod: MappingMethod
  mappingLabel: string
  recommendations: IdName[]
  /** 수량·단가는 낱개로 바꾼 값(2SET → 20) */
  quantity: number | null
  unitPrice: number | null
  /** 줄 금액. SET 줄은 수량 × 단가와 다를 수 있어 이 값을 씀 */
  amount: number | null
  notPart: boolean
  referencePrice: number | null
  referenceSource: string | null
  priceDiffPercent: number | null
  checks: CheckView[]
  candidates: Candidate[]
  /** 서류에 적힌 단위 글자 그대로(PR #116) */
  rawUnit?: string | null
  /** 서류의 수량을 무엇으로 볼지. 모르면 null */
  unit?: UnitKind | null
  /** SET당 개수. SET로 관리하지 않으면 null */
  unitsPerSet?: number | null
  /** 이 줄에서 고를 수 있는 단위. 비어 있으면 고르지 않는 부품(PR #153) */
  unitChoices?: UnitKind[]
  /** 적힌 수량에 곱해 둔 수(1드럼 → 200). 안 바꿨으면 1(PR #153) */
  unitFactor?: number
  /** 오일류의 재고 단위. 그 밖은 null(PR #153) */
  stockUnit?: StockUnit | null
}

export interface AdminDocumentDetail {
  id: number
  docNo: string
  direction: Direction
  status: DocStatus
  readStatus: ReadStatus
  readError: string | null
  docType: string | null
  vendor: IdName | null
  rawVendor: string | null
  vehicle: VehicleRef | null
  rawPlate: string | null
  /** 서류에 적힌 일자 글자 그대로(PR #23) */
  rawDocDate?: string | null
  docDate: string | null
  shiftDate: string | null
  registeredAt: string
  registeredBy: IdName | null
  mechanicDeadlineAt: string | null
  mechanicConfirmedAt: string | null
  autoForwarded: boolean
  approvedBy: IdName | null
  approvedAt: string | null
  cancelReason: string | null
  photoId: number | null
  version: number
  canApprove: boolean
  blockingLineCount: number
  checks: CheckView[]
  /** 판단 근거: 그때 적용한 기준값 */
  basis: { priceTolerancePercent: number; dateCheckDays: number; registeredDate: string; docDateDiffDays: number | null }
  items: AdminItemView[]
  /** 공급가액 합계(부가세 제외) */
  totalAmount: number | null
  /** 줄의 단가·금액에 부가세가 이미 들어 있는지(영수증·부가세 포함 거래처) */
  vatIncluded?: boolean
  reject: RejectView | null
  reshootOf: IdName | null
}

/* ---------- 근무조 (shift/ShiftService) ---------- */

export interface ClosingView {
  result: ClosingResult
  resultLabel: string
  outCount: number
  closedAt: string
  processedBy: number | null
  note: string | null
}

export interface ShiftStatusView {
  shiftDate: string
  shiftType: ShiftType
  shiftStartAt: string
  shiftEndAt: string
  outCount: number
  pendingMechanicCount: number
  openRejectedCount: number
  /** AI 판독이 재촬영을 요구했는데 아직 다시 찍거나 취소하지 않은 문서 수(백엔드 미구현이면 0) */
  openRetakeCount?: number
  /** 마감할 수 있게 되는 시각(퇴근 1시간 전) */
  closingOpensAt: string
  closingDeadlineAt: string
  closing: ClosingView | null
  canRegisteredAll: boolean
  canNoUsage: boolean
}

/** 마감 결과, 또는 UNCLOSED(기한 지남)·WAITING(기한 전)·NONE(확인 대상 아님) */
export type WeekState = ClosingResult | 'UNCLOSED' | 'WAITING' | 'NONE'

export interface WeekCell {
  shiftDate: string
  state: WeekState
  stateLabel: string
  outCount: number
}

export interface WeekRow {
  userId: number
  userName: string
  shiftType: ShiftType
  days: WeekCell[]
}

/* ---------- 재고 (stock/StockQueryService) ---------- */

export interface StockRow {
  partId: number
  code: string
  name: string
  kindName: string
  partGroup: string
  scope: string
  unit: string
  safetyStock: number
  opening: number
  confirmedIn: number
  confirmedOut: number
  adjusted: number
  onHand: number
  status: StockStatus
  statusLabel: string
  active: boolean
  /** 마지막으로 입고된 거래처. 구매 기록이 없으면 null */
  lastVendorName: string | null
}

/** 부족·음수 품목의 구매 정보 GET /api/stock/alerts/{partId}. 부족·음수가 아니면 404 NOT_IN_ALERTS */
export interface StockAlertDetail {
  partId: number
  code: string
  name: string
  /** 단가의 기준 단위 */
  unit: string
  /** 거래처별 마지막 입고, 최근 순 */
  vendors: {
    vendorName: string
    /** 서류 일자(YYYY-MM-DD) */
    lastInDate: string
    /** 부가세를 뺀 단가. 기록이 없으면 null */
    lastUnitPrice: number | null
  }[]
  /** vendorName이 있으면 그 거래처에서만 쓰는 품번 */
  partNumbers: { partNo: string; vendorName: string | null }[]
}

/**
 * 품목별 입출고 내역 GET /api/stock/{partId}/history?from&to&page&size
 * - 확정(승인)된 문서의 그 표준코드 줄(부품 아님 줄은 뺌)과 재고 조정. 기간은 승인일·조정일(KST) 기준
 * - 재고 조정 줄은 documentId·docNo·direction이 null이고 reason·adjustedBy가 있음. quantity는 줄었으면 음수
 * - 승인 시각 최신순, 서버에서 페이지를 나눔(page는 0부터, size 기본 50)
 * - balanceAfter: 그 줄까지 반영한 재고(기초재고부터 누적, SUM OVER로 계산)
 */
export interface StockHistoryEntryDto {
  documentId: number | null
  docNo: string | null
  direction: Direction | null
  docDate: string | null
  /** 재고에 반영된 시각(승인 시각) */
  approvedAt: string
  vendorName: string | null
  plateNo: string | null
  quantity: number
  /** 입고만, 서류에 적힌 단가 그대로 */
  unitPrice: number | null
  /** unitPrice에 부가세가 이미 들어 있는지(영수증, PR #26) */
  vatIncluded?: boolean
  /** 입고만, 이 줄의 부가세 포함 금액 */
  amountWithVat?: number | null
  balanceAfter: number
  reason: string | null
  adjustedBy: string | null
}

export interface StockHistoryDto {
  partId: number
  code: string
  name: string
  unit: string
  from: string
  to: string
  /** 기간 시작 직전 재고 */
  startBalance: number
  /** 기간 끝 재고 */
  endBalance: number
  /** 기간 안 입고·출고 합계(모든 페이지) */
  inQuantity: number
  outQuantity: number
  adjustedQuantity: number
  /** 기간 안 입고 금액 합계, 공급가 */
  inAmount: number
  /** 기간 안 입고 금액 합계, 부가세 포함(PR #26) */
  inAmountWithVat?: number
  totalCount: number
  page: number
  size: number
  entries: StockHistoryEntryDto[]
}

/** 재고 수정 이력(모든 품목) GET /api/stock/adjustments?from&to&keyword&page&size. 최근 것부터 */
export interface StockAdjustmentPage {
  from: string
  to: string
  /** 조건에 맞는 전체 건수 */
  totalCount: number
  page: number
  size: number
  entries: StockAdjustmentEntry[]
}

export interface StockAdjustmentEntry {
  id: number
  partId: number
  partCode: string
  partName: string
  unit: string
  adjustedAt: string
  /** 고칠 때의 전·후 재고 그대로. 알 수 없는 옛 기록만 null */
  before: number | null
  after: number | null
  /** 줄었으면 음수 */
  quantity: number
  reason: string
  adjustedBy: string
}

/** 재고 파일 미리보기 한 줄. lineNo는 엑셀에서 보이는 줄 번호(열 이름이 1번 줄) */
export interface StockImportRow {
  lineNo: number
  code: string | null
  /** 등록되지 않은 표준코드면 partId·name·unit·before가 null */
  partId: number | null
  name: string | null
  unit: string | null
  /** 지금 현재고 */
  before: number | null
  /** 파일의 수량. 읽지 못하면 null */
  after: number | null
  /** 파일의 '사유' 열 */
  reason: string | null
  status: 'CHANGE' | 'SAME' | 'ERROR'
  error: string | null
}

/** POST /api/stock/import/preview. 저장하지 않고 달라질 품목만 알려 줌 */
export interface StockImportPreview {
  fileName: string
  changed: number
  same: number
  errors: number
  rows: StockImportRow[]
}

/* ---------- 기준 정보 파일 가져오기 (master/csv/{type}) ---------- */

export type MasterCsvType = 'vehicles' | 'vendors' | 'parts' | 'aliases'
export type ImportAction = 'CREATE' | 'UPDATE' | 'SAME' | 'ERROR'

/** lineNo는 엑셀에서 보이는 줄 번호(열 이름이 1번 줄) */
export interface ImportRowResult {
  lineNo: number
  name: string | null
  action: ImportAction
  changes: string[]
  error: string | null
}

/** 미리보기(applied=false)와 반영 결과. 오류 줄이 하나라도 있으면 반영하지 않음 */
export interface ImportResult {
  fileName: string
  applied: boolean
  created: number
  updated: number
  same: number
  errors: number
  rows: ImportRowResult[]
}

/* ---------- 리포트 (report/*) ---------- */

export interface Dashboard {
  today: {
    date: string
    approved: number
    rejected: number
    inAmount: number
    /** 부가세 포함(PR #26) */
    inAmountWithVat?: number
    registeredIn: number
    registeredOut: number
  }
  reviewPending: number
  reviewApprovable: number
  reviewBlocked: number
  autoForwarded: number
  readFailed: number
  mechanicPending: number
  openRejected: number
  unclosedShifts: number
  checkDocuments: number
  stockNegative: number
  stockShortage: number
  readingJobsWaiting: number
  trend: { date: string; in: number; out: number }[]
  week: WeekRow[]
  stockAlerts: StockRow[]
}

export interface Settlement {
  from: string
  to: string
  dateBasis: string
  byPart: {
    partId: number
    code: string
    name: string
    kindName: string
    unit: string
    start: number
    in: number
    out: number
    adjusted: number
    end: number
    /** 공급가액(부가세 제외) */
    inAmount: number
    /** 부가세 포함(PR #147) */
    inAmountWithVat?: number
  }[]
  byVendor: {
    vendorId: number | null
    vendorName: string | null
    documentCount: number
    amount: number
    /** 부가세 포함(PR #26) */
    amountWithVat?: number
  }[]
  byVehicle: {
    vehicleId: number | null
    plateNo: string | null
    typeName: string | null
    documentCount: number
    lineCount: number
    quantity: number
  }[]
  documents: SettlementDocRow[]
  totalInAmount: number
  /** 부가세 포함(PR #26) */
  totalInAmountWithVat?: number
  unconfirmedCount: number
  unconfirmed: SettlementDocRow[]
  /** 기간 안 재고 조정. 조정한 순서 */
  adjustments: {
    id: number
    day: string
    partCode: string
    partName: string
    unit: string
    quantity: number
    reason: string
    adjustedBy: string
  }[]
}

export interface SettlementDocRow {
  id: number
  docNo: string
  direction: Direction
  status: string
  day: string
  vendorName: string | null
  plateNo: string | null
  amount: number | null
  /** 부가세 포함(PR #26). 영수증은 적힌 금액 그대로 */
  amountWithVat?: number | null
  /** 적힌 금액에 부가세가 들어 있는 서류(영수증) */
  vatIncluded?: boolean
  approvedAt: string | null
}

/* ---------- 기준 정보 (master/MasterViews) ---------- */

export interface VehicleView {
  id: number
  plateNo: string
  typeId: number
  typeCode: string
  typeName: string
  powertrain: Powertrain
  modelYear: number
  active: boolean
}

/** GET /api/master/vehicle-types */
export interface VehicleTypeView {
  id: number
  code: string
  name: string
  powertrain: Powertrain
  maker: string | null
  segment: string | null
  active: boolean
}

export interface VendorView {
  id: number
  name: string
  active: boolean
  /** 서류 단가에 부가세가 들어 있는지. true 포함 · false 별도 · null 모름(PR #116) */
  vatIncluded?: boolean | null
  aliases: { id: number; alias: string }[]
}

/** 부품군. code는 표준코드의 앞 세 글자(예: BRK) */
export interface PartGroupView {
  id: number
  code: string
  name: string
}

export interface PartKindView {
  id: number
  name: string
  partGroup: string
  codeCount: number
}

export interface PartView {
  id: number
  code: string
  name: string
  kindId: number
  kindName: string
  scope: PartScope
  powertrain: Powertrain | null
  yearFrom: number | null
  yearTo: number | null
  vehicleTypeIds: number[]
  active: boolean
  /** 1SET에 든 개수. SET로 관리하지 않으면 null */
  unitsPerSet?: number | null
  /** 통·드럼 하나에 든 양(L·KG)과 사 오는 단위. 오일류가 아니면 null(PR #153) */
  containerCapacity?: number | null
  containerUnit?: string | null
}

export interface AliasView {
  id: number
  aliasText: string
  kindId: number
  kindName: string
  fixedPartId: number | null
  fixedPartCode: string | null
  fixedVendorId: number | null
  fixedVendorName: string | null
  source: 'INITIAL' | 'OPERATION'
  active: boolean
}

export interface SettingView {
  key: string
  value: string
  defaultValue: string
  type: string
  group: 'REVIEW' | 'SHIFT' | 'READING' | 'PHOTO' | 'LOGIN' | 'AI'
  description: string
  updatedBy: number | null
  updatedAt: string | null
}

/* ---------- 기존 기록 정리(/api/import, 백엔드 ImportService) ---------- */

export type CandidateStatus = 'PENDING' | 'REGISTERED' | 'EXCLUDED'

/** 1단계: 올린 파일의 열 이름과 앞 5줄. 서버에 저장하지 않음 */
export interface FilePreview {
  fileName: string
  columns: string[]
  sample: string[][]
  rowCount: number
}

/** 2단계 결과. alreadyLinked = 이미 별칭·부품종류명·표준품명으로 연결되는 표기, alreadyListed = 전에 올려 목록에 있는 표기 */
export interface CandidateCreateResult {
  rowCount: number
  distinctNames: number
  created: number
  alreadyLinked: number
  alreadyListed: number
  skipped: number
}

export interface CandidateItem {
  id: number
  rawText: string
  rawPartNo: string | null
  count: number
}

/**
 * 같은 부품으로 보이는 표기 묶음(줄임말을 풀고 기호를 뺀 글자가 같음).
 * suggestedKind: null = 아직 제안 전, '' = 물었지만 제안 없음
 */
export interface CandidateGroup {
  groupKey: string
  suggestedKind: string | null
  status: CandidateStatus
  count: number
  partKindName: string | null
  excludeReason: string | null
  items: CandidateItem[]
}

/** AI 제안 한 번(요청당 5묶음). remaining이 0이 될 때까지 다시 부름 */
export interface SuggestResult {
  suggested: number
  remaining: number
}

/* ---------- 수정이력 (document/DocumentViews.AuditLogView) ---------- */

export interface AuditLogView {
  id: number
  at: string
  action: string
  actionLabel: string
  targetType: string | null
  targetId: number | null
  targetLabel: string | null
  field: string | null
  before: string | null
  after: string | null
  reason: string | null
  /** 추가·삭제처럼 바꾸기 전·후가 없는 기록의 내용 */
  detail?: Record<string, unknown> | null
  user: IdName | null
}

/** 서버 상태 점검. AI 주소·키는 값이 아니라 넣었는지만 옴. 판독 작업 수는 지금까지 남아 있는 전체 */
export interface HealthView {
  database: boolean
  photoStorageWritable: boolean
  readMode: 'AI' | 'SIMULATION'
  aiBaseUrlSet: boolean
  aiApiKeySet: boolean
  readingJobsWaiting: number
  readingJobsFailed: number
}
