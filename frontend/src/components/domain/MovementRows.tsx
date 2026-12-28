import styled from '@emotion/styled'
import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useStockHistoryQuery } from '@/api/queries'
import { DirectionLabel } from '@/components/ui/Badge'
import { Icon } from '@/components/ui/Icon'
import { errorMessage, Spinner } from '@/components/ui/States'
import { formatDateTime, formatNumber, toYmd } from '@/lib/format'
import { AdjustQty, Move } from './Move'

/** 재고 현황에서 줄을 펼쳤을 때 보여 줄 건수 */
const RECENT = 5
/** 전체 기간(서버가 기간을 꼭 받음) */
const SINCE = '2000-01-01'

/**
 * 펼친 품목 아래 하위 줄. 표의 열에 그대로 맞춰 입고 수량은 입고 열, 출고 수량은 출고 열,
 * 그 문서까지 반영한 재고는 현재고 열 아래에 둠.
 */
const Sub = styled.tr<{ $last?: boolean }>`
  td {
    padding-top: ${({ $last }) => ($last ? '2px' : '6px')};
    padding-bottom: ${({ $last }) => ($last ? '12px' : '6px')};
    ${({ theme }) => theme.typography.bodySub}
    ${({ $last }) => !$last && 'border-bottom-color: transparent;'}
  }

  /* 펼침 화살표 아래로 이어지는 세로줄: 위 품목에 딸린 줄임을 보여 줌 */
  td:first-of-type {
    position: relative;

    &::before {
      content: '';
      position: absolute;
      top: 0;
      bottom: ${({ $last }) => ($last ? '12px' : 0)};
      left: 19px;
      width: 2px;
      background: ${({ theme }) => theme.colors.primarySoft};
    }
  }
`

/** 그 줄까지 반영한 재고. 위 품목의 현재고 옆에 수정 버튼이 있으면 그 폭(28px + 좌우 여백 4px, -6px)만큼 띄워 숫자 끝을 맞춤 */
const Balance = styled.span<{ $besideButton: boolean }>`
  margin-right: ${({ $besideButton }) => ($besideButton ? '26px' : 0)};
`

const When = styled.td`
  color: ${({ theme }) => theme.colors.textMuted};
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
`

const What = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 8px;

  /* 좁은 화면: 상태 열이 넓어지지 않게 일시는 이 칸 아래로 옮기고(narrow-sub), 넘치면 줄을 바꿈 */
  ${({ theme }) => theme.breakpoints.tablet} {
    flex-wrap: wrap;
    gap: 0 8px;
  }

  small {
    font-size: inherit;
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

/** 하위 줄 맨 아래: 왼쪽 안내, 오른쪽 끝 총 건수 + 전체 내역 링크(한 줄 가운데 맞춤) */
const Foot = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  color: ${({ theme }) => theme.colors.text};
  white-space: nowrap;

  .message {
    margin-right: auto;
    white-space: normal;
  }

  a {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.primary};
  }
`

interface MovementRowsProps {
  partId: number
  /** 현재고 열 뒤에 오는 열 수(안전재고·기초·부품종류·단위·표준코드 등) */
  trailing: number
  /** 위 품목 줄의 현재고 옆에 수정 버튼이 있는지(서버 관리자) */
  adjustable?: boolean
}

/** 품목 하나의 최근 입출고(승인된 문서와 재고 조정, 최신순 5건)를 표의 하위 줄로 + 전체 내역 링크 */
export function MovementRows({ partId, trailing, adjustable = false }: MovementRowsProps) {
  // 돌아올 때 보던 재고 현황(조회 기준·상태)이 그대로 열리게 지금 주소를 넘김
  const { pathname, search } = useLocation()
  const [today] = useState(() => toYmd(new Date()))
  const { data, isPending, error } = useStockHistoryQuery(partId, {
    from: SINCE,
    to: today,
    page: 0,
    size: RECENT,
  })

  const message = isPending ? (
    <Spinner aria-label="최근 입출고 불러오는 중" />
  ) : error || !data ? (
    errorMessage(error)
  ) : data.movements.length === 0 ? (
    '아직 입출고가 없습니다.'
  ) : null

  const moves = message == null ? data!.movements : []
  return (
    <>
      {moves.map((m, i) => {
        if (m.direction === null)
          return (
            <Sub key={`adjust-${m.approvedAt}-${i}`}>
              <td />
              <When>
                <span className="col-wide">{formatDateTime(m.approvedAt)}</span>
              </When>
              <td colSpan={3}>
                <What>
                  재고 조정 <AdjustQty value={m.quantity} />
                  <small>
                    {m.reason} · {m.adjustedBy}
                  </small>
                </What>
                <span className="narrow-sub">{formatDateTime(m.approvedAt)}</span>
              </td>
              <td className="num muted" title="이 조정까지 반영한 재고">
                <Balance $besideButton={adjustable}>{formatNumber(m.balance)}</Balance>
              </td>
              <td colSpan={trailing} />
            </Sub>
          )
        const isIn = m.direction === 'IN'
        return (
          <Sub key={`${m.documentId}-${i}`}>
            <td />
            <When>
              <span className="col-wide">{formatDateTime(m.approvedAt)}</span>
            </When>
            <td>
              <What>
                <DirectionLabel direction={m.direction} />
                {(isIn ? m.vendorName : m.plateNo) ?? '-'}
                <small>{m.docNo}</small>
              </What>
              <span className="narrow-sub">{formatDateTime(m.approvedAt)}</span>
            </td>
            <td className="num">{isIn && <Move value={m.quantity} isIn />}</td>
            <td className="num">{!isIn && <Move value={m.quantity} isIn={false} />}</td>
            <td className="num muted" title="이 문서까지 반영한 재고">
              <Balance $besideButton={adjustable}>{formatNumber(m.balance)}</Balance>
            </td>
            <td colSpan={trailing} />
          </Sub>
        )
      })}
      {/* 맨 아래 줄: 불러오는 중·없음 안내 + 오른쪽 끝 건수·링크. 좁은 화면에서 뒤쪽 열이 숨어도 되게 한 칸으로 합침 */}
      <Sub $last>
        <td />
        <td />
        <td colSpan={4 + trailing}>
          <Foot>
            <span className="message muted">{message}</span>
            {data && data.totalCount > 0 && <span>총 {formatNumber(data.totalCount)}건</span>}
            <Link
              to={`/admin/stock/${partId}`}
              state={{ from: pathname + search }}
              onClick={(e) => e.stopPropagation()}
            >
              전체 내역 보기
              <Icon name="chevronRight" size={16} />
            </Link>
          </Foot>
        </td>
      </Sub>
    </>
  )
}
