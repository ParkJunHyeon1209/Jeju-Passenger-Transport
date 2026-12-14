import { useTheme } from '@emotion/react'
import styled from '@emotion/styled'
import { useDashboardQuery } from '@/api/queries'
import { HBarChart } from '@/components/charts/HBarChart'
import { ClosingGrid } from '@/components/domain/ClosingGrid'
import { StatCard } from '@/components/domain/StatCard'
import { StockTable } from '@/components/domain/StockTable'
import { Badge } from '@/components/ui/Badge'
import { Button, LinkButton } from '@/components/ui/Button'
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/Card'
import { Icon } from '@/components/ui/Icon'
import { ErrorState, Loading } from '@/components/ui/States'
import { formatTime } from '@/lib/format'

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

const Charts = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.7fr);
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

  if (isPending) return <Loading />
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />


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
              rowHeight={44}
            />
          </CardBody>
        </Card>

        <Card aria-labelledby="closing-title">
          <CardHeader
            id="closing-title"
            title="정비원별 최근 7일 마감 현황"
            description="빨간 칸은 기한이 지났는데 마감하지 않은 근무조입니다."
            actions={
              <LinkButton to="/admin/mechanics" size="sm" variant="ghost">
                자세히 보기
              </LinkButton>
            }
          />
          <CardBody>
            <ClosingGrid rows={data.mechanicClosings} compact />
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
