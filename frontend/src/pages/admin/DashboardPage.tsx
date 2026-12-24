import { useTheme } from "@emotion/react";
import styled from "@emotion/styled";
import { Link } from "react-router";
import {
  useCheckReasonsQuery,
  useDashboardQuery,
  useSettlementQuery,
} from "@/api/queries";
import { DonutChart, type DonutSlice } from "@/components/charts/DonutChart";
import { ClosingGrid } from "@/components/domain/ClosingGrid";
import { StockTable } from "@/components/domain/StockTable";
import { LinkButton } from "@/components/ui/Button";
import {
  Card,
  CardBody,
  CardHeader,
  PageHeader,
} from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { EmptyState, ErrorState, Loading } from "@/components/ui/States";
import { formatNumber, formatWon, formatWonShort, toYmd } from "@/lib/format";
import type { AppTheme } from "@/styles/theme";
import type {
  CheckReasonCount,
  DashboardData,
  StockItem,
  VehicleSummary,
} from "@/types/domain";

const Stack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
`;

/** 카드 두 개를 나란히. 좁으면 한 줄에 하나 */
const Pair = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const Alert = styled.span`
  color: ${({ theme }) => theme.status.danger.fg};
`;

/** 카드 머리 오른쪽의 기준 설명 */
const Meta = styled.span`
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textMuted};
`;

/** 카드 아래 한 줄 안내 */
const Hint = styled.p`
  margin: 16px 0 0;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textMuted};
`;

/* ---------- 오늘 처리할 일 ---------- */

const Hero = styled.section`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px 40px;
  padding: 28px 32px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.colors.primary};
  color: ${({ theme }) => theme.colors.sidebarText};

  p {
    margin: 0 0 4px;
    ${({ theme }) => theme.typography.body}
    color: rgba(255, 255, 255, 0.72);
  }

  h2 {
    margin: 0;
    ${({ theme }) => theme.typography.display}
    color: inherit;
  }

  h2 b {
    font-weight: inherit;
    color: ${({ theme }) => theme.colors.accent};
  }

  h2 small {
    margin-left: 2px;
    ${({ theme }) => theme.typography.pageTitle}
  }
