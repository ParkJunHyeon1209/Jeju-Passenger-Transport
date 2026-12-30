import styled from '@emotion/styled'
import { useState } from 'react'
import { useStockAlertDetailQuery, useStockAlertsQuery } from '@/api/queries'
import { REFETCH_INTERVAL } from '@/api/queryClient'
import { StockStatusBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Icon } from '@/components/ui/Icon'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState, ErrorState, Loading } from '@/components/ui/States'
import { Table } from '@/components/ui/Table'
import { Tabs } from '@/components/ui/Tabs'
import { formatTime, formatWon } from '@/lib/format'
import { shortenItemName } from '@/lib/itemName'
import { stockQuantityText } from '@/lib/units'
import type { StockItem } from '@/types/domain'
import { MobileLead, MobileTitle, Panel, Stack } from './mobileUi'

type Filter = 'ALL' | 'NEGATIVE' | 'SHORTAGE'

const NO_PURCHASE = '구매 기록 없음'

const Head = styled.div`
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px;

  > button {
    height: 48px;
  }
`

const Name = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;

  small {
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }

  code {
    white-space: nowrap;
  }
`

const NameButton = styled.button`
  display: flex;
  align-items: flex-start;
  gap: 4px;
  padding: 0;
  border: none;
  background: transparent;
  text-align: left;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.text};

  svg {
    flex-shrink: 0;
    margin-top: 3px;
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

const Summary = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
`

const Section = styled.section`
  margin-top: 16px;

  h3 {
    margin: 0;
    ${({ theme }) => theme.typography.cardTitle}
    color: ${({ theme }) => theme.colors.text};
  }

  p {
    margin: 8px 0 0;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textMuted};
  }

  ul {
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 0;
    border-bottom: 1px solid ${({ theme }) => theme.colors.border};
  }

  li:last-of-type {
    border-bottom: none;
  }

  li > span:first-of-type {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  strong {
    ${({ theme }) => theme.typography.rowTitle}
    color: ${({ theme }) => theme.colors.text};
  }

  small {
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }

  .price {
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
    color: ${({ theme }) => theme.colors.text};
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

  .num {
    white-space: nowrap;
  }

  .neg {
    color: ${({ theme }) => theme.status.danger.fg};
    font-weight: 700;
  }
`

/** 품목 한 줄. 줄 어디를 눌러도 상세 창이 열림 */
function StockRow({ stock: s, onOpen }: { stock: StockItem; onOpen: () => void }) {
  return (
    <tr onClick={onOpen} style={{ cursor: 'pointer' }}>
      <td>
        <Name>
          {/* 누르면 줄(tr)의 onClick으로 이어짐 */}
          <NameButton type="button" aria-haspopup="dialog">
            {shortenItemName(s.partName)}
            <Icon name="chevronRight" size={16} />
          </NameButton>
          <small>
            <code>{s.partCode}</code> · {s.lastVendorName ?? NO_PURCHASE}
          </small>
        </Name>
      </td>
      <td className={`num${s.onHand < 0 ? ' neg' : ''}`}>{stockQuantityText(s.onHand, s.unit)}</td>
      <td className="num muted">{stockQuantityText(s.safetyStock, s.unit)}</td>
      <td>
        <StockStatusBadge status={s.status} />
      </td>
    </tr>
  )
}

/** 품목 상세 창: 거래처별 마지막 입고일·단가와 품번. 주문은 앱 밖에서 함 */
function StockDetailDialog({ stock: s, onClose }: { stock: StockItem; onClose: () => void }) {
  const { data, isPending, error, refetch } = useStockAlertDetailQuery(s.partId, REFETCH_INTERVAL.mechanicStock)
  return (
    <Dialog
      open
      title={s.partName}
      onClose={onClose}
      footer={
        <Button variant="secondary" onClick={onClose}>
          닫기
        </Button>
      }
    >
      <Summary>
        <code>{s.partCode}</code>
        <StockStatusBadge status={s.status} />
        <span>
          현재고 {stockQuantityText(s.onHand, s.unit)} · 안전재고 {stockQuantityText(s.safetyStock, s.unit)}
        </span>
      </Summary>
      {isPending ? (
        <Loading />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <>
          <Section>
            <h3>사 온 거래처</h3>
            {data.vendors.length === 0 ? (
              <p>{NO_PURCHASE}</p>
            ) : (
              <>
                <ul>
                  {data.vendors.map((v) => (
                    <li key={v.vendorName}>
                      <span>
                        <strong>{v.vendorName}</strong>
                        <small>마지막 입고 {v.lastInDate}</small>
                      </span>
                      <span className="price">
                        {v.lastUnitPrice == null ? <small>단가 기록 없음</small> : formatWon(v.lastUnitPrice)}
                      </span>
                    </li>
                  ))}
                </ul>
                <p>단가는 부가세를 뺀 마지막 단가({data.unit}당)입니다.</p>
              </>
            )}
          </Section>
          <Section>
            <h3>품번</h3>
            {data.partNumbers.length === 0 ? (
              <p>등록된 품번 없음</p>
            ) : (
              <ul>
                {data.partNumbers.map((n) => (
                  <li key={`${n.partNo}-${n.vendorName}`}>
                    <code>{n.partNo}</code>
                    {n.vendorName && <small>{n.vendorName}</small>}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </Dialog>
  )
}

/** M-07 부족·음수 재고 보기(조회 전용) */
export function MechanicStockPage() {
  const [filter, setFilter] = useState<Filter>('ALL')
  const [selected, setSelected] = useState<StockItem | null>(null)
  const { data, isPending, error, refetch, dataUpdatedAt, isFetching } = useStockAlertsQuery(
    REFETCH_INTERVAL.mechanicStock,
  )

  // 음수 먼저. 서버가 많이 모자란 순으로 주므로 음수끼리·부족끼리는 그 순서 그대로(대시보드와 같음)
  const rows = (data ?? [])
    .filter((s) => filter === 'ALL' || s.status === filter)
    .sort((a, b) => Number(b.status === 'NEGATIVE') - Number(a.status === 'NEGATIVE'))
  const negative = data?.filter((s) => s.status === 'NEGATIVE').length ?? 0
  const shortage = data?.filter((s) => s.status === 'SHORTAGE').length ?? 0

  return (
    <Stack>
      <Head>
        <div>
          <MobileTitle>부족·음수 재고</MobileTitle>
          <MobileLead>{dataUpdatedAt ? `${formatTime(dataUpdatedAt)} 기준 · 1분마다 갱신` : '조회 전용'}</MobileLead>
        </div>
        <Button icon="refresh" onClick={() => refetch()} disabled={isFetching} aria-label="새로고침">
          새로고침
        </Button>
      </Head>

      <Tabs
        label="재고 상태"
        touch
        value={filter}
        onChange={setFilter}
        items={[
          { value: 'ALL', label: '전체', count: negative + shortage },
          { value: 'NEGATIVE', label: '음수', count: negative, alert: true },
          { value: 'SHORTAGE', label: '부족', count: shortage, alert: 'warning' },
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
                    <StockRow key={s.partCode} stock={s} onOpen={() => setSelected(s)} />
                  ))}
                </tbody>
              </Compact>
            )}
          </Paginated>
        )}
      </Panel>

      {selected && (
        // 창이 열린 사이 목록이 갱신되면 새 재고를 보여 줌
        <StockDetailDialog
          stock={data?.find((s) => s.partId === selected.partId) ?? selected}
          onClose={() => setSelected(null)}
        />
      )}
    </Stack>
  )
}
