/**
 * 목업 서버(MSW)가 쓰는 메모리 DB. 새로고침하면 처음 상태로 돌아감.
 * 부품·차량·거래처·설정은 프로토타입 시트(DB v2)를 옮겼고, 문서는 오늘을 기준으로 14일치를 만들어 냄.
 * 여기는 화면 도메인 모양으로 들고 있고, 응답할 때 mocks/dto.ts가 백엔드 응답 모양으로 바꿈. 모두 가상 데이터임.
 */
import type { AuditLogView } from '@/api/dto'
import doc01 from '../assets/doc01.jpg'
import doc02 from '../assets/doc02.jpg'
import doc03 from '../assets/doc03.jpg'
import doc04 from '../assets/doc04.jpg'
import doc05 from '../assets/doc05.jpg'
import doc06 from '../assets/doc06.jpg'
import { toYmd } from '@/lib/format'
import { amountTotal, VAT_RATE, withVat } from '@/lib/money'
import { lineAmount, unitFactor } from '@/lib/units'
import type {
  SettingGroup,
  Alias,
  ClosingResult,
  CodeCandidate,
  Direction,
  DocumentDetail,
  DocumentItem,
  DocumentWarningCode,
  MappingMethod,
  ShiftType,
  StockItem,
  StockStatus,
  User,
  Vehicle,
  PartApplication,
  Synonym,
  VehicleType,
} from '@/types/domain'

export const SAMPLE_PHOTOS = { doc01, doc02, doc03, doc04, doc05, doc06 }

/* ---------- 날짜 ---------- */

const pad = (n: number) => String(n).padStart(2, '0')

/** 오늘 0시 기준 offset일 뒤의 hh:mm */
export function dayAt(offset: number, hh = 0, mm = 0) {
  const d = new Date()
  d.setHours(hh, mm, 0, 0)
  d.setDate(d.getDate() + offset)
  return d
}

/** 타임존 없는 로컬 ISO 문자열. 화면에서 new Date()로 그대로 읽힘 */
export function isoLocal(d: Date) {
  return `${toYmd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`
}

/* ---------- 결정적 난수(새로고침해도 같은 데이터) ---------- */

let seed = 20261210
function rand() {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const between = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1))
const pick = <T,>(items: readonly T[]) => items[Math.floor(rand() * items.length)]

/* ---------- 사용자 ---------- */

export const users: User[] = [
  { id: 1, name: '고동현', email: 'mech.a@example.com', role: 'MECHANIC', shiftType: 'DAY' },
  { id: 2, name: '강민수', email: 'mech.b@example.com', role: 'MECHANIC', shiftType: 'DAY' },
  { id: 3, name: '부재원', email: 'mech.c@example.com', role: 'MECHANIC', shiftType: 'DAY' },
  { id: 4, name: '김태훈', email: 'mech.d@example.com', role: 'MECHANIC', shiftType: 'NIGHT' },
  { id: 5, name: '문성호', email: 'mech.e@example.com', role: 'MECHANIC', shiftType: 'NIGHT' },
  { id: 6, name: '양승철', email: 'mech.f@example.com', role: 'MECHANIC', shiftType: 'NIGHT' },
  { id: 7, name: '현은지', email: 'admin.b@example.com', role: 'ADMIN', shiftType: null },
  { id: 8, name: '오상우', email: 'admin.a@example.com', role: 'SERVER_ADMIN', shiftType: null },
]

/** 사용 중지한 사용자 */
export const inactiveUserIds = new Set<number>()

export const mechanics = users.filter((u) => u.role === 'MECHANIC')
export const userById = (id: number) => users.find((u) => u.id === id)!

export const SHIFT_START: Record<ShiftType, number> = { DAY: 4, NIGHT: 14 }

/* ---------- 차량·거래처 ---------- */

/** 차종 목록(백엔드 vehicle_types). 시연용이라 이름이 곧 코드 */
export const vehicleTypes: VehicleType[] = ['일반A', '일반B', '일반C', '전기A', '전기B', '전기C'].map((name, index) => ({
  id: index + 1,
  code: name,
  name,
  powertrain: name.startsWith('전기') ? 'ELECTRIC' : 'DIESEL',
  maker: null,
  segment: null,
  active: true,
}))
export function vehicleTypeId(name: string) {
  let type = vehicleTypes.find((t) => t.name === name)
  if (!type) {
    type = { id: vehicleTypes.length + 1, code: name, name, powertrain: name.startsWith('전기') ? 'ELECTRIC' : 'DIESEL', maker: null, segment: null, active: true }
    vehicleTypes.push(type)
  }
  return type.id
}

export const vehicles: Vehicle[] = [
  ['제주70자1234', '일반A', 'DIESEL', 2019],
  ['제주70자2201', '일반A', 'DIESEL', 2017],
  ['제주70자2202', '일반A', 'DIESEL', 2018],
  ['제주70자2203', '일반A', 'DIESEL', 2020],
  ['제주70자4401', '일반B', 'DIESEL', 2018],
  ['제주70자4402', '일반B', 'DIESEL', 2020],
  ['제주70자4403', '일반B', 'DIESEL', 2021],
  ['제주70자5501', '일반C', 'DIESEL', 2017],
  ['제주70자5502', '일반C', 'DIESEL', 2019],
  ['제주70자5678', '전기A', 'ELECTRIC', 2021],
  ['제주70자5679', '전기A', 'ELECTRIC', 2024],
  ['제주70자6601', '전기B', 'ELECTRIC', 2021],
  ['제주70자7701', '전기C', 'ELECTRIC', 2023],
].map(([plateNo, vehicleType, powertrain, modelYear], index) => ({
  id: index + 1,
  plateNo: plateNo as string,
  typeId: vehicleTypeId(vehicleType as string),
  vehicleType: vehicleType as string,
  powertrain: powertrain as Vehicle['powertrain'],
  modelYear: modelYear as number,
  active: true,
}))

export const vendors: { id: number; name: string; aliases: string; vatIncluded: boolean | null; active: boolean }[] = [
  { id: 1, name: '한라부품상사', aliases: '(주)한라부품상사, 한라부품', vatIncluded: null, active: true },
  { id: 2, name: '제일모터스', aliases: '(주)제일모터스, 제일모타스', vatIncluded: null, active: true },
  { id: 3, name: '탐라오토파츠', aliases: '탐라오토', vatIncluded: null, active: true },
  { id: 4, name: '대성유압', aliases: '대성유압상사', vatIncluded: null, active: true },
]
export const vendorByName = (name: string | null) => vendors.find((v) => v.name === name)

