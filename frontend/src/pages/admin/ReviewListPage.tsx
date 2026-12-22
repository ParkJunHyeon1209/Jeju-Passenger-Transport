import styled from '@emotion/styled'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useDocumentsQuery } from '@/api/queries'
import { Badge, DirectionLabel, DocStatusBadge, ReadStatusBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, PageHeader } from '@/components/ui/Card'
import { Input, Toolbar } from '@/components/ui/Field'
import { FilterChips } from '@/components/ui/FilterChips'
import { Icon } from '@/components/ui/Icon'
import { EmptyState, ErrorState, Loading } from '@/components/ui/States'
import { ClickableRow, Table, TableWrap } from '@/components/ui/Table'
import { Tabs } from '@/components/ui/Tabs'
import { formatDateTime } from '@/lib/format'
import type { DocStatus, DocumentSummary } from '@/types/domain'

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

const NewBanner = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  padding: 10px;
  border: 1px solid ${({ theme }) => theme.status.info.border};
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.status.info.bg};
  color: ${({ theme }) => theme.status.info.fg};
  ${({ theme }) => theme.typography.bodyStrong}
  margin-bottom: 12px;
`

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

/** 입고·출고 칩 앞 색 점. 차트·목록의 입고·출고 표시와 같은 색 */
const Dot = styled.span<{ $direction: 'IN' | 'OUT' }>`
  width: 8px;
  height: 8px;
  border-radius: 2px;
  background: ${({ theme, $direction }) => ($direction === 'IN' ? theme.chart.in : theme.chart.out)};
`

function matches(doc: DocumentSummary, keyword: string) {
  if (!keyword) return true
  const k = keyword.trim().toLowerCase()
  return [doc.docNo, doc.vendorName, doc.plateNo, doc.registeredBy, doc.docType].some((v) => v?.toLowerCase().includes(k))
}

/** A-01 검토 목록. 15초마다 새 문서를 확인하지만, 보고 있는 목록은 배너를 눌러야 바뀜(R-22) */
export function ReviewListPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const filter = (FILTERS.includes(params.get('status') as Filter) ? params.get('status') : 'REVIEW_PENDING') as Filter
  const { data, isPending, error, refetch } = useDocumentsQuery(filter)
  const pendingDocs = useDocumentsQuery('REVIEW_PENDING').data
  const pendingCount = pendingDocs?.length
  const blockedCount = pendingDocs?.filter((d) => !d.canApprove).length ?? 0
  const [keyword, setKeyword] = useState('')
  const [direction, setDirection] = useState<'ALL' | 'IN' | 'OUT'>('ALL')
  const [shownIds, setShownIds] = useState<Set<number> | null>(null)
  const [shownFor, setShownFor] = useState<Filter>(filter)

  // 탭이 바뀌면 처음부터 다시 보여 줌
  if (shownFor !== filter) {
    setShownFor(filter)
    setShownIds(null)
  }
  if (data && shownIds === null) setShownIds(new Set(data.map((d) => d.id)))

  const newCount = data && shownIds ? data.filter((d) => !shownIds.has(d.id)).length : 0

  const rows = useMemo(
    () =>
      (data ?? [])
        .filter((d) => !shownIds || shownIds.has(d.id))
        .filter((d) => direction === 'ALL' || d.direction === direction)
        .filter((d) => matches(d, keyword)),
    [data, shownIds, direction, keyword],
  )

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
            <FilterChips
              value={direction}
              onChange={setDirection}
              aria-label="구분"
              options={[
                { value: 'ALL', label: '전체' },
                { value: 'IN', label: '입고', mark: <Dot $direction="IN" /> },
                { value: 'OUT', label: '출고', mark: <Dot $direction="OUT" /> },
              ]}
            />
            <Grow />
            <Button icon="refresh" onClick={() => refetch()}>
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

          {newCount > 0 && (
            <NewBanner type="button" onClick={() => setShownIds(new Set(data!.map((d) => d.id)))} aria-live="polite">
              <Icon name="bell" size={16} />새 문서 {newCount}건이 들어왔습니다. 눌러서 목록에 반영
            </NewBanner>
          )}

          {isPending ? (
            <Loading />
          ) : error ? (
            <ErrorState error={error} onRetry={refetch} />
          ) : rows.length === 0 ? (
            <EmptyState>{filter === 'REVIEW_PENDING' ? '검토할 문서가 없습니다.' : '해당하는 문서가 없습니다.'}</EmptyState>
          ) : (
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
          )}
        </div>
      </Card>
    </>
  )
}
