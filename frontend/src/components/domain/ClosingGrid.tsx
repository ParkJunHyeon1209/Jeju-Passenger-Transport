import styled from '@emotion/styled'
import type { ReactNode } from 'react'
import { Icon, type IconName } from '@/components/ui/Icon'
import { closingState, type ClosingTone } from '@/lib/closing'
import { Paginated } from '@/components/ui/Pagination'
import { Table, TableWrap } from '@/components/ui/Table'
import { formatMonthDay } from '@/lib/format'
import { SHIFT_LABEL, type MechanicClosingRow } from '@/types/domain'

const Cell = styled.td<{ $tone: ClosingTone; $compact: boolean }>`
  text-align: center;
  ${({ $compact }) => ($compact ? '&& { padding-left: 3px; padding-right: 3px; }' : '')}

  span {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    min-width: ${({ $compact }) => ($compact ? '50px' : '64px')};
    padding: ${({ $compact }) => ($compact ? '3px 4px' : '3px 6px')};
    white-space: nowrap;
    border-radius: 6px;
    ${({ theme }) => theme.typography.tag}
    background: ${({ theme, $tone }) =>
      $tone === 'missing'
        ? theme.status.danger.bg
        : $tone === 'ok'
          ? theme.status.success.bg
          : $tone === 'open'
            ? theme.status.info.bg
            : theme.status.neutral.bg};
    color: ${({ theme, $tone }) =>
      $tone === 'missing'
        ? theme.status.danger.fg
        : $tone === 'ok'
          ? theme.status.success.fg
          : $tone === 'open'
            ? theme.status.info.fg
            : theme.status.neutral.fg};
  }
`

/** 좁은 카드(대시보드)용 칸: 아이콘만. 미확인은 빨간 칸에 ✕, 완료는 ✓, 나머지는 옅은 표시 */
const MarkCell = styled.td<{ $tone: ClosingTone }>`
  && {
    text-align: center;
    background: ${({ theme, $tone }) => ($tone === 'missing' ? theme.status.danger.bg : 'transparent')};
    color: ${({ theme, $tone }) =>
      $tone === 'missing' ? theme.status.danger.fg : $tone === 'ok' ? theme.colors.closingDone : theme.colors.textMuted};
  }

  svg {
    vertical-align: middle;
  }
`

/** 출고 건수만 보이는 칸: 가운데 정렬. 미확인 날은 빨간 칸으로 남겨 놓침을 막음 */
const CountCell = styled.td<{ $tone: ClosingTone }>`
  && {
    text-align: center;
    vertical-align: middle;

    /* 좁은 화면에서도 7일이 한눈에 들어오게 */
    ${({ theme }) => theme.breakpoints.tablet} {
      padding-left: 4px;
      padding-right: 4px;
    }

    white-space: nowrap;
    background: ${({ theme, $tone }) => ($tone === 'missing' ? theme.status.danger.bg : 'transparent')};
    color: ${({ theme, $tone }) => ($tone === 'missing' ? theme.status.danger.fg : theme.colors.textBody)};
  }
`

/** 대시보드 표의 정비원 이름 칸: 표 머리 회색 대신 흰 바탕, 이름 굵게 + 근무조 옅게 */
const NameCell = styled.th`
  && {
    text-align: left;
    white-space: nowrap;
    background: transparent;
    ${({ theme }) => theme.typography.bodyStrong}
    color: ${({ theme }) => theme.colors.text};
  }

  /* 다른 칸처럼 마지막 줄 아래 선 없음 */
  tbody tr:last-of-type > && {
    border-bottom: none;
  }

  small {
    margin-left: 4px;
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

const MARK_ICON: Record<ClosingTone, IconName> = {
  ok: 'check',
  missing: 'x',
  open: 'clock',
  off: 'minusCircle',
}

interface ClosingGridProps {
  rows: MechanicClosingRow[]
  /** 좁은 카드(대시보드)용: 글자 없이 아이콘만(✓ 완료 · 빨간 칸 ✕ 미확인) */
  compact?: boolean
  /** 마감 결과 칩 없이 그날 출고 등록 건수만 표시(마감 결과는 칸에 마우스를 올리면 보임) */
  countsOnly?: boolean
  /** 정비원 이름 칸을 바꿔 그림(예: 링크) */
  renderName?: (row: MechanicClosingRow) => ReactNode
}

/** 정비원 × 날짜 마감 결과 표. 빨간 칸은 기한이 지났는데 마감하지 않은 근무조 */
export function ClosingGrid({ rows, compact = false, countsOnly = false, renderName }: ClosingGridProps) {
  return (
    <Paginated items={rows}>
      {(pageRows) => (
        <TableWrap>
          <Table>
            <caption className="sr-only">정비원별 날짜별 마감 현황</caption>
            <thead>
              <tr>
                <th scope="col">정비원</th>
                {rows[0]?.days.map((d) => (
                  <th key={d.date} scope="col" className="center">
                    {formatMonthDay(d.date)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.map((m) => (
                <tr key={m.mechanicId}>
                  {compact ? (
                    <NameCell scope="row">
                      {renderName ? renderName(m) : m.mechanic}
                      <small>{SHIFT_LABEL[m.shiftType]}</small>
                    </NameCell>
                  ) : (
                    <th scope="row" style={{ textAlign: 'left', whiteSpace: 'nowrap' }}>
                      {renderName ? renderName(m) : m.mechanic} <small className="muted">{SHIFT_LABEL[m.shiftType]}</small>
                    </th>
                  )}
                  {m.days.map((d) => {
                    const state = closingState(d, compact)
                    if (countsOnly)
                      return (
                        <CountCell key={d.date} $tone={state.tone} title={state.label}>
                          {d.outCount === 0 ? '출고 없음' : `출고 ${d.outCount}건`}
                          {state.tone === 'missing' && <span className="sr-only"> · 미확인</span>}
                        </CountCell>
                      )
                    if (compact)
                      return (
                        <MarkCell key={d.date} $tone={state.tone} title={state.label}>
                          <Icon name={MARK_ICON[state.tone]} size={state.tone === 'ok' || state.tone === 'missing' ? 20 : 16} />
                          <span className="sr-only">{state.tone === 'missing' ? '미확인' : state.label}</span>
                        </MarkCell>
                      )
                    return (
                      <Cell key={d.date} $tone={state.tone} $compact={compact}>
                        <span>
                          <Icon name={state.icon} size={15} />
                          {state.label}
                        </span>
                      </Cell>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
      )}
    </Paginated>
  )
}
