import styled from '@emotion/styled'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useDocumentPageQuery, useDocumentsQuery } from '@/api/queries'
import { DirectionFilter } from '@/components/domain/DirectionFilter'
import { Badge, DirectionLabel, DocStatusBadge, ReadStatusBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, PageHeader } from '@/components/ui/Card'
import { Input, Toolbar } from '@/components/ui/Field'
import { PagedArea } from '@/components/ui/Pagination'
import { EmptyState, ErrorState, Loading } from '@/components/ui/States'
import { ClickableRow, Table, TableWrap } from '@/components/ui/Table'
import { Tabs } from '@/components/ui/Tabs'
import { toast } from '@/components/ui/Toast'
import { formatDateTime } from '@/lib/format'
import { lastPageOf } from '@/lib/pagination'
import type { DocStatus } from '@/types/domain'

/** 탭: 관리팀이 보는 상태만. 정비원 확인 대기·정비원 취소 문서는 ‘전체’에서 볼 수 있음 */
type Filter = Extract<DocStatus, 'REVIEW_PENDING' | 'CONFIRMED' | 'REJECTED'> | 'ALL'

const FILTERS: Filter[] = ['REVIEW_PENDING', 'CONFIRMED', 'REJECTED', 'ALL']
const FILTER_LABEL: Record<Filter, string> = {
  REVIEW_PENDING: '검토 대기',
  CONFIRMED: '확정',
  REJECTED: '반려',
  ALL: '전체',
}

/** ‘확인 N’ 글자색: 기본 빨강(#d11a1a)보다 밝게. 흰 바탕 대비 4.72:1로 본문 기준(4.5:1)은 지킴 */
const ISSUE_RED = '#e02424'

