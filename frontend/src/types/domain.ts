/**
 * 화면에서 쓰는 도메인 타입. 서버는 영문 코드로 보내고 화면은 *_LABEL로 한글 표시함(PRD 9장 다).
 * API 명세가 확정되면 OpenAPI 생성 타입으로 교체할 예정.
 */

export type Role = 'MECHANIC' | 'ADMIN'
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
  isServerAdmin: boolean
}

/* ---------- 재고 ---------- */

export type StockStatus = 'NORMAL' | 'SHORTAGE' | 'NEGATIVE'
export const STOCK_STATUS_LABEL: Record<StockStatus, string> = {
  NORMAL: '정상',
  SHORTAGE: '부족',
  NEGATIVE: '음수',
}

export interface StockItem {
  partCode: string
  partName: string
  partKind: string
  unit: string
  opening: number
  confirmedIn: number
  confirmedOut: number
  onHand: number
  safetyStock: number
  status: StockStatus
}

/* ---------- 문서 ---------- */

export type DocStatus = 'MECHANIC_PENDING' | 'REVIEW_PENDING' | 'CONFIRMED' | 'CANCELED'
export const DOC_STATUS_LABEL: Record<DocStatus, string> = {
  MECHANIC_PENDING: '정비원 확인 대기',
  REVIEW_PENDING: '검토 대기',
  CONFIRMED: '확정',
  CANCELED: '취소',
}

export type ReadStatus = 'WAITING' | 'READING' | 'DONE' | 'FAILED'
export const READ_STATUS_LABEL: Record<ReadStatus, string> = {
  WAITING: '판독 대기',
  READING: '판독 중',
  DONE: '판독 완료',
  FAILED: '판독 실패',
}

/** 매핑방법 12가지(PRD 7장 라) */
export type MappingMethod =
  | 'PART_NO'
  | 'ALIAS'
  | 'ALIAS_VEHICLE'
  | 'AI_APPROVED'
  | 'ADMIN_SELECTED'
  | 'CANDIDATE_NEEDED'
  | 'AI_RECOMMENDED'
  | 'NO_RECOMMENDATION'
  | 'UNREGISTERED'
  | 'VEHICLE_UNKNOWN'
  | 'NO_VEHICLE_CODE'
  | 'READ_FAILED'

export const MAPPING_METHOD_LABEL: Record<MappingMethod, string> = {
  PART_NO: '품번 일치',
  ALIAS: '등록 표기 일치',
  ALIAS_VEHICLE: '등록 표기 + 차종',
  AI_APPROVED: 'AI 추천 승인',
  ADMIN_SELECTED: '관리팀 선택',
  CANDIDATE_NEEDED: '후보 선택 필요',
  AI_RECOMMENDED: 'AI 추천',
  NO_RECOMMENDATION: '추천 없음',
  UNREGISTERED: '미등록',
  VEHICLE_UNKNOWN: '차량 미확인',
  NO_VEHICLE_CODE: '차종 코드 없음',
  READ_FAILED: '판독 실패',
}

/** 관리팀 확인이 필요한 매핑방법(승인을 막음) */
export const BLOCKING_METHODS: MappingMethod[] = [
  'CANDIDATE_NEEDED',
  'AI_RECOMMENDED',
  'NO_RECOMMENDATION',
  'UNREGISTERED',
  'VEHICLE_UNKNOWN',
  'NO_VEHICLE_CODE',
  'READ_FAILED',
]

export interface CodeCandidate {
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
  partCode: string | null
  partName: string | null
  mappingMethod: MappingMethod
  recommendations: string[]
  candidates: CodeCandidate[]
  quantity: number | null
  unitPrice: number | null
  notPart: boolean
  /** 경고만 하는 항목(단가 오차 등). 승인은 막지 않음 */
  warnings: string[]
}

export interface DocumentSummary {
  id: number
  docNo: string
  direction: Direction
  docType: string
  vendorName: string | null
  plateNo: string | null
  vehicleLabel: string | null
  docDate: string
  registeredBy: string
  registeredAt: string
  status: DocStatus
  readStatus: ReadStatus
  /** 승인을 막는 줄 수 */
  issueCount: number
  /** 정비원 확인 기한이 지나 자동으로 넘어온 문서 */
  autoForwarded: boolean
  itemCount: number
  amount: number | null
}

export interface DocumentDetail extends DocumentSummary {
  photoUrl: string
  items: DocumentItem[]
  approvedBy: string | null
  approvedAt: string | null
  version: number
}

/* ---------- 근무조 마감 ---------- */

export type ClosingResult = 'DONE' | 'NO_USE' | 'DAY_OFF' | 'ADMIN_CHECKED'
export const CLOSING_RESULT_LABEL: Record<ClosingResult, string> = {
  DONE: '출고 등록 모두 완료',
  NO_USE: '쓴 부품 없음',
  DAY_OFF: '휴무',
  ADMIN_CHECKED: '관리팀 확인',
}

export interface CurrentShift {
  shiftDate: string
  shiftType: ShiftType
  shiftTime: string
  deadline: string
  outCount: number
  pendingConfirmCount: number
  result: ClosingResult | null
}

/* ---------- 대시보드 ---------- */

export interface DashboardData {
  todayRegistered: { total: number; in: number; out: number }
  reviewPending: { total: number; blocked: number }
  lowStock: { total: number; negative: number }
  todayApproved: { count: number; inAmount: number }
  alerts: { unclosedShifts: number; readFailed: number; vehicleUnknown: number }
  mechanicOutbound7d: { name: string; count: number }[]
  documents7d: { date: string; in: number; out: number }[]
  lowStocks: StockItem[]
}

/* ---------- 누락 경고 ---------- */

export interface UnclosedShift {
  id: number
  mechanic: string
  shiftDate: string
  shiftType: ShiftType
  outCount: number
}

export interface MechanicClosingRow {
  mechanic: string
  shiftType: ShiftType
  /** 최근 7일, 오래된 날부터. null은 마감 없음 */
  days: { date: string; result: ClosingResult | null }[]
}

export interface AlertsData {
  unclosedShifts: UnclosedShift[]
  attentionDocuments: DocumentSummary[]
  lowStocks: StockItem[]
  mechanicClosings: MechanicClosingRow[]
}

/* ---------- 기준 정보 ---------- */

export interface Vehicle {
  plateNo: string
  vehicleType: string
  powertrain: '전기' | '일반'
  modelYear: number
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

export interface SettingItem {
  key: string
  label: string
  value: string
  description: string
}

export interface SettlementRow {
  partCode: string
  partName: string
  startQty: number
  inQty: number
  outQty: number
  endQty: number
  inAmount: number
}

export interface VendorSummary {
  vendor: string
  count: number
  amount: number
}

export interface SettlementData {
  rows: SettlementRow[]
  vendors: VendorSummary[]
  documents: DocumentSummary[]
  unapprovedCount: number
}

export interface Vendor {
  name: string
  aliases: string
  active: boolean
}
