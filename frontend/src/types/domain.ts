/**
 * 화면에서 쓰는 도메인 타입. 코드값(enum)은 백엔드와 같은 영문 코드를 쓰고, 화면 문구는 *_LABEL로 정함.
 * 서버 응답 모양(백엔드 record)은 `@/api/dto`에 있고, `@/api/adapters`가 이 타입으로 바꿈.
 */
import type { StockUnit, UnitKind } from '@/lib/units'

export type { StockUnit, UnitKind }
export type Role = 'MECHANIC' | 'ADMIN' | 'SERVER_ADMIN'
export const ROLE_LABEL: Record<Role, string> = { MECHANIC: '정비원', ADMIN: '관리팀', SERVER_ADMIN: '서버 관리자' }
export type ShiftType = 'DAY' | 'NIGHT'
export type Direction = 'IN' | 'OUT'

export const SHIFT_LABEL: Record<ShiftType, string> = { DAY: '주간', NIGHT: '야간' }
export const DIRECTION_LABEL: Record<Direction, string> = { IN: '입고', OUT: '출고' }

export interface User {
  id: number
  name: string
  email: string
  role: Role
  shiftType: ShiftType | null
}

/** 사용자 목록의 한 사람: 로그인 상태까지 */
export interface UserAccount extends User {
  active: boolean
  locked: boolean
  passwordSet: boolean
  passwordTemporary: boolean
}

/* ---------- 재고 ---------- */

export type StockStatus = 'NORMAL' | 'SHORTAGE' | 'NEGATIVE'
export const STOCK_STATUS_LABEL: Record<StockStatus, string> = {
  NORMAL: '정상',
  SHORTAGE: '부족',
  NEGATIVE: '음수',
}

export interface StockItem {
  partId: number
  partCode: string
  partName: string
  partKind: string
  unit: string
  opening: number
  confirmedIn: number
  confirmedOut: number
  /** 재고 조정 합계(줄었으면 음수) */
  adjusted: number
  onHand: number
  safetyStock: number
  status: StockStatus
  /** false면 사용 중지(삭제)된 부품 */
  active: boolean
  /** 마지막으로 입고된 거래처. 구매 기록이 없으면 null */
  lastVendorName: string | null
}

/** 품목 입출고 내역 한 줄. balance는 이 줄까지 반영한 재고 */
export type StockMovement = DocumentMovement | StockAdjustment

/** 재고 조정(서버 관리자가 수량을 고친 줄). 서류가 없음 */
export interface StockAdjustment {
  direction: null
  /** 조정한 시각 */
  approvedAt: string
  /** 더하거나 뺀 수량(줄었으면 음수) */
  quantity: number
  reason: string
  adjustedBy: string
  balance: number
}

export interface DocumentMovement {
  documentId: number
  docNo: string
  direction: Direction
  docDate: string | null
  approvedAt: string
  vendorName: string | null
  plateNo: string | null
  quantity: number
  /** 서류에 적힌 단가 그대로. 출고는 null */
  unitPrice: number | null
  /** 적힌 단가에 부가세가 이미 들어 있는지(영수증) */
  vatIncluded: boolean
  /** 입고 금액(부가세 포함 총액). 출고는 null */
  amount: number | null
  balance: number
}

/** 기간 안의 입출고 내역 한 페이지 */
export interface StockHistory {
  partId: number
  code: string
  name: string
  unit: string
  from: string
  to: string
  startBalance: number
  endBalance: number
  inQuantity: number
  outQuantity: number
  /** 기간 안 재고 조정 합계(줄었으면 음수) */
  adjustedQuantity: number
  /** 부가세 포함 총액 */
  inAmount: number
  totalCount: number
  page: number
  size: number
  /** 최신순 */
  movements: StockMovement[]
}

/* ---------- 문서 ---------- */

export type DocStatus = 'MECHANIC_PENDING' | 'MECHANIC_CANCELLED' | 'REVIEW_PENDING' | 'CONFIRMED' | 'REJECTED'
export const DOC_STATUS_LABEL: Record<DocStatus, string> = {
  MECHANIC_PENDING: '정비원 확인 대기',
  MECHANIC_CANCELLED: '정비원 취소',
  REVIEW_PENDING: '검토 대기',
  CONFIRMED: '확정',
  REJECTED: '반려',
}
export const ALL_DOC_STATUSES: DocStatus[] = [
  'MECHANIC_PENDING',
  'MECHANIC_CANCELLED',
  'REVIEW_PENDING',
  'CONFIRMED',
  'REJECTED',
]

