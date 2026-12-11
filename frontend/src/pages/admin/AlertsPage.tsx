import styled from '@emotion/styled'
import { useNavigate, useSearchParams } from 'react-router'
import { useAlertsQuery } from '@/api/queries'
import { StockTable } from '@/components/domain/StockTable'
import { Badge, DirectionLabel, DocStatusBadge, ReadStatusBadge } from '@/components/ui/Badge'
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/Card'
import { Icon } from '@/components/ui/Icon'
import { EmptyState, ErrorState, Loading } from '@/components/ui/States'
import { ClickableRow, Table, TableWrap } from '@/components/ui/Table'
import { Tabs } from '@/components/ui/Tabs'
import { formatDateTime, formatMonthDay } from '@/lib/format'
import { SHIFT_LABEL, type ClosingResult } from '@/types/domain'

type Tab = 'documents' | 'stock' | 'grid'
const TABS: Tab[] = ['documents', 'stock', 'grid']

const Cell = styled.td<{ $tone: 'ok' | 'off' | 'missing' | 'admin' }>`
  text-align: center;

  span {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    min-width: 64px;
    padding: 3px 6px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 600;
    background: ${({ theme, $tone }) =>
      $tone === 'missing' ? theme.status.danger.bg : $tone === 'ok' ? theme.status.success.bg : theme.status.neutral.bg};
    color: ${({ theme, $tone }) =>
      $tone === 'missing' ? theme.status.danger.fg : $tone === 'ok' ? theme.status.success.fg : theme.status.neutral.fg};
  }
`

const SHORT: Record<ClosingResult, string> = { DONE: '등록 완료', NO_USE: '사용 없음', DAY_OFF: '휴무', ADMIN_CHECKED: '관리팀' }
const TONE: Record<ClosingResult, 'ok' | 'off' | 'admin'> = { DONE: 'ok', NO_USE: 'ok', DAY_OFF: 'off', ADMIN_CHECKED: 'admin' }

/** A-06 누락 경고 */
export function AlertsPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const tab = (TABS.includes(params.get('tab') as Tab) ? params.get('tab') : 'documents') as Tab
  const { data, isPending, error, refetch } = useAlertsQuery()

  if (isPending) return <Loading />
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />

  return (
    <>
      <PageHeader title="누락 경고" description="빠진 마감, 읽지 못한 문서, 부족한 재고를 한곳에서 확인합니다." />
      <Tabs
        label="경고 종류"
        value={tab}
        onChange={(v) => setParams(v === 'documents' ? {} : { tab: v })}
        items={[
          { value: 'documents', label: '판독 실패·차량 미확인', count: data.attentionDocuments.length, alert: true },
          { value: 'stock', label: '부족·음수 재고', count: data.lowStocks.length, alert: true },
          { value: 'grid', label: '정비원별 마감 현황' },
        ]}
      />

      <Card style={{ marginTop: 16 }}>
        {tab === 'documents' && (
          <>
            <CardHeader title="판독 실패·차량 미확인 문서" description="눌러서 검토 화면에서 고치거나 취소합니다." />
            <CardBody>
              {data.attentionDocuments.length === 0 ? (
                <EmptyState>확인할 문서가 없습니다.</EmptyState>
              ) : (
                <TableWrap>
                  <Table>
                    <caption className="sr-only">확인이 필요한 문서</caption>
                    <thead>
                      <tr>
                        <th scope="col">문서번호</th>
                        <th scope="col">구분</th>
                        <th scope="col">등록자</th>
                        <th scope="col">등록 시각</th>
                        <th scope="col">문제</th>
                        <th scope="col">상태</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.attentionDocuments.map((d) => (
                        <ClickableRow key={d.id} tabIndex={0} onClick={() => navigate(`/admin/review/${d.id}`)}>
                          <td className="code">{d.docNo}</td>
                          <td>
                            <DirectionLabel direction={d.direction} />
                          </td>
                          <td>{d.registeredBy}</td>
                          <td className="muted">{formatDateTime(d.registeredAt)}</td>
                          <td>
                            {d.readStatus === 'FAILED' ? (
                              <ReadStatusBadge status={d.readStatus} />
                            ) : (
                              <Badge tone="danger" icon="bus">
                                차량 미확인 {d.plateNo}
                              </Badge>
                            )}
                          </td>
                          <td>
                            <DocStatusBadge status={d.status} />
                          </td>
                        </ClickableRow>
                      ))}
                    </tbody>
                  </Table>
                </TableWrap>
              )}
            </CardBody>
          </>
        )}

        {tab === 'stock' && (
          <>
            <CardHeader title="부족·음수 재고" description="음수는 출고가 입고보다 먼저 승인됐거나 입고 등록이 빠진 경우입니다." />
            <CardBody>
              <StockTable rows={data.lowStocks} caption="부족·음수 재고" showGap />
            </CardBody>
          </>
        )}

        {tab === 'grid' && (
          <>
            <CardHeader title="정비원별 최근 7일 마감 현황" description="빨간 칸은 기한이 지났는데 마감하지 않은 근무조입니다." />
            <CardBody>
              <TableWrap>
                <Table>
                  <caption className="sr-only">정비원별 최근 7일 마감</caption>
                  <thead>
                    <tr>
                      <th scope="col">정비원</th>
                      {data.mechanicClosings[0]?.days.map((d) => (
                        <th key={d.date} scope="col" className="center">
                          {formatMonthDay(d.date)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.mechanicClosings.map((m) => (
                      <tr key={m.mechanic}>
                        <th scope="row" style={{ textAlign: 'left' }}>
                          {m.mechanic} <small className="muted">{SHIFT_LABEL[m.shiftType]}</small>
                        </th>
                        {m.days.map((d) => (
                          <Cell key={d.date} $tone={d.result ? TONE[d.result] : 'missing'}>
                            <span>
                              {d.result ? (
                                <>
                                  <Icon name={d.result === 'DAY_OFF' ? 'minusCircle' : 'check'} size={12} />
                                  {SHORT[d.result]}
                                </>
                              ) : (
                                <>
                                  <Icon name="alertCircle" size={12} />
                                  미확인
                                </>
                              )}
                            </span>
                          </Cell>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableWrap>
            </CardBody>
          </>
        )}
      </Card>

    </>
  )
}
