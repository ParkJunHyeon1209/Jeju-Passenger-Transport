import type { AuditLogView } from '@/api/dto'
import { formatNumber, formatWon } from '@/lib/format'
import { UNIT_KIND_LABEL } from '@/lib/units'
import { DIRECTION_LABEL, DOC_STATUS_LABEL, READ_STATUS_LABEL } from '@/types/domain'

/** 문서 수정이력의 칸 이름(백엔드 audit.field)과 화면 이름 */
const FIELD_LABEL: Record<string, string> = {
  status: '문서 상태',
  readStatus: '판독 상태',
  rejectResolution: '처리 방법',
  direction: '구분',
  docType: '서류 종류',
  docDate: '서류 일자',
  vendor: '거래처',
  vehicle: '차량번호',
  item: '품목',
  part: '표준코드',
  quantity: '수량',
  unitPrice: '단가',
  unit: '단위',
  notPart: '부품 아님',
}

/** 값이 영문 코드로 오는 칸 */
const CODE_LABEL: Record<string, Record<string, string>> = {
  status: DOC_STATUS_LABEL,
  readStatus: READ_STATUS_LABEL,
  rejectResolution: { RESHOT: '다시 촬영', WITHDRAWN: '등록 취소' },
  direction: DIRECTION_LABEL,
  unit: UNIT_KIND_LABEL,
  notPart: { true: '예', false: '아니오' },
}

const NUMBER_FORMAT: Record<string, (value: number) => string> = { quantity: formatNumber, unitPrice: formatWon }

function valueText(field: string, value: string | null) {
  if (value == null || value === '') return '없음'
  const format = NUMBER_FORMAT[field]
  if (format && Number.isFinite(Number(value))) return format(Number(value))
  return CODE_LABEL[field]?.[value] ?? value
}

/** 어느 칸이 무엇에서 무엇으로 바뀌었는지. 예: "수량: 3 → 4". 바뀐 값이 없는 이력이면 null */
export function auditChangeText({ field, before, after }: Pick<AuditLogView, 'field' | 'before' | 'after'>) {
  if (before == null && after == null) return null
  const key = field ?? ''
  const label = FIELD_LABEL[key] ?? field
  return `${label ? `${label}: ` : ''}${valueText(key, before)} → ${valueText(key, after)}`
}
