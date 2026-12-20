import styled from "@emotion/styled";
import { Link } from "react-router";
import { useDashboardQuery } from "@/api/queries";
import { ClosingGrid } from "@/components/domain/ClosingGrid";
import { StockTable } from "@/components/domain/StockTable";
import { LinkButton } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { ErrorState, Loading } from "@/components/ui/States";
import {
  formatDateLong,
  formatMonthDay,
  formatNumber,
  formatWon,
} from "@/lib/format";
import { useAuthStore } from "@/stores/useAuthStore";
import type { StatusTone } from "@/styles/theme";
import { SHIFT_LABEL, type DashboardData } from "@/types/domain";

const Head = styled.div`
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 20px;

  h1 {
    margin: 0;
    ${({ theme }) => theme.typography.pageTitle}
  }

  p {
    margin: 4px 0 0;
    ${({ theme }) => theme.typography.body}
    color: ${({ theme }) => theme.colors.textBody};
  }
`;

/** 오늘 한 줄 요약 */
const Summary = styled.div`
  padding: 8px 14px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.background};
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textBody};

  b {
    color: ${({ theme }) => theme.colors.text};
  }
`;

const Top = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
  gap: 16px;
  margin-bottom: 16px;

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: 1fr;
  }
`;

const Stack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
`;

const Muted = styled.span`
  ${({ theme }) => theme.typography.caption}
  color: ${({ theme }) => theme.colors.textMuted};
`;

const Alert = styled.span`
  color: ${({ theme }) => theme.status.danger.fg};
`;

/* ---------- 오늘 할 일 ---------- */

const Todos = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
`;

const Todo = styled(Link)<{ $tone: StatusTone }>`
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr) auto;
  align-items: center;
  gap: 14px;
  padding: 12px 16px;
  border: 1px solid ${({ theme, $tone }) => theme.status[$tone].border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme, $tone }) => theme.status[$tone].bg};
  color: inherit;
  text-decoration: none;
  transition: filter 0.15s;

  &:hover {
    filter: brightness(0.98);
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`;

const TodoCount = styled.span<{ $tone: StatusTone }>`
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 8px;
  background: ${({ theme }) => theme.colors.background};
  ${({ theme }) => theme.typography.sectionTitle}
  color: ${({ theme, $tone }) => theme.status[$tone].fg};
`;

const TodoText = styled.span`
  min-width: 0;

  strong {
    display: block;
    ${({ theme }) => theme.typography.rowTitle}
    color: ${({ theme }) => theme.colors.text};
  }

  small {
    display: block;
    margin-top: 2px;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
  }
`;

const TodoGo = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  ${({ theme }) => theme.typography.label}
  white-space: nowrap;
  color: ${({ theme }) => theme.colors.primary};
`;

const Done = styled.p`
  margin: 0;
  padding: 24px 0;
  text-align: center;
  color: ${({ theme }) => theme.colors.textBody};
`;

/* ---------- 정비원별 출고 등록 ---------- */

const Bars = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
`;

const BarRow = styled.li`
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr) 40px;
  align-items: center;
  gap: 10px;
  ${({ theme }) => theme.typography.bodySub}

  b {
    text-align: right;
  }
`;

const BarTrack = styled.span`
  height: 10px;
  border-radius: 4px;
  background: ${({ theme }) => theme.status.neutral.bg};
  overflow: hidden;
`;

const BarFill = styled.span<{ $ratio: number }>`
  display: block;
  width: ${({ $ratio }) => $ratio * 100}%;
  height: 100%;
  border-radius: 4px;
  background: ${({ theme }) => theme.chart.out};
`;

const Caveat = styled.p`
  margin: 12px 0 0;
  ${({ theme }) => theme.typography.caption}
  color: ${({ theme }) => theme.colors.textMuted};