`;

const Stats = styled.dl`
  display: flex;
  flex-wrap: wrap;
  gap: 12px 28px;
  margin: 0;

  dt {
    ${({ theme }) => theme.typography.bodySub}
    color: rgba(255, 255, 255, 0.72);
  }

  dd {
    margin: 0;
    ${({ theme }) => theme.typography.pageTitle}
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
`;

/** 할 일 카드 묶음. 바로 승인할 문서가 있을 때만 세 번째 카드가 생김 */
const Todos = styled.ul<{ $count: number }>`
  display: grid;
  grid-template-columns: repeat(${({ $count }) => $count}, minmax(0, 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: minmax(0, 1fr);
  }
`;

type TodoTone = "danger" | "warning" | "success" | "neutral";

/** 카드 전체가 이동 링크. 0건이면 회색으로 가라앉힘 */
const Todo = styled(Link, {
  shouldForwardProp: (prop) => prop !== "$tone",
})<{ $tone: TodoTone }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 100%;
  min-height: 108px;
  padding: 20px 28px;
  border: 1px solid transparent;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme, $tone }) =>
    $tone === "neutral" ? theme.colors.surfaceSoft : theme.status[$tone].bg};
  color: ${({ theme, $tone }) => theme.status[$tone].fg};
  text-decoration: none;
  transition: border-color 0.15s;

  &:hover {
    border-color: ${({ theme, $tone }) => theme.status[$tone].fg};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }

  strong {
    display: block;
    ${({ theme }) => theme.typography.sectionTitle}
  }

  small {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    ${({ theme }) => theme.typography.bodySub}
  }

  b {
    ${({ theme }) => theme.typography.display}
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  b span {
    margin-left: 4px;
    ${({ theme }) => theme.typography.cardTitle}
  }
`;

interface TodoItem {
  key: string;
  tone: TodoTone;
  count: number;
  title: string;
  go: string;
  to: string;
}

/** 급한 순서: 승인 막힌 문서 → 마감 안 한 근무조 → 바로 승인할 수 있는 문서(있을 때만) */
function todosOf(data: DashboardData): TodoItem[] {
  const { blocked, approvable } = data.reviewPending;
  const items: TodoItem[] = [
    {
      key: "blocked",
      tone: blocked > 0 ? "danger" : "neutral",
      count: blocked,
      title: "확인이 필요한 문서",
      go:
        data.readFailed > 0
          ? `검토 목록으로 이동 · 판독 실패 ${data.readFailed}건`
          : "검토 목록으로 이동",
      to: "/admin/review",
    },
    {
      key: "unclosed",
      tone: data.unclosedShifts > 0 ? "warning" : "neutral",
      count: data.unclosedShifts,
      title: "마감하지 않은 근무조",
      go: "정비원별 현황으로 이동",
      to: "/admin/mechanics",
    },
  ];
  if (approvable > 0)
    items.push({
      key: "approvable",
      tone: "success",
      count: approvable,
      title: "바로 승인할 수 있는 문서",
      go: "검토 목록으로 이동",
      to: "/admin/review",
    });
  return items;
}

/* ---------- 재고 부족 ---------- */

/** 대시보드에 보여 줄 재고 부족 품목 수 */
const LOW_STOCK_LIMIT = 5;

/** 음수 재고 먼저, 그다음 안전재고와 차이(안전재고 − 현재고)가 큰 순으로 상위 N개 */
function topLowStocks(rows: StockItem[], limit = LOW_STOCK_LIMIT): StockItem[] {
  return [...rows]
    .sort((a, b) => {
      const negA = a.onHand < 0 ? 0 : 1;
      const negB = b.onHand < 0 ? 0 : 1;
      if (negA !== negB) return negA - negB;
      return b.safetyStock - b.onHand - (a.safetyStock - a.onHand);
    })
    .slice(0, limit);
}

/* ---------- 확인이 필요한 이유 ---------- */

/** 따로 보여 줄 까닭과 색. 까닭마다 색을 고정해 순서가 바뀌어도 같은 색. 나머지는 "기타"로 묶음 */
const REASON_COLOR: Record<string, (theme: AppTheme) => string> = {
  UNREGISTERED_NAME: (t) => t.status.danger.solid,
  VEHICLE_UNKNOWN: (t) => t.colors.accent,
  QUANTITY_MISSING: (t) => t.status.info.solid,
  CANDIDATE_REQUIRED: (t) => t.status.notice.solid,
  NO_TYPE_CODE: (t) => t.colors.borderStrong,
};

/** 가장 많은 까닭에 맞춘 안내. "기타"가 가장 많으면 안내 없음 */
const REASON_HINT: Record<string, string> = {
  UNREGISTERED_NAME:
    "미등록 품명이 가장 많습니다. 별칭을 등록하면 다음부터 자동으로 연결됩니다.",
  QUANTITY_MISSING:
    "수량 누락이 가장 많습니다. 서류 사진을 보고 수량을 넣어 주세요.",
  VEHICLE_UNKNOWN:
    "차량 미확인이 가장 많습니다. 문서 수정에서 차량을 정해 주세요.",
  CANDIDATE_REQUIRED:
    "후보 선택이 가장 많이 필요합니다. 후보 중 맞는 표준코드를 골라 주세요.",
  NO_TYPE_CODE:
    "차종 코드 없음이 가장 많습니다. 맞는 표준코드를 직접 찾아 골라 주세요.",
};

function topReasonHint(slices: DonutSlice[]) {
  if (slices.length === 0) return undefined;
  const top = slices.reduce((a, b) => (b.value > a.value ? b : a));
  return REASON_HINT[top.key];
}

function reasonSlices(reasons: CheckReasonCount[], theme: AppTheme) {
  const slices: DonutSlice[] = [];
  let rest = 0;
  for (const r of reasons) {
    const color = REASON_COLOR[r.code];
    if (color)
      slices.push({
        key: r.code,
        label: r.label,
        value: r.count,
        color: color(theme),
      });
    else rest += r.count;
  }
  if (rest > 0)
    slices.push({
      key: "REST",
      label: "기타",
      value: rest,
      color: theme.colors.border,
    });
  return slices;
}

function CheckReasonsCard({ blocked }: { blocked: number }) {
  const theme = useTheme();
  const { data, error, refetch } = useCheckReasonsQuery(blocked);
  const slices = reasonSlices(blocked > 0 ? (data?.reasons ?? []) : [], theme);
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const hint = topReasonHint(slices);

  let body;
  if (blocked === 0) body = <EmptyState>확인할 문서가 없습니다.</EmptyState>;
  else if (data)
    body =
      total === 0 ? (
        <EmptyState>확인할 항목이 없습니다.</EmptyState>
      ) : (
        <>
          <DonutChart slices={slices} centerLabel="확인 항목" />
          {hint && <Hint>{hint}</Hint>}
        </>
      );
  else if (error) body = <ErrorState error={error} onRetry={refetch} />;
  else body = <Loading />;

  return (
    <Card aria-labelledby="reason-title">
      <CardHeader
        id="reason-title"
        title="확인이 필요한 이유"
        actions={
          total > 0 && (
            <Meta>
              문서 {data?.documents}건 · {total}항목
            </Meta>
          )
        }
      />
      <CardBody>{body}</CardBody>
    </Card>
  );
}

/* ---------- 차량별 정비 건수 ---------- */

const RANK_DAYS = 30;
const RANK_LIMIT = 5;

const Bars = styled.ol`
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
`;

const BarRow = styled.li`
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr) 48px;
  align-items: center;
  gap: 14px;
  ${({ theme }) => theme.typography.body}

  b {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
`;

const BarTrack = styled.span`
  height: 12px;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.surfaceSoft};
  overflow: hidden;
`;

const BarFill = styled.span<{ $ratio: number }>`
  display: block;
  width: ${({ $ratio }) => $ratio * 100}%;
  height: 100%;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.primary};
`;

/** 정비일지가 많은 차량 순. 같으면 부품 줄이 많은 순. 차량 없는 공용소모품 출고는 뺌 */
function topVehicles(rows: VehicleSummary[]) {
  return rows
    .filter((v) => v.vehicleLabel != null)
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.lineCount - a.lineCount ||
        a.plateNo.localeCompare(b.plateNo),
    )
    .slice(0, RANK_LIMIT);
}

function VehicleRankCard({ from, to }: { from: string; to: string }) {
  const { data, error, refetch } = useSettlementQuery(from, to);
  const vehicles = topVehicles(data?.vehicles ?? []);
  const max = Math.max(1, ...vehicles.map((v) => v.count));

  let body;
  if (data)
    body =
      vehicles.length === 0 ? (
        <EmptyState>최근 {RANK_DAYS}일 정비 기록이 없습니다.</EmptyState>
      ) : (
        <>
          <Bars aria-labelledby="vehicle-title">
            {vehicles.map((v) => (
              <BarRow key={v.plateNo} title={v.vehicleLabel ?? undefined}>
                <span>{v.plateNo}</span>
                <BarTrack aria-hidden>
                  <BarFill $ratio={v.count / max} />
                </BarTrack>
                <b>{v.count}건</b>
              </BarRow>
            ))}
          </Bars>
          <Hint>같은 차량에 정비가 몰리면 반복 고장 점검 대상입니다.</Hint>
        </>
      );
  else if (error) body = <ErrorState error={error} onRetry={refetch} />;
  else body = <Loading />;

  return (
    <Card aria-labelledby="vehicle-title">
      <CardHeader
        id="vehicle-title"
        title="차량별 정비 건수"
        actions={<Meta>최근 {RANK_DAYS}일 · 상위 {RANK_LIMIT}대</Meta>}
      />
      <CardBody>{body}</CardBody>
    </Card>
  );
}

export function DashboardPage() {
  const { data, isPending, error, refetch, dataUpdatedAt } =
    useDashboardQuery();

  if (isPending) return <Loading />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;

  return <DashboardView data={data} updatedAt={dataUpdatedAt} />;
}

function DashboardView({
  data,
  updatedAt,
}: {
  data: DashboardData;
  updatedAt: number;
}) {
  const today = new Date(updatedAt);
  const [y, m, d] = [today.getFullYear(), today.getMonth(), today.getDate()];
  const to = toYmd(today);
  const rankFrom = toYmd(new Date(y, m, d - (RANK_DAYS - 1)));
  const { data: month } = useSettlementQuery(toYmd(new Date(y, m, 1)), to);

  const todos = todosOf(data);
  const todoTotal = todos.reduce((sum, t) => sum + t.count, 0);
  const monthOut = month?.documents.filter((x) => x.direction === "OUT").length;

  return (
    <>
      <PageHeader title="대시보드" />

      <Stack>
        <Hero aria-labelledby="todo-title">
          <div>
            <p>관리팀 업무 대기</p>
            <h2 id="todo-title">
              오늘 처리할 일 <b>{formatNumber(todoTotal)}</b>
              <small>건</small>
            </h2>
          </div>
          <Stats>
            <div>
              <dt>오늘 등록</dt>
              <dd>{formatNumber(data.todayRegistered.total)}건</dd>
            </div>
            <div>
              <dt>오늘 승인</dt>
              <dd>{formatNumber(data.todayApproved)}건</dd>
            </div>
            <div>
              <dt>이번 달 입고 금액</dt>
              <dd title={month && `${formatWon(month.totalInAmount)}(부가세 포함)`}>
                {formatWonShort(month?.totalInAmount)}
              </dd>
            </div>
            <div>
              <dt>이번 달 출고</dt>
              <dd>{monthOut == null ? "-" : `${formatNumber(monthOut)}건`}</dd>
            </div>
          </Stats>
        </Hero>

        <Todos $count={todos.length}>
          {todos.map((t) => (
            <li key={t.key}>
              <Todo to={t.to} $tone={t.tone}>
                <span>
                  <strong>{t.title}</strong>
                  <small>
                    {t.go}
                    <Icon name="chevronRight" size={14} />
                  </small>
                </span>
                <b>
                  {formatNumber(t.count)}
                  <span>건</span>
                </b>
              </Todo>
            </li>
          ))}
        </Todos>

        <Card aria-labelledby="low-stock-title">
          <CardHeader
            id="low-stock-title"
            title={
              <>
                재고 부족·음수 품목 <Alert>{data.lowStock.total}</Alert>
              </>
            }
            actions={
              <>
                <Meta>부족 수량 큰 순 · 음수 먼저</Meta>
                <LinkButton to="/admin/stock?status=LOW" size="sm" variant="ghost">
                  부족·음수 전체
                  <Icon name="chevronRight" size={16} />
                </LinkButton>
              </>
            }
          />
          <CardBody>
            <StockTable
              rows={topLowStocks(data.lowStocks)}
              caption="재고 부족·음수 품목"
              showGap
              showUnit={false}
              showKind={false}
              growName
            />
          </CardBody>
        </Card>

        <Pair>
          <CheckReasonsCard blocked={data.reviewPending.blocked} />
          <VehicleRankCard from={rankFrom} to={to} />
        </Pair>

        <Card aria-labelledby="closing-title">
          <CardHeader
            id="closing-title"
            title="정비원별 최근 7일 마감"
            actions={
              <LinkButton to="/admin/mechanics" size="sm" variant="ghost">
                정비원별 현황
                <Icon name="chevronRight" size={16} />
              </LinkButton>
            }
          />
          <CardBody>
            <ClosingGrid rows={data.mechanicClosings} compact />
          </CardBody>
        </Card>
      </Stack>
    </>
  );
}