/* ---------- 부품·재고 ---------- */

export interface PartRecord extends StockItem {
  price: number
  /** 묶음 단위(SET당 개수, 용기당 용량과 사 오는 단위) */
  unitsPerSet?: number
  containerCapacity?: number
  containerUnit?: string
}

// [표준코드, 표준품명, 부품종류, 단위, 기초, 확정입고, 확정출고, 안전재고, 기준단가]
const PART_ROWS: [string, string, string, string, number, number, number, number, number][] = [
  ['BRK-EA-001', '브레이크 패드(전륜) 전기A 2019~2022', '브레이크 패드(전륜)', '개', 4, 12, 6, 2, 52000],
  ['BRK-EA-004', '브레이크 패드(전륜) 전기A 2023~', '브레이크 패드(전륜)', '개', 3, 0, 0, 2, 54000],
  ['BRK-EB-001', '브레이크 패드(전륜) 전기B', '브레이크 패드(전륜)', '개', 2, 2, 1, 1, 50000],
  ['BRK-EC-001', '브레이크 패드(전륜) 전기C', '브레이크 패드(전륜)', '개', 2, 0, 0, 1, 53000],
  ['BRK-NA-001', '브레이크 패드(전륜) 일반A', '브레이크 패드(전륜)', '개', 6, 0, 7, 3, 48000],
  ['BRK-NB-001', '브레이크 패드(전륜) 일반B', '브레이크 패드(전륜)', '개', 4, 4, 2, 2, 48000],
  ['BRK-NC-001', '브레이크 패드(전륜) 일반C', '브레이크 패드(전륜)', '개', 3, 0, 0, 2, 46000],
  ['BRK-EA-002', '브레이크 패드(후륜) 전기A 2019~2022', '브레이크 패드(후륜)', '개', 4, 2, 0, 2, 52000],
  ['BRK-EA-005', '브레이크 패드(후륜) 전기A 2023~', '브레이크 패드(후륜)', '개', 2, 0, 1, 2, 54000],
  ['BRK-EB-002', '브레이크 패드(후륜) 전기B', '브레이크 패드(후륜)', '개', 2, 0, 0, 1, 50000],
  ['BRK-EC-002', '브레이크 패드(후륜) 전기C', '브레이크 패드(후륜)', '개', 2, 0, 0, 1, 53000],
  ['BRK-IC-002', '브레이크 패드(후륜) 일반버스', '브레이크 패드(후륜)', '개', 8, 4, 3, 4, 47000],
  ['BRK-EA-007', '브레이크 디스크(전륜) 전기A 2019~2022', '브레이크 디스크(전륜)', '개', 2, 0, 0, 1, 128000],
  ['BRK-EA-008', '브레이크 디스크(전륜) 전기A 2023~', '브레이크 디스크(전륜)', '개', 2, 0, 0, 1, 132000],
  ['BRK-EB-007', '브레이크 디스크(전륜) 전기B', '브레이크 디스크(전륜)', '개', 1, 0, 0, 1, 125000],
  ['BRK-EC-007', '브레이크 디스크(전륜) 전기C', '브레이크 디스크(전륜)', '개', 1, 0, 0, 1, 130000],
  ['BRK-ALL-003', '브레이크 라이닝', '브레이크 라이닝', '개', 10, 6, 4, 4, 35000],
  ['BRK-EA-006', '브레이크 호스 전기A', '브레이크 호스', '개', 2, 0, 0, 2, 28000],
  ['BRK-EB-006', '브레이크 호스 전기B·전기C', '브레이크 호스', '개', 2, 0, 0, 1, 28000],
  ['BRK-NA-006', '브레이크 호스 일반버스', '브레이크 호스', '개', 3, 2, 1, 2, 26000],
  ['OIL-IC-001', '엔진오일 15W40', '엔진오일', 'L', 120, 60, 54, 60, 6500],
  ['OIL-ALL-002', '그리스', '그리스', '통', 3, 8, 4, 5, 18000],
  ['OIL-ALL-003', '냉각수(부동액)', '냉각수', 'L', 80, 20, 12, 40, 4200],
  ['OIL-IC-004', '미션오일(ATF)', '미션오일', 'L', 24, 0, 10, 16, 7000],
  ['OIL-EV-005', '감속기 오일', '감속기 오일', 'L', 12, 0, 2, 8, 12000],
  ['OIL-EV-006', '배터리 냉각수', '배터리 냉각수', 'L', 30, 0, 4, 20, 9000],
  ['FLT-NA-001', '오일필터 일반A', '오일필터', '개', 10, 0, 5, 6, 12000],
  ['FLT-NB-001', '오일필터 일반B', '오일필터', '개', 6, 2, 2, 4, 12000],
  ['FLT-NC-001', '오일필터 일반C', '오일필터', '개', 5, 0, 1, 3, 11000],
  ['FLT-IC-002', '에어필터', '에어필터', '개', 9, 6, 5, 8, 23000],
  ['FLT-EA-003', '에어컨 필터 전기A·전기B', '에어컨 필터', '개', 12, 0, 7, 6, 15000],
  ['FLT-EC-003', '에어컨 필터 전기C', '에어컨 필터', '개', 4, 0, 0, 2, 15000],
  ['FLT-IC-003', '에어컨 필터 일반버스', '에어컨 필터', '개', 14, 0, 3, 8, 14000],
  ['FLT-IC-004', '연료필터', '연료필터', '개', 8, 0, 1, 6, 18000],
  ['SUS-EA-001', '쇽업소버(전) 전기A', '쇽업소버(전)', '개', 3, 2, 0, 2, 185000],
  ['SUS-EB-001', '쇽업소버(전) 전기B', '쇽업소버(전)', '개', 1, 0, 0, 1, 180000],
  ['SUS-EC-001', '쇽업소버(전) 전기C', '쇽업소버(전)', '개', 1, 0, 0, 1, 182000],
  ['SUS-NA-001', '쇽업소버(전) 일반A·일반B·일반C', '쇽업소버(전)', '개', 4, 0, 1, 2, 165000],
  ['SUS-EA-002', '쇽업소버(후) 전기A', '쇽업소버(후)', '개', 1, 0, 2, 2, 190000],
  ['SUS-EB-002', '쇽업소버(후) 전기B', '쇽업소버(후)', '개', 1, 0, 0, 1, 185000],
  ['SUS-EC-002', '쇽업소버(후) 전기C', '쇽업소버(후)', '개', 1, 0, 0, 1, 186000],
  ['SUS-NA-002', '쇽업소버(후) 일반A·일반B·일반C', '쇽업소버(후)', '개', 4, 0, 0, 2, 168000],
  ['ELC-ALL-001', '전조등 전구 H7', '전조등 전구', '개', 25, 0, 4, 10, 7000],
  ['ELC-ALL-002', '와이퍼 블레이드', '와이퍼 블레이드', '개', 12, 0, 2, 6, 15000],
  ['ELC-IC-003', '배터리 150Ah(일반버스)', '배터리(12V)', '개', 4, 0, 3, 2, 210000],
  ['ELC-EV-004', '보조배터리 100Ah(전기버스)', '배터리(12V)', '개', 3, 0, 0, 2, 260000],
  ['ELC-ALL-005', '퓨즈 세트', '퓨즈 세트', '세트', 6, 0, 1, 3, 12000],
  ['ELC-ALL-006', '실내등 LED', '실내등 LED', '개', 10, 0, 2, 6, 9000],
  ['TIR-ALL-001', '타이어 275/70R22.5', '타이어', '개', 16, 0, 4, 8, 380000],
  ['ETC-ALL-001', 'V벨트', 'V벨트', '개', 6, 2, 3, 4, 25000],
  ['ETC-ALL-002', '에어드라이어 카트리지', '에어드라이어 카트리지', '개', 2, 0, 0, 3, 65000],
  ['ETC-EA-003', '도어 실린더 전기A·전기B', '도어 실린더', '개', 2, 0, 0, 1, 140000],
  ['ETC-EC-003', '도어 실린더 전기C', '도어 실린더', '개', 1, 0, 0, 1, 142000],
  ['ETC-IC-003', '도어 실린더 일반버스', '도어 실린더', '개', 2, 0, 0, 2, 138000],
  ['ETC-ALL-004', '에어컨 가스 R134a', '에어컨 가스', '통', 3, 0, 0, 2, 45000],
  ['ETC-ALL-005', '워셔액', '워셔액', 'L', 40, 0, 6, 20, 2000],
]