export type ReadStatus = 'WAITING' | 'READING' | 'DONE' | 'FAILED'
export const READ_STATUS_LABEL: Record<ReadStatus, string> = {
  WAITING: '판독 대기',
  READING: '판독 중',
  DONE: '판독 완료',
  FAILED: '판독 실패',
}

/** 매핑방법 12가지(백엔드 MappingMethod) */
export type MappingMethod =
  | 'PART_NO_MATCH'
  | 'REGISTERED_MATCH'
  | 'REGISTERED_WITH_VEHICLE'
  | 'AI_APPROVED'
  | 'MANAGER_SELECTED'
  | 'CANDIDATE_REQUIRED'
  | 'AI_RECOMMENDED'
  | 'NO_RECOMMENDATION'
  | 'UNREGISTERED'
  | 'VEHICLE_UNKNOWN'
  | 'NO_TYPE_CODE'
  | 'READ_FAILED'

export const MAPPING_METHOD_LABEL: Record<MappingMethod, string> = {
  PART_NO_MATCH: '품번 일치',
  REGISTERED_MATCH: '등록 표기 일치',
  REGISTERED_WITH_VEHICLE: '등록 표기 + 차종',
  AI_APPROVED: 'AI 추천 승인',
  MANAGER_SELECTED: '관리팀 선택',
  CANDIDATE_REQUIRED: '후보 선택 필요',
  AI_RECOMMENDED: 'AI 추천',
  NO_RECOMMENDATION: '추천 없음',
  UNREGISTERED: '미등록',
  VEHICLE_UNKNOWN: '차량 미확인',
  NO_TYPE_CODE: '차종 코드 없음',
  READ_FAILED: '판독 실패',
}

/** 관리팀 확인이 필요한 매핑방법(승인을 막음) */
export const BLOCKING_METHODS: MappingMethod[] = [
  'CANDIDATE_REQUIRED',
  'AI_RECOMMENDED',
  'NO_RECOMMENDATION',
  'UNREGISTERED',
  'VEHICLE_UNKNOWN',
  'NO_TYPE_CODE',
  'READ_FAILED',
]

export interface CodeCandidate {
  partId: number
  code: string
  name: string
  /** 출고 문서에서 차량 조건에 맞는지(✓/✗). 입고는 null */
  fitsVehicle: boolean | null
}

export interface DocumentItem {
  id: number
  lineNo: number
  rawName: string
  rawPartNo: string | null
  partKind: string | null
  partId: number | null
  partCode: string | null
  partName: string | null
  mappingMethod: MappingMethod
  /** AI가 추천한 부품종류 이름 */
  recommendations: string[]
  /** 정한 부품종류 안의 표준코드 후보 */
  candidates: CodeCandidate[]
  /** 수량·단가는 낱개(오일류는 L·KG)로 바꾼 값(서류의 2SET → 20, 1드럼 → 200) */
  quantity: number | null
  unitPrice: number | null
  /** 서버가 계산한 줄 금액. 수량이나 단가가 없으면 null */
  amount: number | null
  /** 서류에 적힌 단위 글자 그대로 */
  rawUnit: string | null
  /** 서류의 수량을 무엇으로 볼지. 모르면 null */
  unit: UnitKind | null
  /** SET당 개수. SET로 관리하지 않는 부품이면 null */
  unitsPerSet: number | null
  /** 오일류의 재고 단위. 그 밖은 null */
  stockUnit: StockUnit | null
  /** 서버가 적힌 수량에 곱해 둔 수. 안 바꿨으면 1 */
  unitFactor: number
  /** 고를 수 있는 단위. 비어 있으면 단위를 고르지 않는 부품 */
  unitChoices: UnitKind[]
  /** 통·드럼 하나에 든 양과 사 오는 단위. 기준 정보(부품)에서 채움 */
  containerCapacity?: number | null
  containerUnit?: string | null
  notPart: boolean
  /** 승인을 막는 까닭(서버 판단). 없으면 null */
  issue: string | null
  /** 경고만 하는 항목(단가 오차 등). 승인은 막지 않음 */
  warnings: string[]
  /** 서버 확인 항목 코드(판단 근거 문장에 씀) */
  checkCodes: string[]
  /** 단가 오차를 판단한 직전 단가(입고). 부가세 포함 서류면 부가세를 더한 값, 아니면 공급가 */
  referencePrice: number | null
  /** 직전 단가와의 차이(%) */
  priceDiffPercent: number | null
}

