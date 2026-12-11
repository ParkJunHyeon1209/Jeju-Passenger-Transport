import { useTheme } from '@emotion/react'
import styled from '@emotion/styled'
import { useState } from 'react'
import { Link } from 'react-router'
import { useDashboardQuery } from '@/api/queries'
import { GroupedColumnChart } from '@/components/charts/GroupedColumnChart'
import { HBarChart } from '@/components/charts/HBarChart'
import { StatCard } from '@/components/domain/StatCard'
import { StockTable } from '@/components/domain/StockTable'
import { Badge } from '@/components/ui/Badge'
import { Button, LinkButton } from '@/components/ui/Button'
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/Card'
import { Icon } from '@/components/ui/Icon'
import { ErrorState, Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { formatDateLong, formatMonthDay, formatTime, formatWon, toYmd } from '@/lib/format'

const Stats = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
  margin-bottom: 16px;

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: 1fr;
  }
`

const Dot = styled.i<{ $color: string }>`
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 4px;
  border-radius: 2px;
  background: ${({ $color }) => $color};
`

const AlertStrip = styled.div`
  display: flex;
  align-items: center;
  gap: 8px 16px;
  flex-wrap: wrap;
  margin-bottom: 16px;
  padding: 12px 16px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: #fff;
  border: 1px solid ${({ theme }) => theme.colors.border};
  font-size: 14px;

  > strong {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  a {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: ${({ theme }) => theme.colors.text};
  }

  a:hover {
    text-decoration: underline;
  }

  .right {
    margin-left: auto;
    color: ${({ theme }) => theme.colors.textSub};
  }
`

const Charts = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr);
  gap: 16px;
  margin-bottom: 16px;

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: 1fr;
  }
`

const Caveat = styled.p`
  margin: 12px 0 0;
  font-size: 12px;
  color: ${({ theme }) => theme.colors.textMuted};
`

export function DashboardPage() {
  const theme = useTheme()
  const { data, isPending, error, refetch, isFetching, dataUpdatedAt } = useDashboardQuery()
  const [docsAsTable, setDocsAsTable] = useState(false)

  if (isPending) return <Loading />
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />

  const todayYmd = toYmd(new Date())
  const docDays = data.documents7d.map((d) => (d.date === todayYmd ? '오늘' : formatMonthDay(d.date)))
  const docTitles = data.documents7d.map((d) => formatDateLong(d.date))
  const alertTotal = data.alerts.readFailed + data.alerts.vehicleUnknown

  return (
    <>
      <PageHeader
        title="대시보드"
        description={`오늘 현황과 최근 7일 추이 · 30초마다 자동 갱신 (${formatTime(dataUpdatedAt)} 기준)`}
        actions={
          <Button size="sm" icon="refresh" onClick={() => refetch()} disabled={isFetching}>
            새로고침
          </Button>
        }
      />

      <Stats>
        <StatCard
          to="/admin/review?status=ALL"
          label="오늘 등록된 문서"
          value={data.todayRegistered.total}
          unit="건"
          icon="file"
          tone="info"
          sub={
            <>
              <span>
                <Dot $color={theme.chart.in} />
                입고 {data.todayRegistered.in}
              </span>
              <span>
                <Dot $color={theme.chart.out} />
                출고 {data.todayRegistered.out}
              </span>
            </>
          }
        />
        <StatCard
          to="/admin/review"
          label="검토 대기"
          value={data.reviewPending.total}
          unit="건"
          icon="clipboard"
          tone="warning"
          sub={
            data.reviewPending.blocked > 0 ? (
              <Badge tone="danger" icon="alert">
                승인 막힘 {data.reviewPending.blocked}건
              </Badge>
            ) : (
              '모두 승인 가능'
            )
          }
        />
        <StatCard
          to="/admin/stock?status=LOW"
          label="재고 부족"
          value={data.lowStock.total}
          unit="품목"
          icon="package"
          tone="danger"
          sub={
            data.lowStock.negative > 0 ? (
              <Badge tone="danger" icon="minusCircle">
                음수 {data.lowStock.negative}품목
              </Badge>
            ) : (
              '음수 재고 없음'
            )
          }
        />
      </Stats>

      <AlertStrip>
        <strong>
          <Icon name="bell" size={18} />
          누락 경고 {alertTotal}건
        </strong>
        <Link to="/admin/alerts?tab=documents">
          판독 실패 <Badge tone={data.alerts.readFailed ? 'danger' : 'neutral'}>{data.alerts.readFailed}</Badge>
        </Link>
        <Link to="/admin/alerts?tab=documents">
          차량 미확인 <Badge tone={data.alerts.vehicleUnknown ? 'danger' : 'neutral'}>{data.alerts.vehicleUnknown}</Badge>
        </Link>
        <span className="right">
          오늘 승인 {data.todayApproved.count}건 · 입고 금액 {formatWon(data.todayApproved.inAmount)}
        </span>
      </AlertStrip>

      <Charts>
        <Card aria-labelledby="chart-mechanic">
          <CardHeader id="chart-mechanic" title="정비원별 최근 7일 출고 등록 건수" description="오늘 포함 7일 · 취소 문서 제외" />
          <CardBody>
            <HBarChart
              data={data.mechanicOutbound7d.map((m) => ({ label: m.name, value: m.count }))}
              color={theme.chart.out}
              seriesName="출고 등록"
              unit="건"
              ariaLabel="정비원별 최근 7일 출고 등록 건수"
            />
          </CardBody>
        </Card>

        <Card aria-labelledby="chart-docs">
          <CardHeader
            id="chart-docs"
            title="최근 7일 등록 문서 수"
            description="입고·출고별 · 취소 문서 제외"
            actions={
              <Button size="sm" variant="ghost" icon={docsAsTable ? 'chart' : 'list'} onClick={() => setDocsAsTable((v) => !v)}>
                {docsAsTable ? '차트로 보기' : '표로 보기'}
              </Button>
            }
          />
          <CardBody>
            {docsAsTable ? (
              <TableWrap>
                <Table>
                  <caption className="sr-only">최근 7일 등록 문서 수</caption>
                  <thead>
                    <tr>
                      <th scope="col">날짜</th>
                      <th scope="col" className="num">
                        입고
                      </th>
                      <th scope="col" className="num">
                        출고
                      </th>
                      <th scope="col" className="num">
                        합계
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.documents7d.map((d, i) => (
                      <tr key={d.date}>
                        <td>{docTitles[i]}</td>
                        <td className="num">{d.in}</td>
                        <td className="num">{d.out}</td>
                        <td className="num">
                          <b>{d.in + d.out}</b>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableWrap>
            ) : (
              <GroupedColumnChart
                categories={docDays}
                categoryTitles={docTitles}
                unit="건"
                ariaLabel="최근 7일 등록 문서 수"
                series={[
                  { key: 'in', name: '입고', color: theme.chart.in, values: data.documents7d.map((d) => d.in) },
                  { key: 'out', name: '출고', color: theme.chart.out, values: data.documents7d.map((d) => d.out) },
                ]}
              />
            )}
          </CardBody>
        </Card>
      </Charts>

      <Card aria-labelledby="low-stock-title">
        <CardHeader
          id="low-stock-title"
          title="재고 부족 품목"
          description="현재고가 안전재고보다 적은 품목 · 음수 먼저"
          actions={
            <LinkButton to="/admin/stock" size="sm" variant="ghost">
              재고 현황 전체
              <Icon name="chevronRight" size={16} />
            </LinkButton>
          }
        />
        <CardBody>
          <StockTable rows={data.lowStocks} caption="재고 부족 품목" showGap />
          <Caveat>현재고 = 기초재고 + 확정 입고 − 확정 출고. 관리팀이 승인한 문서만 반영됩니다.</Caveat>
        </CardBody>
      </Card>
    </>
  )
}