export function stockStatus(onHand: number, safety: number): StockStatus {
  if (onHand < 0) return 'NEGATIVE'
  if (onHand < safety) return 'SHORTAGE'
  return 'NORMAL'
}

export const parts: PartRecord[] = PART_ROWS.map(
  ([partCode, partName, partKind, unit, opening, confirmedIn, confirmedOut, safetyStock, price], index) => {
    const onHand = opening + confirmedIn - confirmedOut
    return {
      partId: index + 1,
      partCode,
      partName,
      partKind,
      unit,
      opening,
      confirmedIn,
      confirmedOut,
      adjusted: 0,
      onHand,
      safetyStock,
      status: stockStatus(onHand, safetyStock),
      active: true,
      // 응답을 만들 때 확정 입고 문서에서 셈(partPurchases)
      lastVendorName: null,
      price,
    }
  },
)

/** 재고 조정(백엔드 stock_adjustments) */
export const stockAdjustments: {
  partId: number
  quantity: number
  before: number
  after: number
  reason: string
  adjustedBy: string
  adjustedAt: string
}[] = []

export const partByCode = (code: string) => parts.find((p) => p.partCode === code)
export const partById = (id: number) => parts.find((p) => p.partId === id)

/** 부품군(백엔드 part_groups의 처음 값). code는 표준코드의 앞 세 글자 */
export const partGroups = [
  ['BRK', '브레이크'],
  ['DRV', '동력전달'],
  ['OIL', '오일·윤활'],
  ['FLT', '필터'],
  ['ENG', '엔진'],
  ['EXH', '배기·후처리'],
  ['SUS', '현가·조향'],
  ['ELC', '전기·등화'],
  ['EVP', '전기버스 전용'],
  ['AIR', '공압·에어'],
  ['BDY', '차체·기타'],
].map(([code, name], i) => ({ id: i + 1, code, name }))

/** 부품종류 목록(백엔드 part_kinds). 부품에 쓰인 종류 + 별칭에만 있는 종류 */
export const partKinds: { id: number; name: string; partGroup: string }[] = []
export const kindId = (name: string) => {
  let kind = partKinds.find((k) => k.name === name)
  if (!kind) {
    kind = { id: partKinds.length + 1, name, partGroup: '차체·기타' }
    partKinds.push(kind)
  }
  return kind.id
}
parts.forEach((p) => kindId(p.partKind))

/** 확정된 문서의 수량을 재고에 반영 */
export function applyToStock(code: string, direction: Direction, qty: number) {
  const part = partByCode(code)
  if (!part) return
  if (direction === 'IN') part.confirmedIn += qty
  else part.confirmedOut += qty
  part.onHand = part.opening + part.confirmedIn - part.confirmedOut + part.adjusted
  part.status = stockStatus(part.onHand, part.safetyStock)
}


const TYPE_BY_SEGMENT: Record<string, string> = {
  EA: '전기A',
  EB: '전기B',
  EC: '전기C',
  NA: '일반A',
  NB: '일반B',
  NC: '일반C',
}

/** 그 차량에 쓸 수 있는 코드인지(코드 앞부분·품명의 차종·연식으로 판단) */
export function partFitsVehicle(part: StockItem, vehicle: Vehicle) {
  const segment = part.partCode.split('-')[1]
  let fits: boolean
  if (segment === 'ALL') fits = true
  else if (segment === 'IC') fits = vehicle.powertrain === 'DIESEL'
  else if (segment === 'EV') fits = vehicle.powertrain === 'ELECTRIC'
  else fits = TYPE_BY_SEGMENT[segment] === vehicle.vehicleType || part.partName.includes(vehicle.vehicleType)
  if (!fits) return false

  const years = part.partName.match(/(\d{4})~(\d{4})?/)
  if (!years) return true
  const from = Number(years[1])
  const to = years[2] ? Number(years[2]) : 9999
  return vehicle.modelYear >= from && vehicle.modelYear <= to
}

export const vehicleByPlate = (plate: string | null) => vehicles.find((v) => v.plateNo === plate)

/** 추가·수정하며 정한 적용 조건. 없으면 공통(ALL)으로 봄 */
export const partApplications: { partId: number; application: PartApplication }[] = []

export const partNumbers: { id: number; partId: number; partNo: string; vendorId: number | null }[] = [
  { id: 1, partId: parts[0].partId, partNo: '59130-8A700', vendorId: null },
  { id: 2, partId: parts[1].partId, partNo: 'HL-2203', vendorId: 1 },
]

export const synonyms: Synonym[] = [
  { id: 1, sortOrder: 1, fromText: '휠터', toText: '필터', note: '오타' },
  { id: 2, sortOrder: 2, fromText: 'L/R', toText: '', note: '좌우 표기 지움' },
]