export interface DocumentSummary {
  id: number
  docNo: string
  direction: Direction
  docType: string
  vendorName: string | null
  plateNo: string | null
  vehicleLabel: string | null
  docDate: string | null
  registeredById: number | null
  registeredBy: string
  registeredAt: string
  status: DocStatus
  readStatus: ReadStatus
  /** 승인을 막는 줄 수 */
  issueCount: number
  /** 서버가 판단한 승인 가능 여부(문서 문제 + 줄 문제) */
  canApprove: boolean
  /** 정비원 확인 기한이 지나 자동으로 넘어온 문서 */
  autoForwarded: boolean
  itemCount: number
  /** 입고 금액(부가세 포함 총액). 출고는 null */
  amount: number | null
  rejectReason: string | null
  /** 반려 문서를 정비원이 처리했는지(다시 촬영·등록 취소). 처리 전이면 null */
  rejectResolution: 'RESHOT' | 'WITHDRAWN' | null
  /** AI 판독이 사진 품질 때문에 다시 찍으라고 한 사유(정비원 화면). 없으면 null */
  retakeReason?: string | null
  /** 이 문서가 다시 찍은 원래 문서(반려·재촬영 요구 문서) id(정비원 화면). 없으면 null */
  reshootOfId?: number | null
  /** 문서종류로 짐작한 입고/출고가 등록한 구분과 다름(정비원 화면, M-05 구분 오류 안내) */
  directionMismatch?: boolean
}

/** 머리 정보에 붙는 문서 단위 경고(PRD 7장 마-2) */
export const DOCUMENT_WARNING_CODES = ['YEAR_FILLED', 'DATE_CHECK', 'VENDOR_UNREGISTERED', 'PLATE_LAST_DIGITS'] as const
export type DocumentWarningCode = (typeof DOCUMENT_WARNING_CODES)[number]

export interface DocumentDetail extends DocumentSummary {
  photoUrl: string | null
  items: DocumentItem[]
  /** 줄이 아니라 문서 전체가 승인을 막는 까닭(판독 실패, 차량 미확인 등) */
  documentIssues: string[]
  /** 줄의 단가·금액에 부가세가 이미 들어 있는지(영수증·부가세 포함 거래처). 그러면 10%를 더하지 않고 합계만 보여 줌 */
  vatIncluded: boolean
  /** 문서 단위 경고(승인은 막지 않음): 연도 보완·일자 확인·거래처 미등록·차량번호 끝 4자리만 일치. 서버 코드 그대로 */
  documentWarnings: DocumentWarningCode[]
  /** 서류 일자와 등록일의 차이(일). 서류 일자가 없으면 null */
  docDateDiffDays: number | null
  /** 일자 확인 경고 기준(일) */
  dateCheckDays: number | null
  /** 단가 오차 경고 기준(%) */
  priceTolerancePercent: number | null
  approvedBy: string | null
  approvedAt: string | null
  /** 정비원 확인 기한 */
  mechanicDeadlineAt: string | null
  version: number
  /** 기준 정보에 연결된 거래처·차량(머리 정보 수정에 씀). 연결 안 됐으면 null */
  vendorId: number | null
  vehicleId: number | null
  /** 서류에서 읽은 그대로의 거래처·차량번호 */
  rawVendor: string | null
  rawPlate: string | null
  /** 서류에 적힌 일자 글자 그대로(예: 12/3). 서버가 연도를 붙이거나 읽지 못했을 때 무엇을 읽었는지 보여 줌 */
  rawDocDate: string | null
  /** 같은 사진에서 나온 다른 서류(출고 한 장에 차량이 여러 대면 차량마다 나뉨, 정비원 화면). 없으면 빈 목록 */
  samePhotoDocs?: SamePhotoDocument[]
}

/** 같은 사진에서 나온 다른 차량의 서류(정비원 판독 결과 확인에서 차량마다 넘겨 봄) */
export interface SamePhotoDocument {
  id: number
  docNo: string
  status: DocStatus
  rawPlate: string | null
  vehicleId: number | null
  plateNo: string | null
  vehicleLabel: string | null
  items: DocumentItem[]
}

/* ---------- 근무조 마감 ---------- */

export type ClosingResult = 'REGISTERED_ALL' | 'NO_USAGE' | 'DAY_OFF' | 'ADMIN_CONFIRMED'
export const CLOSING_RESULT_LABEL: Record<ClosingResult, string> = {
  REGISTERED_ALL: '출고 등록 모두 완료',
  NO_USAGE: '쓴 부품 없음',
  DAY_OFF: '휴무',
  ADMIN_CONFIRMED: '관리팀 확인',
}

