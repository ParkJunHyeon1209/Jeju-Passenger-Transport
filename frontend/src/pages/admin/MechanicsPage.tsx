import styled from '@emotion/styled'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useMechanicClosingsQuery, useMechanicDocumentsQuery, useUsersQuery } from '@/api/queries'
import { ClosingGrid } from '@/components/domain/ClosingGrid'
import { DirectionFilter } from '@/components/domain/DirectionFilter'
import { PeriodToolbar } from '@/components/domain/PeriodToolbar'
import { DirectionLabel, DocStatusBadge } from '@/components/ui/Badge'
import { Icon } from '@/components/ui/Icon'
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/Card'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState, ErrorState, Loading } from '@/components/ui/States'
import { ClickableRow, Table, TableWrap } from '@/components/ui/Table'
import { Tabs } from '@/components/ui/Tabs'
import { closingState } from '@/lib/closing'
import { formatDateTime, formatNumber, formatWon, toYmd } from '@/lib/format'
import { monthsAgo } from '@/lib/period'
import { SHIFT_LABEL, type Direction, type DocumentSummary, type MechanicClosingRow } from '@/types/domain'

type Tab = 'closing' | 'documents'

/** 등록일 기간(YYYY-MM-DD, 양 끝 포함) */
interface Period {
  from: string
  to: string
}

const isYmd = (value: string | null): value is string => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '')

const Rate = styled.div<{ $value: number }>`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;

  i {
    position: relative;
    width: 64px;
    height: 6px;
    border-radius: 3px;
    background: ${({ theme }) => theme.colors.border};
    overflow: hidden;

    /* 좁은 화면은 막대 없이 숫자만 */
    ${({ theme }) => theme.breakpoints.tablet} {
      display: none;
    }
  }

  i::after {
    content: '';
    position: absolute;
    inset: 0 auto 0 0;
    width: ${({ $value }) => $value}%;
    background: ${({ theme, $value }) => ($value < 100 ? theme.status.warning.solid : theme.status.success.solid)};
  }
`

/** 표 안 숫자: 0보다 클 때만 굵은 색 글자(배지 대신, 줄 높이·정렬 유지) */
const Count = styled.b<{ $tone: 'danger' | 'warning' | 'info' }>`
  font-weight: 700;
  color: ${({ theme, $tone }) => theme.status[$tone].fg};
`

const Filters = styled.div`
  margin-bottom: 12px;
`

const SummaryLine = styled.p`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin: 0 0 12px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};

  b {
    color: ${({ theme }) => theme.colors.text};
  }
`

const NameLink = styled(Link)`
  color: inherit;
  font-weight: 700;

  &:hover {
    text-decoration: underline;
  }
`

/** 근무조 마감 결과를 정비원별로 셈 */
function summarize(row: MechanicClosingRow) {
  const count = { done: 0, noUse: 0, dayOff: 0, admin: 0, missing: 0, out: 0 }
  for (const d of row.days) {
    count.out += d.outCount
    if (d.result === 'REGISTERED_ALL') count.done++
    else if (d.result === 'NO_USAGE') count.noUse++
    else if (d.result === 'DAY_OFF') count.dayOff++
    else if (d.result === 'ADMIN_CONFIRMED') count.admin++
    else if (closingState(d).tone === 'missing') count.missing++
  }
  // 마감해야 했던 근무조: 휴무·마감 전·확인 대상 아닌 날 제외
  const due = count.done + count.noUse + count.admin + count.missing
  const rate = due === 0 ? 100 : Math.round(((due - count.missing) / due) * 100)
  return { ...count, due, rate }
}

/** 정비원별 현황: 근무조 마감 현황과 정비원이 등록한 입출고 문서 기록 */
export function MechanicsPage() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'documents' ? 'documents' : 'closing'
  // 화면을 연 날 기준(다시 그릴 때마다 바뀌지 않게)
  const [today] = useState(() => toYmd(new Date()))
  const fromParam = params.get('from')
  const toParam = params.get('to')
  const period: Period = {
    from: isYmd(fromParam) ? fromParam : monthsAgo(1),
    to: isYmd(toParam) ? toParam : today,
  }

  const update = (next: Record<string, string | null>) => {
    const merged = new URLSearchParams(params)
    for (const [k, v] of Object.entries(next)) {
      if (v === null) merged.delete(k)
      else merged.set(k, v)
    }
    setParams(merged, { replace: true })
  }

  return (
    <>
      <PageHeader title="정비원별 현황" />

      <Tabs
        label="정비원별 현황 보기"
        value={tab}
        onChange={(v) => update({ tab: v === 'closing' ? null : v })}
        items={[
          { value: 'closing', label: '마감 현황' },
          { value: 'documents', label: '정비원별 기록' },
        ]}
      />

      <div style={{ marginTop: 16 }}>
        {tab === 'closing' ? (
          <ClosingTab />
        ) : (
          <DocumentsTab
            mechanicId={Number(params.get('mechanic')) || null}
            direction={(['IN', 'OUT'].includes(params.get('direction') ?? '') ? params.get('direction') : 'ALL') as Direction | 'ALL'}
            period={period}
            today={today}
            onChange={update}
          />
        )}
      </div>
    </>
  )
}