/** 기준 정보 변경 이력. 새 기록을 뒤에 붙임 */
export const masterAuditLogs: AuditLogView[] = [
  {
    id: 100_001,
    at: '2026-12-09T01:00:00Z',
    action: 'USER_UPDATE',
    actionLabel: '사용자·권한 변경',
    targetType: 'USER',
    targetId: 1,
    targetLabel: '김태훈',
    field: 'active',
    before: 'false',
    after: 'true',
    reason: null,
    user: null,
  },
]

/* ---------- 별칭 ---------- */

let aliasSeq = 0
const alias = (text: string, partKind: string, fixedCode: string | null = null, source: Alias['source'] = 'INITIAL'): Alias => ({
  id: ++aliasSeq,
  alias: text,
  partKind,
  fixedCode,
  fixedVendor: null,
  source,
  active: true,
})

export const aliases: Alias[] = [
  alias('브레이크 패드 앞', '브레이크 패드(전륜)'),
  alias('B/PAD FR', '브레이크 패드(전륜)'),
  alias('PD(전)', '브레이크 패드(전륜)'),
  alias('B패드 앞', '브레이크 패드(전륜)', null, 'OPERATION'),
  alias('브레이크 패드 뒤', '브레이크 패드(후륜)'),
  alias('B/PAD RR', '브레이크 패드(후륜)'),
  alias('PD(후)', '브레이크 패드(후륜)'),
  alias('브레이크패드 일반A', '브레이크 패드(전륜)', 'BRK-NA-001'),
  alias('라이닝', '브레이크 라이닝'),
  alias('엔진오일', '엔진오일'),
  alias('E/OIL', '엔진오일'),
  alias('엔오 15W-40', '엔진오일'),
  alias('구리스', '그리스'),
  alias('GREASE', '그리스'),
  alias('COOLANT', '냉각수'),
  alias('부동액', '냉각수'),
  alias('쇼바 뒤', '쇽업소버(후)', null, 'OPERATION'),
  alias('SHOCK ABS FR', '쇽업소버(전)'),
  alias('에어컨 필타', '에어컨 필터', null, 'OPERATION'),
  alias('밧데리', '배터리(12V)', null, 'OPERATION'),
  alias('V-벨트', 'V벨트'),
  alias('ATF', '미션오일'),
]

/* ---------- 문서 ---------- */

/** 목업은 거래처·차량을 이름(vendorName·plateNo)으로 들고 있고, id·원문은 dto에서 만듦 */
export interface DocRecord extends Omit<DocumentDetail, 'vendorId' | 'vehicleId' | 'rawVendor' | 'rawPlate'> {
  registeredById: number
  /** 다시 찍은 문서면 원래(반려된) 문서 번호 */
  reshootOf: number | null
  /** 새로 등록한 문서의 판독 흉내용 */
  createdAtMs: number | null
  pendingTemplate: ItemSeed[] | null
  pendingHeader: { vendorName: string | null; plateNo: string | null } | null
  /** 서류에 연도가 없어 서버가 붙인 일자(관리팀이 일자를 고치면 false) */
  yearFilled: boolean
  /** 차량번호 끝 4자리만 맞아 연결됨(관리팀이 차량을 고르면 false) */
  plateLastDigits: boolean
  /** 서류에서 읽은 차량번호 글자(연결된 번호와 다를 때만) */
  writtenPlate: string | null
}

export interface ItemSeed {
  raw: string
  partNo?: string
  method: MappingMethod
  code?: string
  kind?: string
  qty: number | null
  price?: number | null
  recommend?: string[]
  notPart?: boolean
}

let itemSeq = 0

function candidatesFor(kind: string, direction: Direction, plateNo: string | null): CodeCandidate[] {
  const vehicle = vehicleByPlate(plateNo)
  return parts
    .filter((p) => p.partKind === kind)
    .map((p) => ({
      partId: p.partId,
      code: p.partCode,
      name: p.partName,
      fitsVehicle: direction === 'OUT' && vehicle ? partFitsVehicle(p, vehicle) : null,
    }))
}

export function buildItems(seeds: ItemSeed[], direction: Direction, plateNo: string | null): DocumentItem[] {
  return seeds.map((s, index) => {
    const part = s.code ? partByCode(s.code) : undefined
    // AI 추천은 부품종류를 추천만 한 상태(관리팀이 승인해야 종류가 정해지고 후보가 나옴)
    const recommended = s.method === 'AI_RECOMMENDED'
    const kind = recommended ? null : (s.kind ?? part?.partKind ?? null)
    const needsCandidates = ['CANDIDATE_REQUIRED', 'AI_RECOMMENDED', 'VEHICLE_UNKNOWN'].includes(s.method)
    const linked = part && !needsCandidates ? part : undefined
    return {
      id: ++itemSeq,
      lineNo: index + 1,
      rawName: s.raw,
      rawPartNo: s.partNo ?? null,
      partKind: kind,
      partId: linked?.partId ?? null,
      partCode: linked?.partCode ?? null,
      partName: linked?.partName ?? null,
      mappingMethod: s.method,
      recommendations: s.recommend ?? (recommended && part ? [part.partKind] : []),
      candidates: kind ? candidatesFor(kind, direction, plateNo) : [],
      issue: null,
      quantity: s.qty,
      unitPrice: direction === 'IN' ? (s.price === undefined ? (part?.price ?? null) : s.price) : null,
      // SET·용량으로 환산하는 부품은 목업에 없음. 시험에서 줄 값을 직접 바꿔 씀
      amount: null,
      rawUnit: null,
      unit: null,
      unitsPerSet: null,
      stockUnit: null,
      unitFactor: 1,
      unitChoices: [],
      notPart: s.notPart ?? false,
      warnings: [],
      checkCodes: [],
      referencePrice: null,
      priceDiffPercent: null,
    }
  })
}

export const docs: DocRecord[] = []
const docSeqByDay = new Map<string, number>()

function nextDocNo(date: Date) {
  const key = toYmd(date)
  const seq = (docSeqByDay.get(key) ?? 0) + 1
  docSeqByDay.set(key, seq)
  return `D${key.slice(2).replaceAll('-', '')}-${String(seq).padStart(3, '0')}`
}

/** 백엔드와 같이 공급가액 합계(부가세 제외)로 들고 있음. 부가세는 화면(api/adapters.ts)이 더함 */
export function docAmount(doc: Pick<DocumentDetail, 'direction' | 'items'>) {
  if (doc.direction !== 'IN') return null
  return amountTotal(doc.items)
}

