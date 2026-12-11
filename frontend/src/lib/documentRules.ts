import {
  BLOCKING_METHODS,
  MAPPING_METHOD_LABEL,
  type Direction,
  type DocumentItem,
  type DocumentSummary,
} from '@/types/domain'

/**
 * 줄 하나가 승인을 막는 이유. 막지 않으면 null.
 * PRD 7장 마-2: 화면과 서버가 같은 규칙을 써야 하므로 목업 서버(MSW)도 이 함수를 그대로 씀.
 */
export function itemIssue(item: DocumentItem, direction: Direction): string | null {
  if (item.notPart) return null
  if (BLOCKING_METHODS.includes(item.mappingMethod)) return MAPPING_METHOD_LABEL[item.mappingMethod]
  if (item.quantity == null) return '수량 없음'
  if (direction === 'IN' && item.unitPrice == null) return '단가 없음'
  return null
}

export function countIssues(items: DocumentItem[], direction: Direction) {
  return items.filter((item) => itemIssue(item, direction) !== null).length
}

/**
 * 줄이 아니라 문서 전체가 승인을 막는 이유(판독 실패, 읽힌 줄 없음, 출고 차량 미확인).
 * 줄 문제가 0개여도 이게 있으면 승인할 수 없음.
 */
export function documentIssues(
  doc: Pick<DocumentSummary, 'readStatus' | 'direction' | 'vehicleLabel'>,
  items: DocumentItem[],
): string[] {
  const issues: string[] = []
  if (doc.readStatus === 'FAILED') issues.push('판독 실패')
  else if (doc.readStatus === 'DONE' && items.length === 0) issues.push('읽힌 줄 없음')
  if (doc.direction === 'OUT' && doc.readStatus === 'DONE' && !doc.vehicleLabel) issues.push('차량 미확인')
  return issues
}

/** 승인을 막는 문제 수 = 문서 문제 + 줄 문제. 목록의 ‘확인 N’과 대시보드 ‘승인 막힘’이 이 값을 씀 */
export function countDocumentIssues(
  doc: Pick<DocumentSummary, 'readStatus' | 'direction' | 'vehicleLabel'>,
  items: DocumentItem[],
) {
  return documentIssues(doc, items).length + countIssues(items, doc.direction)
}
