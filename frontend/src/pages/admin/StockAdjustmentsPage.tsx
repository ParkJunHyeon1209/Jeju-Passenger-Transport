import styled from '@emotion/styled'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { useStockAdjustmentsQuery } from '@/api/queries'
import { AdjustQty } from '@/components/domain/Move'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, PageHeader } from '@/components/ui/Card'
import { Input, Label, Toolbar, ToolbarPresets } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { EmptyState, ErrorState, Loading, Spinner } from '@/components/ui/States'
import { ClickableRow, Table, TableWrap } from '@/components/ui/Table'
import { formatDateTime, formatNumber, toYmd } from '@/lib/format'
import { monthsAgo, PERIOD_PRESETS } from '@/lib/period'

const Back = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-bottom: 12px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};
`

const Search = styled.div`
  margin-bottom: 12px;
`

const Count = styled.p`
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 8px;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textBody};
`

const Reason = styled.td`
  min-width: 160px;
  overflow-wrap: anywhere;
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

const PAGE_SIZE = 50
/** 글자를 칠 때마다 서버에 묻지 않게 기다리는 시간(ms) */
const SEARCH_DELAY = 300

const SEARCH_LABEL = '코드·품명·사유·수정한 사람 검색'

/**
 * 재고 수정 이력(재고 현황 > 수정 이력). 서버 관리자가 재고 수량을 고친 기록을 품목 구분 없이 최근 것부터 모아 봄.
 * 전·후 재고는 고칠 때 서버에 남긴 값. 기간·검색어·페이지는 주소에 남겨 새로고침·공유해도 유지. 줄을 누르면 그 품목의 입출고 내역으로 감
 */
export function StockAdjustmentsPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  // 화면을 연 날 기준(다시 그릴 때마다 바뀌지 않게)
  const [today] = useState(() => toYmd(new Date()))
  const from = params.get('from') ?? monthsAgo(3)
  const to = params.get('to') ?? today
  const q = params.get('q') ?? ''
  const page = Math.max(0, Number(params.get('page')) || 0)
  const [keyword, setKeyword] = useState(q)
  const { data, isPending, isFetching, error, refetch } = useStockAdjustmentsQuery({
    from,
    to,
    keyword: q,
    page,
    size: PAGE_SIZE,
  })

  /** 기간·검색어를 바꾸면 첫 페이지로 */
  const setPeriod = (next: { from?: string; to?: string }) =>
    setParams({ from: next.from ?? from, to: next.to ?? to, ...(q && { q }) }, { replace: true })
  const setPage = (p: number) => setParams({ from, to, ...(q && { q }), ...(p > 0 && { page: String(p) }) })

  useEffect(() => {
    const next = keyword.trim()
    if (next === q) return
    const timer = setTimeout(() => setParams({ from, to, ...(next && { q: next }) }, { replace: true }), SEARCH_DELAY)
    return () => clearTimeout(timer)
  }, [keyword, q, from, to, setParams])

  const rows = data?.entries ?? []
  const lastPage = data ? Math.max(0, Math.ceil(data.totalCount / data.size) - 1) : 0

  return (
    <>
      <Back to="/admin/stock">
        <Icon name="chevronLeft" size={18} />
        재고 현황
      </Back>
      <PageHeader title="재고 수정 이력" description="재고 수량을 직접 고친 기록을 모든 품목에서 모아 최근 것부터 보여 줍니다." />
      <Card>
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
          <Search>
            <Input
              type="search"
              placeholder={SEARCH_LABEL}
              aria-label={SEARCH_LABEL}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </Search>

          {isPending ? (
            <Loading />
          ) : error || !data ? (
            <ErrorState error={error} onRetry={refetch} />
          ) : rows.length === 0 ? (
            <EmptyState>{q ? '검색 결과가 없습니다.' : '이 기간에 재고를 수정한 기록이 없습니다.'}</EmptyState>
          ) : (
            <>
              <Count aria-live="polite">
                총 {formatNumber(data.totalCount)}건
                {isFetching && <Spinner aria-label="불러오는 중" />}
              </Count>
              <TableWrap>
                <Table>
                  <caption className="sr-only">
                    재고 수정 이력 {from} ~ {to}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">수정 일시</th>
                      <th scope="col">품명 / 표준코드</th>
                      <th scope="col" className="num">
                        수정 전
                      </th>
                      <th scope="col" className="num">
                        수정 후
                      </th>
                      <th scope="col" className="num">
                        차이
                      </th>
                      <th scope="col">사유</th>
                      <th scope="col" className="col-wide">수정한 사람</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((a) => {
                      const open = () =>
                        navigate(`/admin/stock/${a.partId}?from=${from}&to=${to}`, {
                          state: { from: `${location.pathname}${location.search}`, label: '재고 수정 이력' },
                        })
                      return (
                        <ClickableRow
                          key={a.id}
                          tabIndex={0}
                          onClick={open}
                          onKeyDown={(e) => e.key === 'Enter' && open()}
                        >
                          <td className="muted nowrap">
                            {formatDateTime(a.adjustedAt)}
                            <span className="narrow-sub">{a.adjustedBy}</span>
                          </td>
                          <td>
                            <b>{a.partName}</b>
                            <div className="code muted">{a.partCode}</div>
                          </td>
                          <td className="num">{a.before == null ? '-' : formatNumber(a.before)}</td>
                          <td className="num">
                            <b>{a.after == null ? '-' : formatNumber(a.after)}</b> {a.after != null && a.unit}
                          </td>
                          <td className="num">
                            <AdjustQty value={a.quantity} />
                          </td>
                          <Reason>{a.reason}</Reason>
                          <td className="nowrap col-wide">{a.adjustedBy}</td>
                        </ClickableRow>
                      )
                    })}
                  </tbody>
                </Table>
              </TableWrap>
              {lastPage > 0 && (
                <Pager aria-label="페이지">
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
              )}
            </>
          )}
        </CardBody>
      </Card>
    </>
  )
}