/**
 * 백엔드 DocumentAmounts 흉내(PR #26). 적힌 금액(amount)을 부가세 제외·포함으로 나눔.
 * 영수증은 적힌 금액에 부가세가 들어 있어 그대로가 포함 금액이고, 거래명세서는 10%를 더함.
 */
export function vatAmounts(written: number, vatIncluded: boolean) {
  if (!vatIncluded) return { supply: written, withVat: withVat(written) }
  return { supply: Math.round(written / (1 + VAT_RATE)), withVat: written }
}

interface NewDoc {
  direction: Direction
  docType: string
  registeredById: number
  registeredAt: Date
  docDate?: Date
  vendorName?: string | null
  plateNo?: string | null
  photoUrl: string
  status: DocumentDetail['status']
  readStatus?: DocumentDetail['readStatus']
  items: ItemSeed[]
  autoForwarded?: boolean
  approvedAt?: Date
  /** AI 판독이 재촬영을 요구한 사유(readStatus FAILED와 같이 씀) */
  retakeReason?: string
  /** 서류에 연도 없이 적혀 서버가 연도를 붙인 일자(연도 보완 경고) */
  yearFilled?: boolean
  /** 서류에 적힌 일자 글자 그대로(예: 11/20) */
  rawDocDate?: string
  /** 차량번호 끝 4자리만 맞아 연결된 출고 서류(앞부분을 다르게 읽음, 백엔드 PR #18) */
  plateLastDigits?: boolean
  /** 서류에서 읽은 차량번호 글자(plateLastDigits와 같이 씀) */
  writtenPlate?: string
}

let docSeq = 0

/** 정비원 확인 기한: 판독이 끝나고 3분(백엔드 설정 mechanic.confirm_minutes). 지나면 관리팀으로 자동으로 넘어감 */
export const MECHANIC_CONFIRM_MS = 3 * 60_000
export const confirmDeadline = (readDoneAt: number) => new Date(readDoneAt + MECHANIC_CONFIRM_MS).toISOString()

/** 시드 문서의 확인 기한. 아직 확인 전인 시연용 문서는 화면을 연 때부터 3분을 줌 */
function seedDeadline(input: NewDoc) {
  if ((input.readStatus ?? 'DONE') !== 'DONE') return null
  if (input.status === 'MECHANIC_PENDING') return confirmDeadline(Date.now())
  return confirmDeadline(input.registeredAt.getTime())
}

export function addDoc(input: NewDoc): DocRecord {
  const plateNo = input.plateNo ?? null
  const vehicle = vehicleByPlate(plateNo)
  const items = buildItems(input.items, input.direction, plateNo)
  const doc: DocRecord = {
    id: ++docSeq,
    docNo: nextDocNo(input.registeredAt),
    direction: input.direction,
    docType: input.docType,
    vendorName: input.vendorName ?? null,
    plateNo,
    vehicleLabel: vehicle ? `${vehicle.vehicleType} · ${vehicle.modelYear}년식` : null,
    docDate: toYmd(input.docDate ?? input.registeredAt),
    registeredBy: userById(input.registeredById).name,
    reshootOf: null,
    registeredById: input.registeredById,
    registeredAt: isoLocal(input.registeredAt),
    status: input.status,
    readStatus: input.readStatus ?? 'DONE',
    issueCount: 0,
    canApprove: false,
    autoForwarded: input.autoForwarded ?? false,
    itemCount: 0,
    amount: null,
    rejectReason: null,
    rejectResolution: null,
    retakeReason: input.retakeReason ?? null,
    photoUrl: input.photoUrl,
    items,
    documentIssues: [],
    // 영수증은 적힌 금액에 부가세가 들어 있음(백엔드 설정 reading.vat_included_doc_names 기본값)
    vatIncluded: input.docType === '영수증',
    documentWarnings: [],
    docDateDiffDays: null,
    dateCheckDays: DATE_CHECK_DAYS,
    yearFilled: input.yearFilled ?? false,
    rawDocDate: input.rawDocDate ?? null,
    plateLastDigits: input.plateLastDigits ?? false,
    writtenPlate: input.writtenPlate ?? null,
    priceTolerancePercent: 30,
    mechanicDeadlineAt: seedDeadline(input),
    approvedBy: input.status === 'CONFIRMED' ? '현은지' : null,
    approvedAt: input.status === 'CONFIRMED' ? isoLocal(input.approvedAt ?? new Date(input.registeredAt.getTime() + 2 * 3600_000)) : null,
    version: 1,
    createdAtMs: null,
    pendingTemplate: null,
    pendingHeader: null,
  }
  refreshDerived(doc)
  docs.push(doc)
  return doc
}

/* ---------- 승인 검사(백엔드 CheckCode 흉내) ---------- */

/** 확인 항목 코드 → 화면 문구. 백엔드 CheckCode와 같은 코드 */
export const CHECK_LABEL: Record<string, string> = {
  NOT_READ: '판독 전',
  NO_ITEMS: '판독 결과 없음',
  READ_FAILED: '판독 실패',
  UNREGISTERED_NAME: '미등록 품명',
  CANDIDATE_REQUIRED: '후보 선택 필요',
  VEHICLE_UNKNOWN: '차량 미확인',
  NO_TYPE_CODE: '차종 코드 없음',
  CODE_MISSING: '표준코드 없음',
  QUANTITY_MISSING: '수량 누락',
  PRICE_MISSING: '단가 누락',
  UNIT_CHECK_REQUIRED: '단위 확인 필요',
  DATE_CHECK: '일자 확인',
  PLATE_LAST_DIGITS: '차량번호 끝 4자리만 일치',
  YEAR_FILLED: '연도 보완',
  VENDOR_UNREGISTERED: '거래처 미등록',
}

/** 일자 확인 기준(일). 설정 date_check.days와 같은 값 */
export const DATE_CHECK_DAYS = 30

/** 서류 일자 − 등록일(일). 서류 일자가 없으면 null */
function docDateDiff(doc: Pick<DocRecord, 'docDate' | 'registeredAt'>): number | null {
  if (!doc.docDate) return null
  const day = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10))
  return Math.round((day(doc.docDate) - day(doc.registeredAt.slice(0, 10))) / 86_400_000)
}

/** 승인은 막지 않는 문서 경고 코드(백엔드 DocumentChecker 흉내) */
export function documentWarningsOf(doc: DocRecord): DocumentWarningCode[] {
  const out: DocumentWarningCode[] = []
  const diff = docDateDiff(doc)
  if (diff != null && Math.abs(diff) > DATE_CHECK_DAYS) out.push('DATE_CHECK')
  if (doc.yearFilled && doc.docDate) out.push('YEAR_FILLED')
  if (doc.direction === 'IN' && !vendorByName(doc.vendorName)) out.push('VENDOR_UNREGISTERED')
  if (doc.direction === 'OUT' && doc.plateLastDigits && vehicleByPlate(doc.plateNo)) out.push('PLATE_LAST_DIGITS')
  return out
}