/* ---------- 마감 현황 ---------- */

/** 최근 7일(오늘 포함). 백엔드 대시보드의 정비원별 마감 현황(week)을 씀 */
function ClosingTab() {
  const { data, isPending, error, refetch } = useMechanicClosingsQuery()
  const recordsLink = (id: number) => `/admin/mechanics?tab=documents&mechanic=${id}`

  return (
    <>
      {isPending ? (
        <Loading />
      ) : error || !data ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <>
          <Card style={{ marginBottom: 16 }}>
            <CardHeader
              title="정비원별 마감 요약 · 최근 7일"
            />
            <CardBody>
              <Paginated items={data}>
                {(rows) => (
                  <TableWrap>
                    <Table>
                      <caption className="sr-only">정비원별 마감 요약</caption>
                      <thead>
                        <tr>
                          <th scope="col">정비원</th>
                          <th scope="col" className="col-wide">근무조</th>
                          <th scope="col" className="num">
                            등록 완료
                          </th>
                          <th scope="col" className="num">
                            사용 없음
                          </th>
                          <th scope="col" className="num">
                            관리팀 처리
                          </th>
                          <th scope="col" className="num">
                            휴무
                          </th>
                          <th scope="col" className="num">
                            미확인
                          </th>
                          <th scope="col" className="num">
                            마감률
                          </th>
                          <th scope="col" className="num">
                            출고 등록
                          </th>
                          <th scope="col" className="col-wide" />
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row) => {
                          const s = summarize(row)
                          return (
                            <tr key={row.mechanicId}>
                              <th scope="row" style={{ textAlign: 'left' }}>
                                {row.mechanic}
                                <span className="narrow-sub">
                                  {SHIFT_LABEL[row.shiftType]} · <NameLink to={recordsLink(row.mechanicId)}>기록 보기</NameLink>
                                </span>
                              </th>
                              <td className="col-wide">{SHIFT_LABEL[row.shiftType]}</td>
                              <td className="num">{s.done}</td>
                              <td className="num">{s.noUse}</td>
                              <td className="num">{s.admin}</td>
                              <td className="num muted">{s.dayOff}</td>
                              <td className="num">
                                {s.missing > 0 ? (
                                  <Count $tone="danger">{s.missing}</Count>
                                ) : (
                                  <span className="muted">0</span>
                                )}
                              </td>
                              <td className="num">
                                <Rate $value={s.rate}>
                                  <i aria-hidden />
                                  <b>{s.rate}%</b>
                                </Rate>
                              </td>
                              <td className="num">{formatNumber(s.out)}건</td>
                              <td className="num col-wide">
                                <NameLink to={recordsLink(row.mechanicId)}>기록 보기</NameLink>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </Table>
                  </TableWrap>
                )}
              </Paginated>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="날짜별 마감 현황"
            />
            <CardBody>
              <ClosingGrid
                rows={data}
                compact
                renderName={(row) => <NameLink to={recordsLink(row.mechanicId)}>{row.mechanic}</NameLink>}
              />
            </CardBody>
          </Card>
        </>
      )}
    </>
  )
}

/* ---------- 입출고 기록: 정비원 목록 → 정비원별 결과 ---------- */

const Back = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-bottom: 12px;
  padding: 0;
  border: none;
  background: none;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text};
  }
`

const MechanicHead = styled.div`
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 16px;

  h2 {
    margin: 0;
    ${({ theme }) => theme.typography.sectionTitle}
  }