const Who = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;

  small {
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

const Summary = styled.p`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 12px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};

  b {
    color: ${({ theme }) => theme.colors.text};
  }

  b.alert {
    color: ${ISSUE_RED};
  }
`

/** 검토 열: 확인할 것이 있을 때만 빨간 글자. 문제없으면 ‘-’ */
const IssueText = styled.span`
  font-weight: 700;
  color: ${ISSUE_RED};
  white-space: nowrap;
`

const Sep = styled.span`
  margin: 0 4px;
  color: ${({ theme }) => theme.colors.borderStrong};
`

const Grow = styled.div`
  flex: 1;
`

/** 검색칸은 고정 폭. 남는 자리는 새로고침 버튼을 오른쪽으로 미는 데 씀 */
const SearchBox = styled.div`
  flex: 0 1 480px;
  min-width: 240px;

  ${({ theme }) => theme.breakpoints.tablet} {
    flex: 1 1 100%;
  }
`

/** 검색어를 다 칠 때까지 기다리는 시간(ms) */
const SEARCH_DELAY = 300

/** A-01 검토 목록. 15초마다 목록을 갱신하고, 검토 대기에 새 문서가 들어왔으면 토스트로 알림(R-22) */
export function ReviewListPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const filter = (FILTERS.includes(params.get('status') as Filter) ? params.get('status') : 'REVIEW_PENDING') as Filter
  const pending = useDocumentsQuery('REVIEW_PENDING')
  const pendingDocs = pending.data
  const pendingCount = pendingDocs?.length
  const blockedCount = pendingDocs?.filter((d) => !d.canApprove).length ?? 0
  const [keyword, setKeyword] = useState('')
  const [direction, setDirection] = useState<'ALL' | 'IN' | 'OUT'>('ALL')
  // 글자를 칠 때마다 서버에 묻지 않게 잠깐 기다림
  const [search, setSearch] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setSearch(keyword.trim()), SEARCH_DELAY)
    return () => clearTimeout(timer)
  }, [keyword])

  /** 상태·구분·검색어가 바뀌면 첫 쪽으로 */
  const listKey = `${filter}|${direction}|${search}`
  const [at, setAt] = useState({ key: listKey, page: 0 })
  const page = at.key === listKey ? at.page : 0
  const { data, isPending, isPlaceholderData, error, refetch } = useDocumentPageQuery({
    status: filter,
    direction,
    keyword: search,
    page,
  })

  // 직전 조회에 없던 검토 대기 문서가 있으면 알림. 처음 받은 목록은 알리지 않음
  const knownIds = useRef<Set<number> | null>(null)
  useEffect(() => {
    if (!pendingDocs) return
    const known = knownIds.current
    knownIds.current = new Set(pendingDocs.map((d) => d.id))
    const newCount = known ? pendingDocs.filter((d) => !known.has(d.id)).length : 0
    if (newCount > 0) toast(`새 문서 ${newCount}건이 들어왔습니다.`, 'info')
  }, [pendingDocs])

  // 쪽을 보는 동안 문서가 처리되어 지금 쪽이 없어졌으면 마지막 쪽으로
  const lastPage = data ? lastPageOf(data.totalCount, data.size) : 0
  if (data && !isPlaceholderData && page > lastPage) setAt({ key: listKey, page: lastPage })

  const rows = data?.entries ?? []
  /** 목록과 함께 검토 대기 건수도 새로 받음(새 문서 알림이 여기서 나옴) */
  const refreshAll = () => Promise.all([refetch(), pending.refetch()])

  return (
    <>
      <PageHeader
        title="문서 검토"
      />

      <Tabs
        label="문서 상태"
        value={filter}
        onChange={(value) => setParams(value === 'REVIEW_PENDING' ? {} : { status: value })}
        items={FILTERS.map((f) => ({
          value: f,
          label: FILTER_LABEL[f],
          count: f === 'REVIEW_PENDING' ? pendingCount : undefined,
          alert: f === 'REVIEW_PENDING',
        }))}
      />

      <Card style={{ marginTop: 16 }}>
        <div style={{ padding: 16 }}>
          <Toolbar>
            <SearchBox>
              <Input
                type="search"
                placeholder="문서번호·거래처·차량번호·등록자 검색"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                aria-label="문서 검색"
              />
            </SearchBox>
            <DirectionFilter value={direction} onChange={setDirection} />
            <Grow />
            <Button icon="refresh" onClick={refreshAll}>
              새로고침
            </Button>
          </Toolbar>

          {filter === 'REVIEW_PENDING' && pendingDocs && pendingDocs.length > 0 && (
            <Summary aria-label="검토 대기 내역">
              검토 대기 <b>{pendingDocs.length}건</b>
              <Sep aria-hidden="true">·</Sep>
              확인 필요 <b className="alert">{blockedCount}건</b>
              <Sep aria-hidden="true">·</Sep>
              승인 가능 <b>{pendingDocs.length - blockedCount}건</b>
            </Summary>
          )}

          {isPending ? (
            <Loading />
          ) : error ? (
            <ErrorState error={error} onRetry={refetch} />
          ) : rows.length === 0 ? (
            <EmptyState>{filter === 'REVIEW_PENDING' ? '검토할 문서가 없습니다.' : '해당하는 문서가 없습니다.'}</EmptyState>
          ) : (
            <PagedArea
              page={data.page}
              total={data.totalCount}
              size={data.size}
              onChange={(p) => setAt({ key: listKey, page: p })}
            >
              <TableWrap>
                <Table>
                  <caption className="sr-only">{FILTER_LABEL[filter]} 문서 목록</caption>
                  <thead>
                    <tr>
                      <th scope="col">문서번호</th>
                      <th scope="col">구분</th>
                      <th scope="col" className="col-wide">서류</th>
                      <th scope="col">거래처 / 차량</th>
                      <th scope="col" className="col-wide">등록자</th>
                      <th scope="col">등록 시각</th>
                      <th scope="col" className="num col-wide">
                        줄
                      </th>
                      <th scope="col">상태</th>
                      <th scope="col">검토</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((d) => (
                      <ClickableRow
                        key={d.id}
                        tabIndex={0}
                        onClick={() => navigate(`/admin/review/${d.id}`)}
                        onKeyDown={(e) => e.key === 'Enter' && navigate(`/admin/review/${d.id}`)}
                      >
                        <td>
                          <span className="code">{d.docNo}</span>
                          <span className="narrow-sub">
                            {d.docType} · {d.itemCount}줄
                          </span>
                        </td>
                        <td>
                          <DirectionLabel direction={d.direction} />
                        </td>
                        <td className="col-wide">{d.docType}</td>
                        <td>
                          <Who>
                            {d.direction === 'IN' ? (d.vendorName ?? '거래처 미확인') : (d.plateNo ?? '차량 미확인')}
                            {d.direction === 'OUT' && d.vehicleLabel && <small>{d.vehicleLabel}</small>}
                          </Who>
                        </td>
                        <td className="col-wide">{d.registeredBy}</td>
                        <td className="muted nowrap">
                          {formatDateTime(d.registeredAt)}
                          <span className="narrow-sub">{d.registeredBy}</span>
                        </td>
                        <td className="num col-wide">{d.itemCount}</td>
                        <td>
                          {/* 상태 탭 하나를 보고 있으면 문서 상태는 탭과 같으므로 숨기고, 판독 중·실패 같은 예외만 표시 */}
                          {d.readStatus !== 'DONE' ? (
                            <ReadStatusBadge status={d.readStatus} />
                          ) : (
                            filter === 'ALL' && <DocStatusBadge status={d.status} />
                          )}
                          {d.autoForwarded && (
                            <>
                              {' '}
                              <Badge tone="notice">
                                정비원 미확인
                              </Badge>
                            </>
                          )}
                        </td>
                        <td>
                          {d.status === 'REVIEW_PENDING' &&
                            (d.canApprove ? (
                              <span className="muted">
                                <span aria-hidden="true">-</span>
                                <span className="sr-only">확인할 것 없음</span>
                              </span>
                            ) : (
                              <IssueText>확인 {Math.max(d.issueCount, 1)}</IssueText>
                            ))}
                        </td>
                      </ClickableRow>
                    ))}
                  </tbody>
                </Table>
              </TableWrap>
            </PagedArea>
          )}
        </div>
      </Card>
    </>
  )
}