`;

function greeting(hour: number) {
  if (hour < 12) return "좋은 아침이에요";
  if (hour < 18) return "좋은 오후예요";
  return "오늘도 수고 많으셨어요";
}

interface TodoItem {
  key: string;
  tone: StatusTone;
  count: number;
  title: string;
  detail: string | null;
  to: string;
  go: string;
}

/** 급한 순서: 승인 막힌 문서 → 마감 안 한 근무조 → 바로 승인할 수 있는 문서. 0건은 뺌 */
function todosOf(data: DashboardData): TodoItem[] {
  // 가장 최근의 미마감 근무조 하나를 예로 보여 줌
  const unclosed = data.mechanicClosings
    .flatMap((row) =>
      row.days
        .filter((d) => !d.result && !d.open && !d.none)
        .map((day) => ({ row, day })),
    )
    .sort((a, b) => b.day.date.localeCompare(a.day.date));
  const latest = unclosed[0];
  const unclosedDetail = latest
    ? `${latest.row.mechanic} · ${formatMonthDay(latest.day.date)} ${SHIFT_LABEL[latest.row.shiftType]} · 출고 ${latest.day.outCount}건` +
      (data.unclosedShifts > 1 ? ` 외 ${data.unclosedShifts - 1}건` : "")
    : null;

  const items: TodoItem[] = [
    {
      key: "blocked",
      tone: "danger",
      count: data.reviewPending.blocked,
      title: "확인이 필요한 문서",
      detail:
        "빨간 줄을 고쳐야 승인할 수 있어요" +
        (data.readFailed > 0 ? ` · 그중 판독 실패 ${data.readFailed}` : ""),
      to: "/admin/review",
      go: "검토 목록",
    },
    {
      key: "unclosed",
      tone: "warning",
      count: data.unclosedShifts,
      title: "마감하지 않은 근무조",
      detail: unclosedDetail,
      to: "/admin/mechanics",
      go: "정비원별 현황",
    },
    {
      key: "approvable",
      tone: "success",
      count: data.reviewPending.approvable,
      title: "바로 승인할 수 있는 문서",
      detail: "확인 항목이 없어요. 열어서 내용만 보고 승인하면 됩니다",
      to: "/admin/review",
      go: "검토 목록",
    },
  ];
  return items.filter((item) => item.count > 0);
}

const hhmm = (d: Date) =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

export function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const { data, isPending, error, refetch, dataUpdatedAt } =
    useDashboardQuery();

  if (isPending) return <Loading />;
  if (error || !data) return <ErrorState error={error} onRetry={refetch} />;

  const updated = new Date(dataUpdatedAt);
  const todos = todosOf(data);
  const todoTotal = todos.reduce((sum, t) => sum + t.count, 0);
  const maxOut = Math.max(1, ...data.mechanicOutbound7d.map((m) => m.count));

  return (
    <>
      <Head>
        <div>
          <h1>
            {greeting(updated.getHours())}
            {user && `, ${user.name} 님`}
          </h1>
          <p>
            {formatDateLong(updated)} · 자동 갱신 · {hhmm(updated)} 기준
          </p>
        </div>
        <Summary>
          오늘 등록 <b>{formatNumber(data.todayRegistered.total)}건</b> (입고{" "}
          {data.todayRegistered.in} · 출고 {data.todayRegistered.out}) · 오늘
          검토 <b>{formatNumber(data.todayReviewed)}건</b> · 입고 금액{" "}
          <b>{formatWon(data.todayInAmount)}</b>
        </Summary>
      </Head>

      <Top>
        <Card aria-labelledby="todo-title">
          <CardHeader
            id="todo-title"
            title={
              <>
                오늘 할 일 <Alert>{todoTotal}건</Alert>
              </>
            }
            actions={<Muted>급한 순서 · 누르면 바로 이동</Muted>}
          />
          <CardBody>
            {todos.length === 0 ? (
              <Done>지금 처리할 일이 없습니다.</Done>
            ) : (
              <Todos>
                {todos.map((t) => (
                  <li key={t.key}>
                    <Todo to={t.to} $tone={t.tone}>
                      <TodoCount $tone={t.tone}>{t.count}</TodoCount>
                      <TodoText>
                        <strong>{t.title}</strong>
                        <small>{t.detail}</small>
                      </TodoText>
                      <TodoGo>
                        {t.go}
                        <Icon name="chevronRight" size={14} />
                      </TodoGo>
                    </Todo>
                  </li>
                ))}
              </Todos>
            )}
          </CardBody>
        </Card>

        <Card aria-labelledby="chart-mechanic">
          <CardHeader
            id="chart-mechanic"
            title="정비원별 최근 7일 출고 등록"
            description="오늘 포함 7일 · 취소 문서 제외"
          />
          <CardBody>
            <Bars aria-labelledby="chart-mechanic">
              {data.mechanicOutbound7d.map((m) => (
                <BarRow key={m.name}>
                  <span>{m.name}</span>
                  <BarTrack aria-hidden>
                    <BarFill $ratio={m.count / maxOut} />
                  </BarTrack>
                  <b>{m.count === 0 ? <Alert>0건</Alert> : `${m.count}건`}</b>
                </BarRow>
              ))}
            </Bars>
          </CardBody>
        </Card>
      </Top>

      <Stack>
        <Card aria-labelledby="low-stock-title">
          <CardHeader
            id="low-stock-title"
            title={
              <>
                재고 부족·음수 품목 <Alert>{data.lowStock.total}</Alert>
              </>
            }
            description="현재고 < 안전재고인 품목 · 음수 먼저"
            actions={
              <LinkButton to="/admin/stock" size="sm" variant="ghost">
                재고 현황 전체
                <Icon name="chevronRight" size={16} />
              </LinkButton>
            }
          />
          <CardBody>
            <StockTable
              rows={data.lowStocks}
              caption="재고 부족·음수 품목"
              showGap
              showUnit={false}
            />
            <Caveat>
              현재고 = 기초재고 + 확정 입고 − 확정 출고. 관리팀이 승인한 문서만
              반영됩니다.
            </Caveat>
          </CardBody>
        </Card>

        <Card aria-labelledby="closing-title">
          <CardHeader
            id="closing-title"
            title="정비원별 최근 7일 마감"
            description="빨간 칸은 기한이 지나도 마감하지 않은 근무조"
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
