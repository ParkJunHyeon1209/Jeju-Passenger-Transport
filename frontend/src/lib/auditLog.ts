import type { AuditLogView } from '@/api/dto'
import { applicationLogLabel } from '@/lib/partApplication'
import { ROLE_LABEL, SHIFT_LABEL } from '@/types/domain'

/** 변경 이력에서 고르는 대상. 문서·문서품목은 문서 상세의 수정이력에서 봄 */
export const AUDIT_GROUPS = [
  { value: 'ALIAS', label: '별칭', targets: ['ALIAS'] },
  { value: 'PART', label: '부품', targets: ['PART', 'PART_KIND', 'PART_GROUP'] },
  { value: 'USER', label: '사용자', targets: ['USER'] },
  { value: 'VEHICLE', label: '차량·차종', targets: ['VEHICLE', 'VEHICLE_TYPE'] },
  { value: 'VENDOR', label: '거래처', targets: ['VENDOR'] },
  { value: 'ETC', label: '설정·기타', targets: ['SETTING', 'SYNONYM', 'FILE', 'CANDIDATE', 'SHIFT_CLOSING'] },
] as const

export type AuditGroup = (typeof AUDIT_GROUPS)[number]['value']

export const auditGroupOf = (log: AuditLogView) =>
  AUDIT_GROUPS.find((g) => (g.targets as readonly string[]).includes(log.targetType ?? ''))

const FIELD_LABEL: Record<string, string> = {
  target: '연결 대상',
  active: '상태',
  name: '이름',
  unit: '단위',
  safetyStock: '안전재고',
  openingStock: '기초재고',
  application: '적용 조건',
  packaging: '묶음 단위',
  partNo: '품번',
  plateNo: '차량번호',
  vehicle: '차종·연식',
  alias: '다른 표기',
  maker: '제조사',
  segment: '차급',
  partGroup: '부품군',
  fromText: '찾을 글자',
  toText: '바꿀 글자',
  sortOrder: '순서',
  synonym: '규칙',
  email: '이메일',
  role: '역할',
  shift_type: '근무',
  result: '마감 결과',
  onHand: '재고',
  quantity: '재고',
}

const CODE_LABEL: Record<string, string> = { ...ROLE_LABEL, ...SHIFT_LABEL }

function valueLabel(field: string | null, value: string | null) {
  if (value == null || value === '') return '없음'
  if (field === 'active') return value === 'true' ? '사용' : '중지'
  if (field === 'application') return applicationLogLabel(value)
  if (field === 'role' || field === 'shift_type') return CODE_LABEL[value] ?? value
  return value
}

function detailValue(value: unknown): string {
  if (value == null || value === '') return '없음'
  if (Array.isArray(value)) return value.map(detailValue).join(', ') || '없음'
  if (typeof value === 'boolean') return value ? '예' : '아니오'
  if (typeof value === 'object') return JSON.stringify(value)
  return CODE_LABEL[String(value)] ?? applicationLogLabel(String(value))
}

/** 무엇이 어떻게 바뀌었는지 한 줄씩. 바꾸기 전·후가 있으면 그것을, 추가·삭제면 그때의 내용을 보여 줌 */
export function auditChanges(log: AuditLogView): string[] {
  const lines: string[] = []
  if (log.before != null || log.after != null) {
    const label = FIELD_LABEL[log.field ?? ''] ?? log.field
    // 설정은 대상 이름이 곧 항목 이름이라 한 번만 보여 줌
    const head = label && label !== log.targetLabel ? `${label}: ` : ''
    lines.push(`${head}${valueLabel(log.field, log.before)} → ${valueLabel(log.field, log.after)}`)
  }
  const detail = Object.entries(log.detail ?? {})
  if (detail.length > 0)
    lines.push(detail.map(([k, v]) => `${(FIELD_LABEL[k] ?? k).replaceAll('_', ' ')}: ${detailValue(v)}`).join(' · '))
  return lines
}
