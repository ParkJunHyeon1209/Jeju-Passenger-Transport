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
  gap: 5px;
  height: 26px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid ${({ theme, $tone }) => theme.status[$tone].border};
  background: ${({ theme, $tone, $strong }) => ($strong ? theme.status[$tone].fg : theme.status[$tone].bg)};
  color: ${({ theme, $tone, $strong }) => ($strong ? '#fff' : theme.status[$tone].fg)};
  ${({ theme }) => theme.typography.tag}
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
      {icon && <Icon name={icon} size={16} />}
      {children}
    </StyledBadge>
  )
}

/* ---------- 도메인 상태 배지: 아이콘 없이 색 + 글자로 표시(글자가 있어 색만으로 구분하지 않음) ---------- */

/** 재고 상태는 글자(정상·부족·음수)만으로 충분해 아이콘 없이 색 + 글자로 표시 */
const STOCK_TONE: Record<StockStatus, StatusTone> = {
  NORMAL: 'success',
  SHORTAGE: 'warning',
  NEGATIVE: 'danger',
}

export function StockStatusBadge({ status }: { status: StockStatus }) {
  return (
    <Badge tone={STOCK_TONE[status]}>
      {STOCK_STATUS_LABEL[status]}
    </Badge>
  )
}

const DOC_TONE: Record<DocStatus, StatusTone> = {
  MECHANIC_PENDING: 'info',
  REVIEW_PENDING: 'warning',
  CONFIRMED: 'success',
  MECHANIC_CANCELLED: 'neutral',
  REJECTED: 'danger',
}

export function DocStatusBadge({ status }: { status: DocStatus }) {
  return (
    <Badge tone={DOC_TONE[status]}>
      {DOC_STATUS_LABEL[status]}
    </Badge>
  )
}

const DirectionMark = styled.span<{ $direction: Direction }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  ${({ theme }) => theme.typography.label}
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

const READ_TONE: Record<ReadStatus, StatusTone> = {
  WAITING: 'neutral',
  READING: 'info',
  DONE: 'success',
  FAILED: 'danger',
}

export function ReadStatusBadge({ status }: { status: ReadStatus }) {
  return (
    <Badge tone={READ_TONE[status]}>
      {READ_STATUS_LABEL[status]}
    </Badge>
  )
}
