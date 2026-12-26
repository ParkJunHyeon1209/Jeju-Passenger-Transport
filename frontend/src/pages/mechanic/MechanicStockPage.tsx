import styled from '@emotion/styled'
import { useState } from 'react'
import { useStockAlertsQuery } from '@/api/queries'
import { REFETCH_INTERVAL } from '@/api/queryClient'
import { StockStatusBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState, ErrorState, Loading } from '@/components/ui/States'
import { Table } from '@/components/ui/Table'
import { Tabs } from '@/components/ui/Tabs'
import { formatNumber, formatTime } from '@/lib/format'
import { shortenItemName } from '@/lib/itemName'
import type { StockItem } from '@/types/domain'
import { MobileLead, MobileTitle, NameToggle, Panel, Stack } from './mobileUi'

type Filter = 'ALL' | 'NEGATIVE' | 'SHORTAGE'

const Head = styled.div`
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px;
`

const Name = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;

  strong {
    ${({ theme }) => theme.typography.body}
  }

  small {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

const Compact = styled(Table)`
  ${({ theme }) => theme.typography.body}

  th,
  td {
    padding: 10px 6px;
  }

  th:first-of-type,
  td:first-of-type {
    padding-left: 0;
  }

  th:last-of-type,
  td:last-of-type {
    padding-right: 0;
  }

  th {
    background: transparent;
  }

  .neg {
    color: ${({ theme }) => theme.status.danger.fg};
    font-weight: 700;
  }
`

/** 품목 한 줄. 품명을 줄였으면 줄 어디를 눌러도 전체 품명을 펼치고 접음 */
function StockRow({ stock: s }: { stock: StockItem }) {
  const [open, setOpen] = useState(false)
  const short = shortenItemName(s.partName)
  const canOpen = short !== s.partName
  return (
    <tr onClick={canOpen ? () => setOpen((v) => !v) : undefined} style={canOpen ? { cursor: 'pointer' } : undefined}>
      <td>
        <Name>
          {canOpen ? (
            // 누르면 줄(tr)의 onClick으로 이어짐
            <NameToggle type="button" aria-expanded={open}>
              <strong>{open ? s.partName : short}</strong>
              <Icon name="chevronDown" size={16} />
            </NameToggle>
          ) : (
            <strong>{s.partName}</strong>
          )}
          <small>{s.partCode}</small>
        </Name>
      </td>
      <td className={`num${s.onHand < 0 ? ' neg' : ''}`}>{formatNumber(s.onHand)}</td>
      <td className="num muted">{formatNumber(s.safetyStock)}</td>
      <td>
        <StockStatusBadge status={s.status} />
      </td>
    </tr>
  )
}

/** M-07 부족·음수 재고 보기(조회 전용) */
export function MechanicStockPage() {
  const [filter, setFilter] = useState<Filter>('ALL')
  const { data, isPending, error, refetch, dataUpdatedAt, isFetching } = useStockAlertsQuery(
    REFETCH_INTERVAL.mechanicStock,
  )

  const rows = (data ?? []).filter((s) => filter === 'ALL' || s.status === filter)
  const negative = data?.filter((s) => s.status === 'NEGATIVE').length ?? 0
  const shortage = data?.filter((s) => s.status === 'SHORTAGE').length ?? 0

  return (
    <Stack>
      <Head>
        <div>
          <MobileTitle>부족·음수 재고</MobileTitle>
          <MobileLead>{dataUpdatedAt ? `${formatTime(dataUpdatedAt)} 기준 · 1분마다 갱신` : '조회 전용'}</MobileLead>
        </div>
        <Button size="sm" icon="refresh" onClick={() => refetch()} disabled={isFetching} aria-label="새로고침">
          새로고침
        </Button>
      </Head>

      <Tabs
        label="재고 상태"
        value={filter}
        onChange={setFilter}
        items={[
          { value: 'ALL', label: '전체', count: negative + shortage },
          { value: 'NEGATIVE', label: '음수', count: negative, alert: true },
          { value: 'SHORTAGE', label: '부족', count: shortage, alert: true },
        ]}
      />

      <Panel>
        {isPending ? (
          <Loading />
        ) : error ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : rows.length === 0 ? (
          <EmptyState>해당하는 품목이 없습니다.</EmptyState>
        ) : (
          <Paginated items={rows} resetKey={filter}>
            {(pageRows) => (
              <Compact>
                <caption className="sr-only">부족·음수 재고 품목</caption>
                <thead>
                  <tr>
                    <th scope="col">품목</th>
                    <th scope="col" className="num">
                      현재고
                    </th>
                    <th scope="col" className="num">
                      안전
                    </th>
                    <th scope="col">상태</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((s) => (
                    <StockRow key={s.partCode} stock={s} />
                  ))}
                </tbody>
              </Compact>
            )}
          </Paginated>
        )}
      </Panel>
    </Stack>
  )
}
