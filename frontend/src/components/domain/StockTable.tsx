import styled from '@emotion/styled'
import { StockStatusBadge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/States'
import { ClickableRow, Table, TableWrap } from '@/components/ui/Table'
import { formatNumber } from '@/lib/format'
import type { StockItem } from '@/types/domain'

const Neg = styled.span`
  color: ${({ theme }) => theme.status.danger.fg};
  font-weight: 700;
`

interface StockTableProps {
  rows: StockItem[]
  caption: string
  /** 기초·입고·출고 열까지 보여 줌(재고 현황 A-07) */
  detailed?: boolean
  /** 부족 수량 열(안전재고 - 현재고) */
  showGap?: boolean
  /** 주면 줄을 눌러 고를 수 있음(재고 현황 → 입출고 내역) */
  onSelect?: (row: StockItem) => void
  /** 단위 열. 대시보드처럼 좁은 곳에서는 뺌 */
  showUnit?: boolean
}

export function StockTable({ rows, caption, detailed = false, showGap = false, onSelect, showUnit = true }: StockTableProps) {
  if (rows.length === 0) return <EmptyState>해당하는 품목이 없습니다.</EmptyState>

  return (
    <TableWrap>
      <Table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">상태</th>
            <th scope="col">표준코드</th>
            <th scope="col">표준품명</th>
            <th scope="col">부품종류</th>
            {detailed && (
              <>
                <th scope="col" className="num">
                  기초
                </th>
                <th scope="col" className="num">
                  확정 입고
                </th>
                <th scope="col" className="num">
                  확정 출고
                </th>
              </>
            )}
            <th scope="col" className="num">
              현재고
            </th>
            <th scope="col" className="num">
              안전재고
            </th>
            {showGap && (
              <th scope="col" className="num">
                부족 수량
              </th>
            )}
            {showUnit && <th scope="col">단위</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => {
            const Row = onSelect ? ClickableRow : 'tr'
            return (
              <Row
                key={s.partCode}
                {...(onSelect && {
                  tabIndex: 0,
                  'aria-label': `${s.partName} 입출고 내역 보기`,
                  onClick: () => onSelect(s),
                  onKeyDown: (e: React.KeyboardEvent) => e.key === 'Enter' && onSelect(s),
                })}
              >
                <td>
                  <StockStatusBadge status={s.status} />
                </td>
                <td className="code">{s.partCode}</td>
                <td>{s.partName}</td>
                <td className="muted">{s.partKind}</td>
                {detailed && (
                  <>
                    <td className="num muted">{formatNumber(s.opening)}</td>
                    <td className="num muted">{formatNumber(s.confirmedIn)}</td>
                    <td className="num muted">{formatNumber(s.confirmedOut)}</td>
                  </>
                )}
                <td className="num">
                  {s.onHand < 0 ? <Neg>{formatNumber(s.onHand)}</Neg> : <b>{formatNumber(s.onHand)}</b>}
                </td>
                <td className="num muted">{formatNumber(s.safetyStock)}</td>
                {showGap && <td className="num">{formatNumber(Math.max(0, s.safetyStock - s.onHand))}</td>}
                {showUnit && <td className="muted">{s.unit}</td>}
              </Row>
            )
          })}
        </tbody>
      </Table>
    </TableWrap>
  )
}