/** 줄 하나가 승인을 막는 확인 항목 코드. 막지 않으면 null */
export function itemCheck(item: DocumentItem, direction: Direction): string | null {
  if (item.notPart) return null
  switch (item.mappingMethod) {
    case 'AI_RECOMMENDED':
    case 'NO_RECOMMENDATION':
    case 'UNREGISTERED':
      return 'UNREGISTERED_NAME'
    case 'CANDIDATE_REQUIRED':
      return 'CANDIDATE_REQUIRED'
    case 'VEHICLE_UNKNOWN':
      return 'VEHICLE_UNKNOWN'
    case 'NO_TYPE_CODE':
      return 'NO_TYPE_CODE'
    case 'READ_FAILED':
      return 'READ_FAILED'
  }
  if (!item.partCode) return 'CODE_MISSING'
  if (item.quantity == null) return 'QUANTITY_MISSING'
  if ((item.unitsPerSet != null || item.stockUnit) && item.unit == null) return 'UNIT_CHECK_REQUIRED'
  if (direction === 'IN' && item.unitPrice == null) return 'PRICE_MISSING'
  return null
}

/** 문서 전체가 승인을 막는 확인 항목 코드 */
export function documentChecks(doc: Pick<DocRecord, 'readStatus' | 'items'>): string[] {
  if (doc.readStatus === 'FAILED') return ['READ_FAILED']
  if (doc.readStatus !== 'DONE') return ['NOT_READ']
  if (doc.items.length === 0) return ['NO_ITEMS']
  return []
}

/** 줄이 바뀔 때마다 다시 계산하는 값들 */
export function refreshDerived(doc: DocRecord) {
  for (const item of doc.items) {
    const code = itemCheck(item, doc.direction)
    item.issue = code ? CHECK_LABEL[code] : null
    item.amount = lineAmount(item, unitFactor(item))
  }
  doc.documentIssues = documentChecks(doc).map((code) => CHECK_LABEL[code])
  doc.documentWarnings = documentWarningsOf(doc)
  doc.docDateDiffDays = docDateDiff(doc)
  doc.issueCount = doc.items.filter((i) => i.issue).length
  doc.canApprove = doc.issueCount === 0 && doc.documentIssues.length === 0
  doc.itemCount = doc.items.length
  doc.amount = docAmount(doc)
}

/* ---------- 7일치 문서 만들기 ---------- */

const PHOTOS_IN = [doc01, doc04, doc03]
const PHOTOS_OUT = [doc05, doc06]
const MECHANIC_WEIGHT: Record<number, number> = { 1: 3, 2: 4, 3: 2, 4: 3, 5: 1, 6: 2 }

/** 정비원별 휴무일(offset). 휴무일에는 문서를 만들지 않음 */
export const dayOffs: Record<number, number[]> = { 1: [-4], 2: [-6], 3: [-2, -3], 4: [-5], 5: [-1, -4], 6: [-3] }

/** 휴무일. 최근 6일은 dayOffs, 그 이전은 정비원마다 7일에 한 번 */
export const isDayOff = (mechanicId: number, offset: number) =>
  offset >= -6 ? Boolean(dayOffs[mechanicId]?.includes(offset)) : (-offset + mechanicId) % 7 === 0

function weightedMechanic(offset: number) {
  const pool = mechanics.filter((m) => !isDayOff(m.id, offset)).flatMap((m) => Array(MECHANIC_WEIGHT[m.id]).fill(m))
  return pick(pool) as User
}

const IN_KINDS = ['OIL-IC-001', 'OIL-ALL-003', 'FLT-IC-002', 'BRK-NB-001', 'BRK-EA-001', 'ETC-ALL-001', 'OIL-ALL-002', 'BRK-ALL-003', 'FLT-NB-001']

function randomInItems(): ItemSeed[] {
  const count = between(1, 3)
  const codes = new Set<string>()
  while (codes.size < count) codes.add(pick(IN_KINDS))
  return [...codes].map((code) => {
    const part = partByCode(code)!
    const qty = part.unit === 'L' ? pick([20, 40]) : between(2, 6)
    return { raw: part.partKind, method: pick(['REGISTERED_MATCH', 'PART_NO_MATCH', 'REGISTERED_MATCH'] as const), code, qty, price: part.price }
  })
}

function randomOutItems(plateNo: string): ItemSeed[] {
  const vehicle = vehicleByPlate(plateNo)!
  const usable = parts.filter((p) => partFitsVehicle(p, vehicle) && p.unit !== '통')
  const count = between(1, 3)
  const chosen = new Set<PartRecord>()
  while (chosen.size < count) chosen.add(pick(usable))
  return [...chosen].map((p) => ({
    raw: p.partKind,
    method: p.partCode.includes('-ALL-') ? ('REGISTERED_MATCH' as const) : ('REGISTERED_WITH_VEHICLE' as const),
    code: p.partCode,
    qty: p.unit === 'L' ? pick([6, 12, 18]) : between(1, 2),
  }))
}

/** 시연용 이력 기간(일) */
export const HISTORY_DAYS = 14

function seedHistory() {
  for (let offset = -HISTORY_DAYS; offset <= -1; offset++) {
    const inCount = between(1, 3)
    for (let i = 0; i < inCount; i++) {
      addDoc({
        direction: 'IN',
        docType: pick(['거래명세서', '거래명세서', '영수증']),
        registeredById: weightedMechanic(offset).id,
        registeredAt: dayAt(offset, between(7, 12), between(0, 59)),
        vendorName: pick(vendors).name,
        photoUrl: pick(PHOTOS_IN),
        status: 'CONFIRMED',
        items: randomInItems(),
      })
    }
    const outCount = between(3, 6)
    for (let i = 0; i < outCount; i++) {
      const mechanic = weightedMechanic(offset)
      const hour = mechanic.shiftType === 'DAY' ? between(5, 13) : between(14, 23)
      const plateNo = pick(vehicles).plateNo
      addDoc({
        direction: 'OUT',
        docType: '정비일지',
        registeredById: mechanic.id,
        registeredAt: dayAt(offset, hour, between(0, 59)),
        plateNo,
        photoUrl: pick(PHOTOS_OUT),
        status: offset === -3 && i === 0 ? 'MECHANIC_CANCELLED' : 'CONFIRMED',
        items: randomOutItems(plateNo),
      })
    }
  }

  // 어제 들어와 아직 검토 대기인 문서
  addDoc({
    direction: 'OUT',
    docType: '정비일지',
    registeredById: 4,
    registeredAt: dayAt(-1, 21, 40),
    plateNo: '제주70자9912',
    photoUrl: doc05,
    status: 'REVIEW_PENDING',
    items: [
      { raw: '브레이크 패드 뒤', method: 'VEHICLE_UNKNOWN', kind: '브레이크 패드(후륜)', qty: 2 },
      { raw: '엔진오일', method: 'VEHICLE_UNKNOWN', kind: '엔진오일', qty: 18 },
    ],
  })
  addDoc({
    direction: 'IN',
    docType: '거래명세서',
    registeredById: 2,
    registeredAt: dayAt(-1, 10, 5),
    vendorName: '제일모터스',
    photoUrl: doc02,
    status: 'REVIEW_PENDING',
    readStatus: 'FAILED',
    autoForwarded: true,
    items: [],
  })
}