`

function countDocs(list: DocumentSummary[]) {
  return {
    total: list.length,
    in: list.filter((d) => d.direction === 'IN').length,
    out: list.filter((d) => d.direction === 'OUT').length,
    mechanicPending: list.filter((d) => d.status === 'MECHANIC_PENDING').length,
    reviewPending: list.filter((d) => d.status === 'REVIEW_PENDING').length,
    confirmed: list.filter((d) => d.status === 'CONFIRMED').length,
    rejected: list.filter((d) => d.status === 'REJECTED').length,
    canceled: list.filter((d) => d.status === 'MECHANIC_CANCELLED').length,
    last: list[0]?.registeredAt ?? null,
  }
}

interface DocumentsTabProps {
  mechanicId: number | null
  direction: Direction | 'ALL'
  period: Period
  today: string
  onChange: (next: Record<string, string | null>) => void
}

function DocumentsTab(props: DocumentsTabProps) {
  return props.mechanicId ? <MechanicRecords {...props} mechanicId={props.mechanicId} /> : <MechanicList {...props} />
}

/** 정비원 목록. 줄을 누르면 그 정비원의 결과로 이동 */
function MechanicList({ period, today, onChange }: DocumentsTabProps) {
  const users = useUsersQuery()
  const mechanics = useMemo(() => (users.data ?? []).filter((u) => u.role === 'MECHANIC'), [users.data])
  const { data, isPending, error, refetch } = useMechanicDocumentsQuery(null, 'ALL', period.from, period.to)
  const open = (id: number) => onChange({ mechanic: String(id), direction: null })

  return (
    <>
      <Card>
        <CardHeader title="정비원 목록" />
        <CardBody>
          <PeriodToolbar {...period} today={today} onChange={onChange} />
          {isPending || users.isPending ? (
            <Loading />
          ) : error || !data ? (
            <ErrorState error={error} onRetry={refetch} />
          ) : (
            <Paginated items={mechanics}>
              {(rows) => (
                <TableWrap>
                  <Table>
                    <caption className="sr-only">정비원 목록</caption>
                    <thead>
                      <tr>
                        <th scope="col">정비원</th>
                        <th scope="col" className="col-wide">근무조</th>
                        <th scope="col" className="num">
                          등록 문서
                        </th>
                        <th scope="col" className="num col-wide">
                          입고
                        </th>
                        <th scope="col" className="num col-wide">
                          출고
                        </th>
                        <th scope="col" className="num">
                          정비원 확인 대기
                        </th>
                        <th scope="col" className="num">
                          관리팀 검토 대기
                        </th>
                        <th scope="col" className="num">
                          취소
                        </th>
                        <th scope="col">최근 등록</th>
                        <th scope="col" className="col-wide" />
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((m) => {
                        const c = countDocs(data.filter((d) => d.registeredBy === m.name))
                        return (
                          <ClickableRow
                            key={m.id}
                            tabIndex={0}
                            onClick={() => open(m.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') open(m.id)
                            }}
                          >
                            <td>
                              <b>{m.name}</b>
                              {m.shiftType && <span className="narrow-sub">{SHIFT_LABEL[m.shiftType]}</span>}
                            </td>
                            <td className="col-wide">{m.shiftType ? SHIFT_LABEL[m.shiftType] : '-'}</td>
                            <td className="num">
                              <b>{c.total}건</b>
                              <span className="narrow-sub">
                                입고 {c.in} · 출고 {c.out}
                              </span>
                            </td>
                            <td className="num col-wide">{c.in}</td>
                            <td className="num col-wide">{c.out}</td>
                            <td className="num">
                              {c.mechanicPending > 0 ? <Count $tone="warning">{c.mechanicPending}</Count> : <span className="muted">0</span>}
                            </td>
                            <td className="num">
                              {c.reviewPending > 0 ? <Count $tone="info">{c.reviewPending}</Count> : <span className="muted">0</span>}
                            </td>
                            <td className="num muted">{c.canceled}</td>
                            <td className="muted nowrap">{c.last ? formatDateTime(c.last) : '-'}</td>
                            <td className="num col-wide">
                              <Icon name="chevronRight" size={16} />
                            </td>
                          </ClickableRow>
                        )
                      })}
                    </tbody>
                  </Table>
                </TableWrap>
              )}
            </Paginated>
          )}
        </CardBody>
      </Card>
    </>
  )
}

/** 한 정비원의 결과: 기간 안 마감 현황과 등록한 입출고 문서 */
function MechanicRecords({ mechanicId, direction, period, today, onChange }: DocumentsTabProps & { mechanicId: number }) {
  const navigate = useNavigate()
  const users = useUsersQuery()
  const mechanic = users.data?.find((u) => u.id === mechanicId)
  const closings = useMechanicClosingsQuery()
  const closingRow = closings.data?.find((r) => r.mechanicId === mechanicId)
  const { data, isPending, error, refetch } = useMechanicDocumentsQuery(mechanicId, direction, period.from, period.to)
  const counts = useMemo(() => countDocs(data ?? []), [data])
  const summary = closingRow ? summarize(closingRow) : null

  return (
    <>
      <Back type="button" onClick={() => onChange({ mechanic: null, direction: null })}>
        <Icon name="chevronLeft" size={18} />
        정비원 목록
      </Back>

      <MechanicHead>
        <h2>{mechanic?.name ?? '정비원'}</h2>
        <span className="muted">{mechanic?.shiftType ? `${SHIFT_LABEL[mechanic.shiftType]} 근무` : ''}</span>
      </MechanicHead>

      <Card style={{ marginBottom: 16 }}>
        <CardHeader
          title="근무조 마감 · 최근 7일"
          description={
            summary
              ? `마감률 ${summary.rate}% · 등록 완료 ${summary.done} · 사용 없음 ${summary.noUse} · 휴무 ${summary.dayOff} · 미확인 ${summary.missing}`
              : undefined
          }
        />
        <CardBody>
          {closings.isPending ? (
            <Loading />
          ) : closings.error || !closingRow ? (
            <ErrorState error={closings.error} onRetry={closings.refetch} />
          ) : (
            <ClosingGrid rows={[closingRow]} countsOnly />
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="등록한 문서" />
        <CardBody>
          <PeriodToolbar {...period} today={today} onChange={onChange} />
          <Filters>
            <DirectionFilter
              value={direction}
              onChange={(value) => onChange({ direction: value === 'ALL' ? null : value })}
            />
          </Filters>
          {isPending ? (
            <Loading />
          ) : error || !data ? (
            <ErrorState error={error} onRetry={refetch} />
          ) : (
            <>
              <SummaryLine>
                <span>
                  전체 <b>{counts.total}건</b>
                </span>
                <span>
                  입고 <b>{counts.in}</b> · 출고 <b>{counts.out}</b>
                </span>
                <span>
                  정비원 확인 대기 <b>{counts.mechanicPending}</b> · 관리팀 검토 대기 <b>{counts.reviewPending}</b> · 승인{' '}
                  <b>{counts.confirmed}</b> · 반려 <b>{counts.rejected}</b> · 정비원 취소 <b>{counts.canceled}</b>
                </span>
              </SummaryLine>
              {data.length === 0 ? (
                <EmptyState icon="file">기간 안에 등록한 문서가 없습니다.</EmptyState>
              ) : (
                <Paginated items={data} resetKey={`${mechanicId}|${direction}|${period.from}|${period.to}`}>
                  {(rows) => (
                    <TableWrap>
                      <Table>
                        <caption className="sr-only">{mechanic?.name} 정비원이 등록한 문서</caption>
                        <thead>
                          <tr>
                            <th scope="col">등록 일시</th>
                            <th scope="col">문서번호</th>
                            <th scope="col">구분</th>
                            <th scope="col" className="col-wide">서류</th>
                            <th scope="col">거래처 / 차량</th>
                            <th scope="col" className="num col-wide">
                              품목
                            </th>
                            <th scope="col" className="num">
                              입고 금액
                            </th>
                            <th scope="col">상태</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((d) => (
                            <ClickableRow
                              key={d.id}
                              tabIndex={0}
                              onClick={() => navigate(`/admin/review/${d.id}`)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') navigate(`/admin/review/${d.id}`)
                              }}
                            >
                              <td className="muted nowrap">{formatDateTime(d.registeredAt)}</td>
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
                              <td>{d.direction === 'IN' ? (d.vendorName ?? '-') : (d.plateNo ?? '-')}</td>
                              <td className="num col-wide">{d.itemCount}</td>
                              <td className="num">{d.direction === 'IN' ? formatWon(d.amount) : '-'}</td>
                              <td>
                                <DocStatusBadge status={d.status} />
                              </td>
                            </ClickableRow>
                          ))}
                        </tbody>
                      </Table>
                    </TableWrap>
                  )}
                </Paginated>
              )}
            </>
          )}
        </CardBody>
      </Card>
    </>
  )
}
