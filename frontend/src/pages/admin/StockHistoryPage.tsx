import styled from '@emotion/styled'
import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { useStockHistoryQuery, useStocksQuery } from '@/api/queries'
import { AdjustQty } from '@/components/domain/Move'
import { StockAdjustDialog } from '@/components/domain/StockAdjustDialog'
import { DirectionLabel, StockStatusBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { Input, Label, Toolbar, ToolbarPresets } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { EmptyState, ErrorState, Loading, Spinner } from '@/components/ui/States'
import { ClickableRow, Table, TableWrap } from '@/components/ui/Table'
import { formatDateTime, formatNumber, formatWon, toYmd } from '@/lib/format'
import { monthsAgo, PERIOD_PRESETS } from '@/lib/period'
import { usePageTab } from '@/hooks/usePageTab'
import { useAuthStore } from '@/stores/useAuthStore'

const PAGE_SIZE = 50

const Back = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-bottom: 12px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};
`

const Head = styled.div`
  margin-bottom: 16px;

  h1 {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin: 0 0 4px;
    ${({ theme }) => theme.typography.pageTitle}
  }

  p {
    margin: 0;
    color: ${({ theme }) => theme.colors.textBody};
  }
`

/** $card: 페이지 맨 위 요약처럼 흰 카드(대시보드 요약 카드와 같은 모양). 없으면 카드 안의 회색 칸 */
const Stats = styled.dl<{ $card?: boolean }>`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: ${({ $card }) => ($card ? '16px' : '12px')};
  margin: 0 0 16px;

  div {
    padding: ${({ $card }) => ($card ? '20px' : '14px 16px')};
    border-radius: ${({ theme, $card }) => ($card ? theme.radius.md : '12px')};
    background: ${({ theme, $card }) => ($card ? '#fff' : theme.colors.surface)};
    border: ${({ theme, $card }) => ($card ? `1px solid ${theme.colors.border}` : 'none')};
    box-shadow: ${({ theme, $card }) => ($card ? theme.shadow.card : 'none')};
  }

  dt {
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
  }

  dd {
    margin: 4px 0 0;
    ${({ theme, $card }) => ($card ? theme.typography.pageTitle : theme.typography.sectionTitle)}
    color: ${({ theme }) => theme.colors.text};
    font-variant-numeric: tabular-nums;
  }

  small {
    margin-left: 2px;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

const Qty = styled.span<{ $in: boolean }>`
  font-weight: 700;
  color: ${({ theme, $in }) => ($in ? theme.status.success.fg : theme.status.danger.fg)};
`

const Neg = styled.span`
  color: ${({ theme }) => theme.status.danger.fg};
  font-weight: 700;
`

const Pager = styled.nav`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};
`

const num = (n: number) => (n < 0 ? <Neg>{formatNumber(n)}</Neg> : formatNumber(n))

/**
 * 품목 하나의 입출고 내역(재고 현황에서 품목을 눌러 들어옴).
 * 기록이 계속 쌓이므로 기간으로 거르고 서버에서 50건씩 나눠 받음. 기간·페이지는 주소에 남겨 새로고침·공유해도 유지.
 */
export function StockHistoryPage() {
  const partId = Number(useParams().partId)
  const canAdjust = useAuthStore((s) => s.user?.role === 'SERVER_ADMIN')
  const [adjusting, setAdjusting] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  /** 어디서 왔는지(재고 현황의 부품종류 탭, 재고 수정 이력 등). 기간을 바꿔도 남도록 처음 값만 씀 */
  const [back] = useState(() => {
    const state = location.state as { from?: string; label?: string } | null
    return { to: state?.from ?? '/admin/stock', label: state?.label ?? '재고 현황' }
  })
  const [params, setParams] = useSearchParams()
  // 화면을 연 날 기준(다시 그릴 때마다 바뀌지 않게)
  const [today] = useState(() => toYmd(new Date()))
  const from = params.get('from') ?? monthsAgo(3)
  const to = params.get('to') ?? today
  const page = Math.max(0, Number(params.get('page') ?? 0))

  const { data, isPending, isFetching, error, refetch } = useStockHistoryQuery(partId, {
    from,
    to,
    page,
    size: PAGE_SIZE,
  })
  // 현재고·안전재고·상태는 재고 목록에서(이미 받아 둔 경우가 많음)
  const { data: stocks } = useStocksQuery()
  const stock = stocks?.find((s) => s.partId === partId)

  /** 기간을 바꾸면 첫 페이지로 */
  const setPeriod = (next: { from?: string; to?: string }) =>
    setParams({ from: next.from ?? from, to: next.to ?? to }, { replace: true })
  const setPage = (p: number) => setParams({ from, to, ...(p > 0 && { page: String(p) }) })

  const name = stock?.partName ?? data?.name
  usePageTab({ title: name && `${name} 입출고` })
  const lastPage = data ? Math.max(0, Math.ceil(data.totalCount / data.size) - 1) : 0
  const first = data && data.totalCount > 0 ? data.page * data.size + 1 : 0
  const last = data ? Math.min(data.totalCount, (data.page + 1) * data.size) : 0

  return (
    <>
      <Back to={back.to}>
        <Icon name="chevronLeft" size={18} />
        {back.label}
      </Back>

      <Head>
        <h1>
          {name ?? '품목'} 입출고 내역
          {stock && <StockStatusBadge status={stock.status} />}
          {stock && canAdjust && (
            <Button size="sm" icon="edit" onClick={() => setAdjusting(true)} style={{ marginLeft: 'auto' }}>
              재고 수량 수정
            </Button>
          )}
        </h1>
        <p>
          <span className="code">{stock?.partCode ?? data?.code}</span>
          {stock && ` · ${stock.partKind}`} · 승인된 문서와 재고 조정을 반영한 날 기준으로 보여 줍니다.
        </p>
      </Head>

      {stock && adjusting && <StockAdjustDialog stock={stock} onClose={() => setAdjusting(false)} />}

      {stock && (
        <Stats $card aria-label="현재 재고">
          <div>
            <dt>현재고</dt>
            <dd>
              {num(stock.onHand)}
              <small>{stock.unit}</small>
            </dd>
          </div>
          <div>
            <dt>안전재고</dt>
            <dd>
              {formatNumber(stock.safetyStock)}
              <small>{stock.unit}</small>
            </dd>
          </div>
          <div>
            <dt>기초재고</dt>
            <dd>{formatNumber(stock.opening)}</dd>
          </div>
          <div>
            <dt>누적 입고 / 출고</dt>
            <dd>
              {formatNumber(stock.confirmedIn)} / {formatNumber(stock.confirmedOut)}
            </dd>
          </div>
          {stock.adjusted !== 0 && (
            <div>
              <dt>누적 조정</dt>
              <dd>
                <AdjustQty value={stock.adjusted} />
              </dd>
            </div>
          )}
        </Stats>
      )}

      <Card>
        <CardHeader
          title="기간별 내역"
          actions={isFetching && !isPending ? <Spinner aria-label="불러오는 중" /> : null}
        />
        <CardBody>
          <Toolbar>
            <ToolbarPresets>
              {PERIOD_PRESETS.map((p) => {
                const presetFrom = monthsAgo(p.months)
                const active = from === presetFrom && to === today
                return (
                  <Button
                    key={p.months}
                    size="sm"
                    variant={active ? 'primary' : 'ghost'}
                    aria-pressed={active}
                    onClick={() => setPeriod({ from: presetFrom, to: today })}
                  >
                    {p.label}
                  </Button>
                )
              })}
            </ToolbarPresets>
            <Label>
              시작일
              <Input type="date" value={from} max={to} onChange={(e) => e.target.value && setPeriod({ from: e.target.value })} />
            </Label>
            <Label>
              종료일
              <Input
                type="date"
                value={to}
                min={from}
                max={today}
                onChange={(e) => e.target.value && setPeriod({ to: e.target.value })}
              />
            </Label>
          </Toolbar>

          {isPending ? (
            <Loading />
          ) : error || !data ? (
            <ErrorState error={error} onRetry={refetch} />
          ) : (
            <>
              <Stats aria-label="기간 합계">
                <div>
                  <dt>기간 시작 재고</dt>
                  <dd>{num(data.startBalance)}</dd>
                </div>
                <div>
                  <dt>기간 입고</dt>
                  <dd>
                    <Qty $in>+{formatNumber(data.inQuantity)}</Qty>
                  </dd>
                </div>
                <div>
                  <dt>기간 출고</dt>
                  <dd>
                    <Qty $in={false}>−{formatNumber(data.outQuantity)}</Qty>
                  </dd>
                </div>
                {data.adjustedQuantity !== 0 && (
                  <div>
                    <dt>기간 조정</dt>
                    <dd>
                      <AdjustQty value={data.adjustedQuantity} />
                    </dd>
                  </div>
                )}
                <div>
                  <dt>기간 끝 재고</dt>
                  <dd>{num(data.endBalance)}</dd>
                </div>
                <div>
                  <dt>기간 입고 금액(총액)</dt>
                  <dd>{formatWon(data.inAmount)}</dd>
                </div>
              </Stats>

              {data.totalCount === 0 ? (
                <EmptyState>이 기간에 입출고가 없습니다.</EmptyState>
              ) : (
                <>
                  <TableWrap>
                    <Table>
                      <caption className="sr-only">
                        {name} 입출고 내역 {from} ~ {to}
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col">반영 일시</th>
                          <th scope="col">구분</th>
                          <th scope="col">문서번호</th>
                          <th scope="col">거래처 / 차량</th>
                          <th scope="col" className="col-wide">서류 일자</th>
                          <th scope="col" className="num">
                            수량
                          </th>
                          <th scope="col" className="num">
                            입고 금액(총액)
                          </th>
                          <th scope="col" className="num">
                            재고
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.movements.map((m, i) => {
                          if (m.direction === null)
                            return (
                              <tr key={`adjust-${m.approvedAt}-${i}`}>
                                <td className="muted nowrap">{formatDateTime(m.approvedAt)}</td>
                                <td>조정</td>
                                <td colSpan={2}>
                                  {m.reason} <span className="muted">· {m.adjustedBy}</span>
                                </td>
                                <td className="col-wide" />
                                <td className="num">
                                  <AdjustQty value={m.quantity} />
                                </td>
                                <td className="num">-</td>
                                <td className="num">
                                  <b>{num(m.balance)}</b>
                                </td>
                              </tr>
                            )
                          const isIn = m.direction === 'IN'
                          const open = () => navigate(`/admin/review/${m.documentId}`)
                          return (
                            <ClickableRow
                              key={`${m.documentId}-${i}`}
                              tabIndex={0}
                              onClick={open}
                              onKeyDown={(e) => e.key === 'Enter' && open()}
                            >
                              <td className="muted nowrap">{formatDateTime(m.approvedAt)}</td>
                              <td>
                                <DirectionLabel direction={m.direction} />
                              </td>
                              <td>
                                <span className="code">{m.docNo}</span>
                                {m.docDate && <span className="narrow-sub">서류 {m.docDate}</span>}
                              </td>
                              <td>{(isIn ? m.vendorName : m.plateNo) ?? '-'}</td>
                              <td className="muted col-wide">{m.docDate ?? '-'}</td>
                              <td className="num">
                                <Qty $in={isIn}>
                                  {isIn ? '+' : '−'}
                                  {formatNumber(m.quantity)}
                                </Qty>
                              </td>
                              <td className="num">{m.amount != null ? formatWon(m.amount) : '-'}</td>
                              <td className="num">
                                <b>{num(m.balance)}</b>
                              </td>
                            </ClickableRow>
                          )
                        })}
                      </tbody>
                    </Table>
                  </TableWrap>
                  <Pager aria-label="페이지">
                    <span>
                      {formatNumber(data.totalCount)}건 중 {formatNumber(first)}–{formatNumber(last)}
                    </span>
                    <Button size="sm" variant="ghost" disabled={data.page <= 0} onClick={() => setPage(data.page - 1)}>
                      <Icon name="chevronLeft" size={16} /> 이전
                    </Button>
                    <span>
                      {data.page + 1} / {lastPage + 1}
                    </span>
                    <Button size="sm" variant="ghost" disabled={data.page >= lastPage} onClick={() => setPage(data.page + 1)}>
                      다음 <Icon name="chevronRight" size={16} />
                    </Button>
                  </Pager>
                </>
              )}
            </>
          )}
        </CardBody>
      </Card>
    </>
  )
}