export interface CurrentShift {
  shiftDate: string
  shiftType: ShiftType
  /** 근무 시간 'HH:mm ~ HH:mm' */
  shiftTime: string
  /** 마감할 수 있게 되는 시각 */
  opensAt: string
  /** 마감 기한 */
  deadline: string
  outCount: number
  pendingConfirmCount: number
  /** 처리하지 않은 반려 문서 수 */
  openRejectedCount: number
  /** AI 판독이 재촬영을 요구했는데 처리하지 않은 문서 수 */
  openRetakeCount: number
  result: ClosingResult | null
  canRegisteredAll: boolean
  canNoUsage: boolean
}

/* ---------- 대시보드 ---------- */

export interface DashboardData {
  todayRegistered: { total: number; in: number; out: number }
  /** 오늘 승인한 문서 수 */
  todayApproved: number
  reviewPending: { total: number; blocked: number; approvable: number }
  /** 판독에 실패한 열린 문서 수 */
  readFailed: number
  /** 기한이 지났는데 마감하지 않은 근무조 수(마감 확인 시작일부터) */
  unclosedShifts: number
  lowStock: { total: number; negative: number }
  /** 정비원별 최근 7일 마감 현황 */
  mechanicClosings: MechanicClosingRow[]
  lowStocks: StockItem[]
}

/** 검토 대기 문서가 승인되지 못하는 까닭 하나(대시보드 도넛) */
export interface CheckReasonCount {
  /** 서버 확인 항목 코드(CheckCode) */
  code: string
  label: string
  count: number
}

/* ---------- 정비원별 현황 ---------- */

export interface ClosingDay {
  date: string
  /** 마감 결과. null은 마감 없음 */
  result: ClosingResult | null
  /** 아직 마감 기한 전 */
  open: boolean
  /** 확인 대상이 아닌 날(마감 확인 시작일 이전 등) */
  none: boolean
  /** 그날 등록한 출고 문서 수 */
  outCount: number
}

export interface MechanicClosingRow {
  mechanicId: number
  mechanic: string
  shiftType: ShiftType
  /** 오래된 날부터 */
  days: ClosingDay[]
}

/* ---------- 기준 정보 ---------- */

export type Powertrain = 'ELECTRIC' | 'DIESEL'
export const POWERTRAIN_LABEL: Record<Powertrain, string> = { ELECTRIC: '전기', DIESEL: '디젤' }

export interface Vehicle {
  id: number
  plateNo: string
  typeId: number
  vehicleType: string
  powertrain: Powertrain
  modelYear: number
  active: boolean
}

export interface VehicleType {
  id: number
  code: string
  name: string
  powertrain: Powertrain
  maker: string | null
  /** 차급(예: 대형 저상 전기버스) */
  segment: string | null
  /** 사용 중지한 차종은 차량·부품에서 새로 고를 수 없음 */
  active: boolean
}

export interface Alias {
  id: number
  alias: string
  partKind: string
  fixedCode: string | null
  fixedVendor: string | null
  source: 'INITIAL' | 'OPERATION'
  active: boolean
}

export interface PartKind {
  id: number
  name: string
  /** 부품군(브레이크·엔진·필터 등) */
  partGroup: string
}

/** 부품 적용범위(백엔드 PartScope) */
export type PartScope = 'ALL' | 'POWERTRAIN' | 'TYPE' | 'TYPE_YEAR'
export const PART_SCOPE_LABEL: Record<PartScope, string> = {
  ALL: '공통',
  POWERTRAIN: '동력원',
  TYPE: '차종',
  TYPE_YEAR: '차종+연식',
}

/** 부품을 쓸 수 있는 차량 조건. 비어 있으면 조건 없음 */
export interface PartApplication {
  scope: PartScope
  powertrain: Powertrain | null
  yearFrom: number | null
  yearTo: number | null
  vehicleTypeIds: number[]
}

export interface Part {
  id: number
  code: string
  name: string
  kindName: string
  active: boolean
  /** 1SET에 든 개수. SET로 관리하지 않으면 null */
  unitsPerSet: number | null
  /** 통·드럼 하나에 든 양(L·KG)과 사 오는 단위. 오일류가 아니면 null */
  containerCapacity: number | null
  containerUnit: string | null
  application: PartApplication
}