function seedToday() {
  // 오늘 아침 승인까지 끝난 문서
  addDoc({
    direction: 'IN',
    docType: '거래명세서',
    registeredById: 2,
    registeredAt: dayAt(0, 6, 40),
    vendorName: '한라부품상사',
    photoUrl: doc01,
    status: 'CONFIRMED',
    approvedAt: dayAt(0, 8, 55),
    items: [
      { raw: '엔오 15W-40', method: 'REGISTERED_MATCH', code: 'OIL-IC-001', qty: 40, price: 6500 },
      { raw: '에어필터', method: 'REGISTERED_MATCH', code: 'FLT-IC-002', qty: 4, price: 23000 },
    ],
  })
  addDoc({
    direction: 'OUT',
    docType: '정비일지',
    registeredById: 3,
    registeredAt: dayAt(0, 7, 15),
    plateNo: '제주70자4402',
    photoUrl: doc05,
    status: 'CONFIRMED',
    approvedAt: dayAt(0, 9, 10),
    items: [{ raw: '브레이크 패드 앞', method: 'REGISTERED_WITH_VEHICLE', code: 'BRK-NB-001', qty: 2 }],
  })

  // 가상 서류 사진 6장과 맞춘 문서
  addDoc({
    direction: 'IN',
    docType: '거래명세서',
    registeredById: 2,
    registeredAt: dayAt(0, 8, 12),
    docDate: new Date(2026, 10, 20),
    // 명세서에 ‘11/20’처럼 연도 없이 적혀 있어 등록일의 연도를 붙인 사례
    yearFilled: true,
    rawDocDate: '11/20',
    vendorName: '한라부품상사',
    photoUrl: doc01,
    status: 'REVIEW_PENDING',
    items: [
      { raw: 'PD(전)', method: 'CANDIDATE_REQUIRED', kind: '브레이크 패드(전륜)', qty: 4, price: 48000 },
      { raw: '구리스', method: 'REGISTERED_MATCH', code: 'OIL-ALL-002', qty: 2, price: 18000 },
      { raw: '에어 필타', method: 'AI_RECOMMENDED', code: 'FLT-IC-002', qty: 3, price: 23000 },
      { raw: '운반비', method: 'NO_RECOMMENDATION', qty: 1, price: 5000 },
    ],
  })
  addDoc({
    direction: 'IN',
    docType: '영수증',
    registeredById: 3,
    registeredAt: dayAt(0, 9, 3),
    docDate: new Date(2026, 10, 20),
    vendorName: '탐라오토파츠',
    photoUrl: doc03,
    status: 'REVIEW_PENDING',
    items: [
      { raw: '밧데리 150', method: 'CANDIDATE_REQUIRED', kind: '배터리(12V)', qty: 1, price: 210000 },
      { raw: '헤드라이트 전구', method: 'AI_RECOMMENDED', code: 'ELC-ALL-001', qty: null, price: 7000 },
    ],
  })
  addDoc({
    direction: 'IN',
    docType: '거래명세서',
    registeredById: 2,
    registeredAt: dayAt(0, 9, 41),
    docDate: new Date(2026, 10, 20),
    vendorName: '대성유압',
    photoUrl: doc04,
    status: 'REVIEW_PENDING',
    items: [
      { raw: 'SHOCK ABS FR', partNo: '54660-EA500', method: 'PART_NO_MATCH', code: 'SUS-EA-001', qty: 2, price: 185000 },
      { raw: 'B/PAD RR', partNo: '58302-EA200', method: 'PART_NO_MATCH', code: 'BRK-EA-002', qty: 2, price: 52000 },
      { raw: 'COOLANT', method: 'REGISTERED_MATCH', code: 'OIL-ALL-003', qty: 20, price: 4200 },
    ],
  })
  addDoc({
    direction: 'OUT',
    docType: '정비일지',
    registeredById: 1,
    registeredAt: dayAt(0, 10, 20),
    docDate: new Date(2026, 10, 20),
    plateNo: '제주70자1234',
    // 정비일지에 앞부분이 다르게 읽혀 끝 4자리(1234)로만 연결된 사례(백엔드 PR #18)
    plateLastDigits: true,
    writtenPlate: '80바1234',
    photoUrl: doc05,
    status: 'REVIEW_PENDING',
    items: [
      { raw: 'B패드 앞', method: 'REGISTERED_WITH_VEHICLE', code: 'BRK-NA-001', qty: 2 },
      { raw: '구리스', method: 'REGISTERED_MATCH', code: 'OIL-ALL-002', qty: 1 },
      { raw: '엔진오일', method: 'REGISTERED_WITH_VEHICLE', code: 'OIL-IC-001', qty: 18 },
    ],
  })
  // AI 판독이 사진이 흐리다며 재촬영을 요구한 문서 → 정비원 홈 '다시 찍어야 할 문서' 시연용
  addDoc({
    direction: 'IN',
    docType: '거래명세서',
    registeredById: 1,
    registeredAt: dayAt(0, 10, 40),
    photoUrl: doc04,
    status: 'MECHANIC_PENDING',
    readStatus: 'FAILED',
    retakeReason: '사진이 흐려 글자를 읽을 수 없습니다. 초점을 맞춰 서류 전체가 나오게 다시 찍어 주세요.',
    items: [],
  })
  // 정비원(고동현)이 아직 확인하지 않은 문서 → 정비원 화면 M-06 시연용(화면을 열고 3분 뒤 관리팀으로 자동으로 넘어감)
  addDoc({
    direction: 'OUT',
    docType: '정비일지',
    registeredById: 1,
    registeredAt: dayAt(0, 11, 5),
    docDate: new Date(2026, 10, 20),
    plateNo: '제주70자5678',
    photoUrl: doc06,
    status: 'MECHANIC_PENDING',
    items: [
      { raw: '쇼바 뒤', method: 'REGISTERED_WITH_VEHICLE', code: 'SUS-EA-002', qty: 1 },
      { raw: '에어컨 필타', method: 'REGISTERED_WITH_VEHICLE', code: 'FLT-EA-003', qty: 2 },
      { raw: 'V-벨트', method: 'REGISTERED_MATCH', code: 'ETC-ALL-001', qty: 1 },
    ],
  })
}

