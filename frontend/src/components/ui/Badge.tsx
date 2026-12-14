import styled from '@emotion/styled'
import type { ReactNode } from 'react'
import type { StatusTone } from '@/styles/theme'
import {
  DIRECTION_LABEL,
  DOC_STATUS_LABEL,
  READ_STATUS_LABEL,
  STOCK_STATUS_LABEL,
  type Direction,
  type DocStatus,
  type ReadStatus,
  type StockStatus,
} from '@/types/domain'
import { Icon, type IconName } from './Icon'

const StyledBadge = styled.span<{ $tone: StatusTone; $strong: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid ${({ theme, $tone }) => theme.status[$tone].border};
  background: ${({ theme, $tone, $strong }) => ($strong ? theme.status[$tone].fg : theme.status[$tone].bg)};
  color: ${({ theme, $tone, $strong }) => ($strong ? '#fff' : theme.status[$tone].fg)};
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  vertical-align: middle;
`

interface BadgeProps {
  tone?: StatusTone
  icon?: IconName
  strong?: boolean
  children: ReactNode
}

export function Badge({ tone = 'neutral', icon, strong = false, children }: BadgeProps) {
  return (
    <StyledBadge $tone={tone} $strong={strong}>
      {icon && <Icon name={icon} size={13} />}
      {children}
    </StyledBadge>
  )
}

/* ---------- 도메인 상태 배지: 색 + 아이콘 + 글자를 함께 써서 색만으로 구분하지 않게 함 ---------- */

const STOCK_TONE: Record<StockStatus, [StatusTone, IconName]> = {
  NORMAL: ['success', 'checkCircle'],
  SHORTAGE: ['warning', 'alert'],
  NEGATIVE: ['danger', 'minusCircle'],
}

export function StockStatusBadge({ status }: { status: StockStatus }) {
  const [tone, icon] = STOCK_TONE[status]
  return (
    <Badge tone={tone} icon={icon}>
      {STOCK_STATUS_LABEL[status]}
    </Badge>
  )
}

const DOC_TONE: Record<DocStatus, [StatusTone, IconName]> = {
  MECHANIC_PENDING: ['info', 'clock'],
  REVIEW_PENDING: ['warning', 'clipboard'],
  CONFIRMED: ['success', 'checkCircle'],
  MECHANIC_CANCELLED: ['neutral', 'x'],
  REJECTED: ['danger', 'x'],
}

export function DocStatusBadge({ status }: { status: DocStatus }) {
  const [tone, icon] = DOC_TONE[status]
  return (
    <Badge tone={tone} icon={icon}>
      {DOC_STATUS_LABEL[status]}
    </Badge>
  )
}

const DirectionMark = styled.span<{ $direction: Direction }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text};

  &::before {
    content: '';
    width: 8px;
    height: 8px;
    border-radius: 2px;
    background: ${({ theme, $direction }) => ($direction === 'IN' ? theme.chart.in : theme.chart.out)};
  }
`

/** 입고·출고 표시. 차트와 같은 색 점 + 글자 */
export function DirectionLabel({ direction }: { direction: Direction }) {
  return <DirectionMark $direction={direction}>{DIRECTION_LABEL[direction]}</DirectionMark>
}

const READ_TONE: Record<ReadStatus, [StatusTone, IconName]> = {
  WAITING: ['neutral', 'clock'],
  READING: ['info', 'sparkle'],
  DONE: ['success', 'check'],
  FAILED: ['danger', 'alertCircle'],
}

export function ReadStatusBadge({ status }: { status: ReadStatus }) {
  const [tone, icon] = READ_TONE[status]
  return (
    <Badge tone={tone} icon={icon}>
      {READ_STATUS_LABEL[status]}
    </Badge>
  )
}

/** 확인 필요 개수. 0이면 "확인 완료" */
export function IssueCountBadge({ count }: { count: number }) {
  return count > 0 ? (
    <Badge tone="danger" icon="alert">
      확인 {count}
    </Badge>
  ) : (
    <Badge tone="success" icon="check">
      승인 가능
    </Badge>
  )
}