/** 품번. vendorId가 있으면 그 거래처 서류에서만 연결 */
export interface PartNumber {
  id: number
  partId: number
  partCode: string
  partName: string
  partNo: string
  vendorId: number | null
  vendorName: string | null
}

/** 표기 묶기 규칙(줄임말). 기존 기록 정리에서 표기를 묶을 때 순서대로 바꿈 */
export interface Synonym {
  id: number
  sortOrder: number
  fromText: string
  /** 비어 있으면 그 글자를 지움 */
  toText: string
  note: string | null
}

export interface SettingItem {
  key: string
  label: string
  value: string
  description: string
  /** 값 형식(백엔드 SettingKey.Type: INT·TIME·DATE·LIST·MODE·URL·STRING·JSON·TEXT) */
  type: string
  /** 비우면 쓰는 코드 기본값 */
  defaultValue: string
  /** 설정 화면 왼쪽 분류 */
  group: SettingGroup
  /** 기본값과 다른 값을 쓰는 중 */
  changed: boolean
}

/** 백엔드 SettingKey.Group */
export type SettingGroup = 'REVIEW' | 'SHIFT' | 'READING' | 'PHOTO' | 'LOGIN' | 'AI'

/** 운영 설정 분류. 이 순서대로 보임 */
export const SETTING_GROUPS: { value: SettingGroup; label: string }[] = [
  { value: 'REVIEW', label: '검토·재고 기준' },
  { value: 'SHIFT', label: '근무조·마감' },
  { value: 'READING', label: '서류 판독' },
  { value: 'PHOTO', label: '사진·재촬영' },
  { value: 'LOGIN', label: '로그인·보관' },
  { value: 'AI', label: 'AI 연결' },
]

/** 줄을 따로 잡아 펼쳐 보여야 하는 긴 값(판독 결과 JSON, AI 프롬프트) */
export const isLongSetting = (s: Pick<SettingItem, 'type'>) => s.type === 'JSON' || s.type === 'TEXT'

export interface Vendor {
  id: number
  name: string
  /** 다른 표기를 쉼표로 이은 글(목록 표시·검색용) */
  aliases: string
  aliasList: { id: number; alias: string }[]
  /** 서류 단가에 부가세가 들어 있는지. 모르면 null(서류 이름으로 판단) */
  vatIncluded: boolean | null
  active: boolean
}

/** 거래처 서류의 단가에 부가세가 들어 있는지 */
export const vendorVatLabel = (vatIncluded: boolean | null) =>
  vatIncluded == null ? '모름' : vatIncluded ? '포함' : '별도'

/* ---------- 결산 ---------- */

export interface SettlementRow {
  partCode: string
  partName: string
  startQty: number
  inQty: number
  outQty: number
  /** 기간 안 재고 조정 합계(줄었으면 음수) */
  adjustedQty: number
  endQty: number
  /** 부가세 포함 총액 */
  inAmount: number
  /** 공급가액(부가세 별도). 서류 단가 그대로 */
  inSupply: number
}

export interface VendorSummary {
  vendor: string
  count: number
  /** 부가세 포함 총액 */
  amount: number
  /** 공급가액(부가세 별도) */
  supply: number
}

export interface VehicleSummary {
  plateNo: string
  vehicleLabel: string | null
  /** 정비일지(출고 문서) 수 */
  count: number
  /** 출고 줄 수 */
  lineCount: number
  outQty: number
}

export interface SettlementDocument {
  id: number
  docNo: string
  direction: Direction
  day: string
  vendorName: string | null
  plateNo: string | null
  /** 입고 금액(부가세 포함 총액). 출고는 null */
  amount: number | null
  /** 입고 공급가액(부가세 별도). 출고는 null */
  supply: number | null
}

export interface SettlementData {
  rows: SettlementRow[]
  vendors: VendorSummary[]
  vehicles: VehicleSummary[]
  documents: SettlementDocument[]
  /** 부가세 포함 입고 금액 합계 */
  totalInAmount: number
  /** 입고 공급가액(부가세 별도) 합계 */
  totalInSupply: number
  unapprovedCount: number
  /** 기간 안 재고 조정. 조정한 순서 */
  adjustments: SettlementAdjustment[]
}

/** 재고 조정 한 건 */
export interface SettlementAdjustment {
  id: number
  day: string
  partCode: string
  partName: string
  unit: string
  /** 줄었으면 음수 */
  quantity: number
  reason: string
  adjustedBy: string
}