seedHistory()
seedToday()

/* ---------- 재고를 문서와 맞추기 ---------- */

/**
 * 실제 서버처럼 누적 입고·출고를 확정 문서로 다시 계산함(입출고 내역·결산과 숫자가 맞게).
 * 시연용 재고 상태(음수·부족)가 그대로 나오도록 현재고는 두고 기초재고를 거꾸로 구함.
 * 기초재고가 음수가 되는 품목만 기초재고 0으로 두고 현재고를 다시 계산함.
 */
for (const part of parts) {
  let confirmedIn = 0
  let confirmedOut = 0
  for (const doc of docs) {
    if (doc.status !== 'CONFIRMED') continue
    for (const item of doc.items) {
      if (item.notPart || item.partCode !== part.partCode || !item.quantity) continue
      if (doc.direction === 'IN') confirmedIn += item.quantity
      else confirmedOut += item.quantity
    }
  }
  part.confirmedIn = confirmedIn
  part.confirmedOut = confirmedOut
  part.opening = Math.max(0, part.onHand - confirmedIn + confirmedOut)
  part.onHand = part.opening + confirmedIn - confirmedOut
  part.status = stockStatus(part.onHand, part.safetyStock)
}

/* ---------- 근무조 마감 ---------- */

/** key: `${정비원id}|${YYYY-MM-DD}` */
export const closings = new Map<string, ClosingResult>()
export const closingKey = (mechanicId: number, date: string) => `${mechanicId}|${date}`

/** 마감 안 한 근무조(시연용): 김태훈 어제 야간, 양승철 그제 야간, 강민수 9일 전 */
const UNCLOSED = new Set([closingKey(4, toYmd(dayAt(-1))), closingKey(6, toYmd(dayAt(-2))), closingKey(2, toYmd(dayAt(-9)))])

for (const m of mechanics) {
  for (let offset = -HISTORY_DAYS; offset <= -1; offset++) {
    const date = toYmd(dayAt(offset))
    const key = closingKey(m.id, date)
    if (UNCLOSED.has(key)) continue
    if (isDayOff(m.id, offset)) {
      closings.set(key, 'DAY_OFF')
      continue
    }
    const hasOut = docs.some(
      (d) => d.direction === 'OUT' && d.registeredById === m.id && d.registeredAt.startsWith(date) && d.status !== 'MECHANIC_CANCELLED',
    )
    closings.set(key, hasOut ? 'REGISTERED_ALL' : 'NO_USAGE')
  }
}

/* ---------- 설정 (백엔드 SettingKey와 같은 키) ---------- */

export const settings = [
  ['price.tolerance_percent', '30', '단가 오차 기준(%). 직전 단가보다 이 비율 넘게 다르면 단가 오차로 표시(승인은 막지 않음)'],
  ['date_check.days', '30', '일자 확인 기준(일). 서류 일자가 등록일과 이 일수보다 멀면 일자 확인으로 표시'],
  ['shift.day_start', '04:30', '주간 근무조 시작 시각'],
  ['shift.night_start', '14:00', '야간 근무조 시작 시각'],
  ['closing.deadline_time', '07:00', '마감 기한(다음 날). 이 시각까지 마감이 없으면 정비원별 현황에 미확인으로 표시'],
  ['mechanic.confirm_minutes', '3', '정비원 확인 기한(분)'],
  ['login.idle_minutes_admin', '30', '관리팀 자동 로그아웃(분). 이 시간 동안 쓰지 않으면 로그아웃'],
  ['login.idle_minutes_mechanic', '720', '정비원 자동 로그아웃(분). 이 시간 동안 쓰지 않으면 로그아웃'],
  ['reading.in_doc_names', '거래명세서,거래명세표,영수증', '입고 서류 이름. 판독한 문서종류에 이 이름이 있으면 입고 서류로 봄'],
  ['reading.out_doc_names', '정비일지', '출고 서류 이름'],
  ['reading.mode', 'SIMULATION', 'AI 판독 방식(SIMULATION·AI)'],
  [
    'reading.simulation_result_in',
    '{"문서종류":"거래명세서","거래처":"한라부품상사","일자":"2026-11-20","판독상태":"성공","품목":[{"원문품명":"PD(전)","품번":null,"수량":4,"단가":48000},{"원문품명":"구리스","품번":null,"수량":2,"단가":18000}]}',
    '시뮬레이션 판독결과(입고)',
    'JSON',
  ],
].map(([key, value, description, type = 'STRING']) => ({
  group: (/^(shift|closing|mechanic)\./.test(key) ? 'SHIFT' : key.startsWith('reading.') ? 'READING' : key.startsWith('login.') ? 'LOGIN' : 'REVIEW') as SettingGroup,
  key,
  value,
  defaultValue: value,
  type,
  description,
  updatedBy: null,
  updatedAt: null,
}))

/** 확정 입고에서 센 거래처별 마지막 입고, 최근 순(백엔드 PartVendorQuery와 같은 규칙) */
export function partPurchases(partCode: string) {
  const found = new Map<string, { vendorName: string; lastInDate: string; lastUnitPrice: number | null }>()
  docs
    .filter((d) => d.status === 'CONFIRMED' && d.direction === 'IN')
    .map((d) => ({ doc: d, vendor: vendorByName(d.vendorName), date: d.docDate ?? d.registeredAt.slice(0, 10) }))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.doc.approvedAt ?? '').localeCompare(a.doc.approvedAt ?? ''))
    .forEach(({ doc, vendor, date }) => {
      const item = doc.items.find((i) => !i.notPart && i.partCode === partCode && i.quantity != null)
      if (!vendor || !item) return
      const known = found.get(vendor.name)
      if (known) known.lastUnitPrice ??= item.unitPrice
      else found.set(vendor.name, { vendorName: vendor.name, lastInDate: date, lastUnitPrice: item.unitPrice })
    })
  return [...found.values()]
}
