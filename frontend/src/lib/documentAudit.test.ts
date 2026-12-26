import { expect, it } from 'vitest'
import { auditChangeText } from './documentAudit'

it.each([
  ['quantity', '3', '4', '수량: 3 → 4'],
  ['unitPrice', '12000', '13500', '단가: 12,000원 → 13,500원'],
  ['status', 'REVIEW_PENDING', 'CONFIRMED', '문서 상태: 검토 대기 → 확정'],
  ['readStatus', 'FAILED', 'WAITING', '판독 상태: 판독 실패 → 판독 대기'],
  ['direction', 'IN', 'OUT', '구분: 입고 → 출고'],
  ['notPart', 'false', 'true', '부품 아님: 아니오 → 예'],
  ['unit', null, 'SET', '단위: 없음 → SET'],
])('%s 이력은 칸 이름과 한글 값으로 보여 준다', (field, before, after, text) => {
  expect(auditChangeText({ field, before, after })).toBe(text)
})

it('한쪽 값만 있어도 보여 준다(빈 줄에 코드를 정함, 품목 삭제)', () => {
  expect(auditChangeText({ field: 'part', before: null, after: 'FLT-D1-002' })).toBe('표준코드: 없음 → FLT-D1-002')
  expect(auditChangeText({ field: 'item', before: '오일필터', after: null })).toBe('품목: 오일필터 → 없음')
})

it('모르는 칸과 값은 받은 그대로, 바뀐 값이 없으면 보여 주지 않는다', () => {
  expect(auditChangeText({ field: 'newField', before: 'A', after: 'B' })).toBe('newField: A → B')
  expect(auditChangeText({ field: null, before: null, after: null })).toBeNull()
})
