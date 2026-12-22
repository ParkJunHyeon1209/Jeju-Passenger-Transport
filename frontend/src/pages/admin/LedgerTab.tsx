import { css, Global } from "@emotion/react";
import styled from "@emotion/styled";
import { Fragment, type ReactNode, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { AdjustQty } from "@/components/domain/Move";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Segmented } from "@/components/ui/Segmented";
import { EmptyState, ErrorState, Loading } from "@/components/ui/States";
import { Table, TableWrap } from "@/components/ui/Table";
import { formatNumber, formatWon } from "@/lib/format";
import {
  formatInDay,
  formatPlates,
  formatUseDays,
  formatVatKind,
  groupLedgerRows,
  type LedgerResult,
  type LedgerRow,
  ledgerTotals,
  outDocuments,
} from "@/lib/ledger";
import { thinScrollbar } from "@/styles/scrollbar";
import type { SettlementAdjustment } from "@/types/domain";

/* ---------- 화면 ---------- */

const Tiles = styled.div`
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: repeat(2, 1fr);
  }
`;

const Tile = styled.div`
  padding: 16px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: #fff;
  border: 1px solid ${({ theme }) => theme.colors.border};

  span {
    display: block;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
  }

  strong {
    display: block;
    margin-top: 4px;
    ${({ theme }) => theme.typography.pageTitle}
    color: ${({ theme }) => theme.colors.text};
  }
`;

const Notes = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.status.warning.fg};

  li {
    display: flex;
    align-items: center;
    gap: 6px;
  }
`;

const Filters = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 12px;

  input[type="search"] {
    width: 280px;
  }

  label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    ${({ theme }) => theme.typography.body}
    color: ${({ theme }) => theme.colors.textBody};
    cursor: pointer;
  }

  .count {
    margin-left: auto;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`;

/** 표 안에서만 세로 스크롤 → 머리줄·합계줄이 붙어 있음. 칸 너비는 창이 아니라 이 상자의 폭을 봄(나란히 보기 포함) */
const Scroll = styled.div`
  container-type: inline-size;
  max-height: calc(100vh - 240px - ${({ theme }) => theme.layout.pageTabsHeight});
  min-height: 320px;
  overflow: auto;
  border: 1px solid ${({ theme }) => theme.status.neutral.border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: #fff;
  box-shadow: ${({ theme }) => theme.shadow.card};

  ${thinScrollbar}
`;

/** 가로로 넘치지 않게 열을 셋으로 나눠 봄. 인쇄·CSV는 현장 대장의 모든 칸 */
type View = "qty" | "price" | "use";

const VIEW_LABEL: Record<View, string> = {
  qty: "수량",
  price: "금액",
  use: "사용처",
};

interface Column {
  key: string;
  label: string;
  /** 표가 넓을 때 칸 너비(grid 값) */
  width: string;
  /** 표가 좁을 때 칸 너비. null이면 숨김 */
  narrow: string | null;
  align?: "right" | "center";
  /** 칸 이름에 마우스를 올리면 나오는 설명 */
  hint?: string;
  /** 여러 줄로 감쌈 */
  wrap?: boolean;
  cell: (r: LedgerRow) => ReactNode;
  /** 마우스를 올리면 나오는 글 */
  cellTitle?: (r: LedgerRow) => string | undefined;
}

/** 어느 보기에서나 왼쪽에 있는 칸 */
const BASE_COLUMNS: Column[] = [
  {
    key: "seq",
    label: "순번",
    width: "44px",
    narrow: null,
    align: "center",
    cell: (r) => r.seq,
  },
  {
    key: "day",
    label: "일자 · 업체",
    hint: "입고일자와 업체명",
    width: "116px",
    narrow: "88px",
    wrap: true,
    cell: (r) => (
      <>
        <span>{formatInDay(r)}</span>
        {r.vendorName && <small>{r.vendorName}</small>}
      </>
    ),
  },
  {
    key: "name",
    label: "품명 · 품번",
    width: "minmax(0, 1.6fr)",
    narrow: "minmax(0, 1.3fr)",
    wrap: true,
    cell: (r) => (
      <>
        <span>{r.name}</span>
        {r.rawName && <small>서류 이름: {r.rawName}</small>}
        {r.partNo && <small>품번 {r.partNo}</small>}
        {r.partCode && <small className="code">{r.partCode}</small>}
      </>
    ),
  },
];

const OUT_COLUMN: Column = {
  key: "out",
  label: "출고량",
  width: "64px",
  narrow: "50px",
  align: "right",
  cell: (r) => formatNumber(r.outQty),
};

/** 수량 보기는 칸이 적어, 남는 폭을 품명과 나눠 숫자가 오른쪽에 몰리지 않게 함 */
const QTY_WIDTH = "minmax(72px, 0.4fr)";

const VIEW_COLUMNS: Record<View, Column[]> = {
  qty: [
    {
      key: "carried",
      label: "이월",
      width: QTY_WIDTH,
      narrow: "42px",
      align: "right",
      hint: "기간이 시작될 때 이미 있던 수량",
      cell: (r) => (r.carriedQty ? formatNumber(r.carriedQty) : ""),
    },
    {
      key: "in",
      label: "입고량",
      width: QTY_WIDTH,
      narrow: "50px",
      align: "right",
      cell: (r) => formatNumber(r.inQty),
    },
    { ...OUT_COLUMN, width: QTY_WIDTH },
    {
      key: "adjusted",
      label: "조정",
      width: QTY_WIDTH,
      narrow: "42px",
      align: "right",
      hint: "서버 관리자가 실물에 맞춰 고친 수량. 줄인 수량은 먼저 들어온 것부터 뺌",
      cell: (r) => (r.adjustedQty ? <AdjustQty value={r.adjustedQty} /> : ""),
    },
    {
      key: "stock",
      label: "재고량",
      width: QTY_WIDTH,
      narrow: "50px",
      align: "right",
      hint: "이월 + 입고량 − 출고량 + 조정",
      cell: (r) => <b>{formatNumber(r.stockQty)}</b>,
    },
  ],
  price: [
    {
      key: "input",
      label: "적힌 단가",
      width: "104px",
      narrow: "76px",
      align: "right",
      hint: "서류에 적힌 단가 그대로. 아래는 그 단가에 부가세가 들어 있는지",
      wrap: true,
      cell: (r) => (
        <>
          <span>{formatNumber(r.inputPrice)}</span>
          {r.vatIncluded != null && <small>{formatVatKind(r)}</small>}
        </>
      ),
    },
    {
      key: "supply",
      label: "공급가",
      width: "92px",
      narrow: "90px",
      align: "right",
      hint: "부가세를 뺀 단가",
      wrap: true,
      cell: (r) => (
        <>
          <span>{formatNumber(r.supplyPrice)}</span>
          {r.vatPrice != null && (
            <small className="narrow-only">
              부가세 {formatNumber(r.vatPrice)}
            </small>
          )}
        </>
      ),
    },
    {
      key: "vat",
      label: "부가세",
      width: "80px",
      // 좁으면 공급가 아래에 적음
      narrow: null,
      align: "right",
      cell: (r) => formatNumber(r.vatPrice),
    },
    {
      key: "withVat",
      label: "포함 단가",
      width: "92px",
      narrow: "70px",
      align: "right",
      hint: "공급가 + 부가세. 입고액·재고액은 이 단가로 계산",
      cell: (r) => <b>{formatNumber(r.priceWithVat)}</b>,
    },
    {
      key: "inAmount",
      label: "입고액",
      width: "104px",
      narrow: "84px",
      align: "right",
      hint: "포함 단가 × 입고",
      cell: (r) => formatNumber(r.inAmount),
    },
    {
      key: "stockAmount",
      label: "재고액",
      width: "104px",
      narrow: "84px",
      align: "right",
      hint: "포함 단가 × 남은 재고",
      cell: (r) => formatNumber(r.stockAmount),
    },
  ],
  use: [
    OUT_COLUMN,
    {
      key: "plates",
      label: "차량번호",
      width: "minmax(0, 1fr)",
      narrow: "minmax(0, 1fr)",
      wrap: true,
      hint: "여러 대에 나갔으면 괄호 안에 대마다 나간 수량",
      cell: (r) => <span>{formatPlates(r.uses, true) || "-"}</span>,
      cellTitle: (r) => formatPlates(r.uses) || undefined,
    },
    {
      key: "days",
      label: "사용일자",
      width: "minmax(0, 1fr)",
      narrow: "minmax(0, 0.8fr)",
      wrap: true,
      cell: (r) => <span>{formatUseDays(r.uses) || "-"}</span>,
    },
    {
      key: "source",
      label: "입고 문서",
      width: "118px",
      narrow: "104px",
      wrap: true,
      hint: "누르면 원본 입고 서류가 열립니다",
      cell: (r) =>
        r.documentId == null ? (
          "-"
        ) : (
          <Link to={`/admin/review/${r.documentId}`}>{r.docNo}</Link>
        ),
    },
    {
      key: "outDocs",
      label: "출고 문서",
      width: "118px",
      narrow: "104px",
      wrap: true,
      hint: "이 줄에서 나간 출고 서류. 누르면 원본이 열립니다",
      cell: (r) =>
        r.uses.length === 0
          ? "-"
          : outDocuments(r.uses).map((d) => (
              <Link key={d.id} to={`/admin/review/${d.id}`}>
                {d.docNo}
              </Link>
            )),
    },
  ],
};

const WIDE_QUERY = "@container (min-width: 880px)";

/** div 격자 표. 줄마다 같은 칸 너비라 칸이 세로로 맞음 */
const Grid = styled.div<{ $columns: Column[] }>`
  /* 이보다 좁은 나란히 보기에서는 글자가 겹치지 않게 옆으로 밈 */
  min-width: 540px;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.text};

  .row {
    display: grid;
    grid-template-columns: ${({ $columns }) =>
      $columns.flatMap((c) => c.narrow ?? []).join(" ")};
  }

  .wide-only {
    display: none;
  }

  ${WIDE_QUERY} {
    .row {
      grid-template-columns: ${({ $columns }) =>
        $columns.map((c) => c.width).join(" ")};
    }

    .wide-only {
      display: flex;
    }

    .narrow-only {
      display: none;
    }
  }

  .head {
    position: sticky;
    top: 0;
    z-index: 2;
  }

  .foot {
    position: sticky;
    bottom: 0;
    z-index: 2;
  }

  .body:hover > div {
    background: ${({ theme }) => theme.colors.canvas};
  }
`;

const Cell = styled.div`
  display: flex;
  align-items: center;
  min-width: 0;
  padding: 8px 6px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border};
  border-right: 1px solid ${({ theme }) => theme.colors.border};
  background: #fff;
  white-space: nowrap;

  ${WIDE_QUERY} {
    padding: 8px 10px;
  }

  &:last-of-type {
    border-right: none;
  }

  &.right {
    justify-content: flex-end;
    font-variant-numeric: tabular-nums;
  }

  &.center {
    justify-content: center;
  }

  &.wrap {
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    white-space: normal;
    word-break: keep-all;

    /* 칸보다 긴 낱말만 중간에서 끊음 */
    > * {
      max-width: 100%;
    }

    small {
      ${({ theme }) => theme.typography.caption}
      color: ${({ theme }) => theme.colors.textMuted};
    }

    small.code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
  }

  &.wrap.right {
    align-items: flex-end;
    text-align: right;
  }

  /* 열 이름은 진한 회색, 부품 제목 줄은 옅은 남색으로 나눔 */
  .head > & {
    ${({ theme }) => theme.typography.tag}
    font-weight: 700;
    background: ${({ theme }) => theme.status.neutral.bg};
  }

  /* 부품 묶음의 제목 줄. 위쪽 굵은 선으로 앞 부품과 나눔 */
  .group > & {
    font-weight: 700;
    background: ${({ theme }) => theme.colors.primarySoft};
    border-top: 2px solid ${({ theme }) => theme.colors.borderStrong};
  }

  .foot > & {
    font-weight: 700;
    background: ${({ theme }) => theme.colors.surface};
    border-top: 1px solid ${({ theme }) => theme.colors.borderStrong};
    border-bottom: none;
  }

  /* 문서번호(D261206-003)는 고정폭 숫자로 */
  a {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    white-space: nowrap;
    color: ${({ theme }) => theme.colors.primary};
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`;

const cellClass = (c: Column) =>
  [c.align, c.wrap && "wrap", c.narrow == null && "wide-only"]
    .filter(Boolean)
    .join(" ");

/** 합계 줄에 적을 칸(부품 합계·맨 아래 합계) */
function totalCells(
  t: ReturnType<typeof ledgerTotals>,
): Record<string, ReactNode> {
  return {
    carried: formatNumber(t.carriedQty),
    in: formatNumber(t.inQty),
    out: formatNumber(t.outQty),
    adjusted: t.adjustedQty ? <AdjustQty value={t.adjustedQty} /> : 0,
    stock: formatNumber(t.stockQty),
    inAmount: formatNumber(t.inAmount),
    stockAmount: formatNumber(t.stockAmount),
  };
}

/** 기간 안 재고 조정의 사유와 고친 사람 */
function AdjustmentsCard({ adjustments }: { adjustments: SettlementAdjustment[] }) {
  return (
    <Card>
      <CardHeader
        title="재고 조정 내역"
        description="서버 관리자가 재고 현황에서 고친 기록입니다. 위 대장의 조정 칸에 들어 있습니다."
      />
      <CardBody>
        <TableWrap>
          <Table>
            <caption className="sr-only">재고 조정 내역</caption>
            <thead>
              <tr>
                <th scope="col">조정일</th>
                <th scope="col">품명</th>
                <th scope="col" className="num">
                  조정 수량
                </th>
                <th scope="col">사유</th>
                <th scope="col">고친 사람</th>
              </tr>
            </thead>
            <tbody>
              {adjustments.map((a) => (
                <tr key={a.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{a.day}</td>
                  <td>
                    <b>{a.partName}</b>
                    <div className="muted">{a.partCode}</div>
                  </td>
                  <td className="num">
                    <AdjustQty value={a.quantity} />
                  </td>
                  <td>{a.reason}</td>
                  <td className="muted" style={{ whiteSpace: "nowrap" }}>
                    {a.adjustedBy}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
      </CardBody>
    </Card>
  );
}

interface LedgerTabProps {
  ledger: LedgerResult | undefined;
  isPending: boolean;
  error: unknown;
  documentCount: number;
  periodLabel: string;
}

/** 장부 > 입출고 대장 */
export function LedgerTab({
  ledger,
  isPending,
  error,
  documentCount,
  periodLabel,
}: LedgerTabProps) {
  const [query, setQuery] = useState("");
  const [stockOnly, setStockOnly] = useState(false);
  const [view, setView] = useState<View>("qty");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const has = (values: (string | null)[]) =>
      values.some((v) => v?.toLowerCase().includes(q));
    const all = ledger?.rows ?? [];
    // 서류 이름(별칭)으로 찾아도 이어진 부품의 줄이 모두 나오게 함
    const codes = new Set(
      all.filter((r) => has([r.name, r.rawName])).map((r) => r.partCode),
    );
    return all.filter(
      (r) =>
        (!stockOnly || r.stockQty > 0) &&
        ((r.partCode && codes.has(r.partCode)) ||
          has([
            r.vendorName,
            r.partNo,
            r.name,
            r.partCode,
            formatPlates(r.uses),
            r.docNo,
            ...r.uses.map((u) => u.docNo),
          ])),
    );
  }, [ledger, query, stockOnly]);

  if (documentCount === 0 && !ledger?.adjustments.length)
    return (
      <Card>
        <CardBody>
          <EmptyState>{periodLabel}에 승인된 문서가 없습니다.</EmptyState>
        </CardBody>
      </Card>
    );
  if (isPending)
    return (
      <Loading
        label={`승인 문서 ${formatNumber(documentCount)}건의 품목을 모으는 중…`}
      />
    );
  if (error || !ledger) return <ErrorState error={error} />;

  const all = ledgerTotals(ledger.rows);
  const sum = ledgerTotals(rows);
  const inCount = ledger.rows.filter((r) => r.documentId != null).length;
  /** 단가를 몰라 재고액에 넣지 못한 이전 재고·조정 재고 */
  const unpricedQty = ledger.rows.reduce(
    (s, r) => s + (r.priceWithVat == null ? r.stockQty : 0),
    0,
  );
  // 부품 합계는 찾기·거르기와 상관없이 그 기간 전체로 셈
  const visible = new Set(rows);
  const groups = groupLedgerRows(ledger.rows)
    .map((g) => ({ ...g, rows: g.rows.filter((r) => visible.has(r)) }))
    .filter((g) => g.rows.length > 0);
  const filtered = rows.length !== ledger.rows.length;
  const columns = [...BASE_COLUMNS, ...VIEW_COLUMNS[view]];
  const footer: Record<string, ReactNode> = {
    day: filtered ? "찾은 결과 합계" : "합계",
    ...totalCells(sum),
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Tiles>
        <Tile>
          <span>입고</span>
          <strong>{formatNumber(inCount)}건</strong>
        </Tile>
        <Tile>
          <span>입고액</span>
          <strong>{formatWon(all.inAmount)}</strong>
        </Tile>
        <Tile>
          <span>출고</span>
          <strong>{formatNumber(all.outQty)}개</strong>
        </Tile>
        <Tile>
          <span>남은 재고액</span>
          <strong>{formatWon(all.stockAmount)}</strong>
        </Tile>
      </Tiles>

      {(ledger.unmatchedQty > 0 ||
        ledger.uncodedRows > 0 ||
        unpricedQty > 0) && (
        <Notes>
          {ledger.unmatchedQty > 0 && (
            <li>
              <Icon name="alert" size={14} />
              재고보다 많이 나가 대장 줄에 붙이지 못한 출고가{" "}
              {formatNumber(ledger.unmatchedQty)}개 있습니다. 재고 현황에서 음수
              재고를 확인하세요.
            </li>
          )}
          {unpricedQty > 0 && (
            <li>
              <Icon name="alert" size={14} />
              이전 재고와 조정으로 늘린 재고 {formatNumber(unpricedQty)}개는 산
              단가를 알 수 없어 남은 재고액에서 빠져 있습니다.
            </li>
          )}
          {ledger.uncodedRows > 0 && (
            <li>
              <Icon name="alert" size={14} />
              표준코드가 없는 입고 {formatNumber(ledger.uncodedRows)}건은 출고와
              이을 수 없어 입고만 적었습니다.
            </li>
          )}
        </Notes>
      )}

      {ledger.rows.length === 0 ? (
        <Card>
          <CardBody>
            <EmptyState>
              {periodLabel}에 승인된 입고 품목이 없습니다.
            </EmptyState>
          </CardBody>
        </Card>
      ) : (
        <div>
          <Filters>
            <Segmented role="group" aria-label="대장 보기">
              {(["qty", "price", "use"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                >
                  {VIEW_LABEL[v]}
                </button>
              ))}
            </Segmented>
            <Input
              type="search"
              aria-label="대장 찾기"
              placeholder="업체·품명·차량·문서번호 찾기"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <label>
              <input
                type="checkbox"
                checked={stockOnly}
                onChange={(e) => setStockOnly(e.target.checked)}
              />
              재고 남은 것만
            </label>
            <span className="count">
              {filtered
                ? `${formatNumber(rows.length)} / ${formatNumber(ledger.rows.length)}건`
                : `${formatNumber(rows.length)}건`}
            </span>
          </Filters>

          {rows.length === 0 ? (
            <Card>
              <CardBody>
                <EmptyState>조건에 맞는 줄이 없습니다.</EmptyState>
              </CardBody>
            </Card>
          ) : (
            <Scroll tabIndex={0}>
              <Grid
                $columns={columns}
                role="table"
                aria-label={`입출고 대장 ${periodLabel} ${VIEW_LABEL[view]}`}
                aria-rowcount={rows.length + groups.length + 2}
              >
                <div className="row head" role="row">
                  {columns.map((c) => (
                    <Cell
                      key={c.key}
                      role="columnheader"
                      className={cellClass(c)}
                      title={c.hint}
                    >
                      {c.label}
                    </Cell>
                  ))}
                </div>
                {groups.map((g) => {
                  const cells: Record<string, ReactNode> = {
                    day: "부품 합계",
                    name: (
                      <>
                        <span>{g.name}</span>
                        <small className="code">{g.codes || "표준코드 없음"}</small>
                      </>
                    ),
                    ...totalCells(g.total),
                  };
                  return (
                    <Fragment key={g.key}>
                      <div className="row group" role="row">
                        {columns.map((c) => (
                          <Cell
                            key={c.key}
                            role="cell"
                            className={cellClass(c)}
                          >
                            {cells[c.key]}
                          </Cell>
                        ))}
                      </div>
                      {g.rows.map((r) => (
                        <div key={r.key} className="row body" role="row">
                          {columns.map((c) => (
                            <Cell
                              key={c.key}
                              role="cell"
                              className={cellClass(c)}
                              title={c.cellTitle?.(r)}
                            >
                              {c.cell(r)}
                            </Cell>
                          ))}
                        </div>
                      ))}
                    </Fragment>
                  );
                })}
                <div className="row foot" role="row">
                  {columns.map((c) => (
                    <Cell
                      key={c.key}
                      role="cell"
                      className={cellClass(c)}
                    >
                      {footer[c.key]}
                    </Cell>
                  ))}
                </div>
              </Grid>
            </Scroll>
          )}
        </div>
      )}

      {ledger.adjustments.length > 0 && (
        <AdjustmentsCard adjustments={ledger.adjustments} />
      )}
    </div>
  );
}

/* ---------- 인쇄(A4 가로) ---------- */

const printOnly = css`
  @media screen {
    .ledger-report {
      display: none;
    }
  }

  @media print {
    @page {
      size: A4 landscape;
      margin: 10mm 8mm;
    }

    body {
      background: #fff !important;
    }

    body > *:not(.ledger-report) {
      display: none !important;
    }
  }
`;

const Paper = styled.div`
  color: #111;
  font-size: 7pt;
  line-height: 1.35;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;

  h2 {
    margin: 12px 0 4px;
    font-size: 10pt;
    break-after: avoid;
  }

  h1 {
    margin: 0 0 6px;
    padding: 4px 6px;
    font-size: 12pt;
    background: #c6e5b3;
    border: 1px solid #888;
  }

  table {
    width: 100%;
    border-collapse: collapse;
  }

  thead {
    display: table-header-group;
  }

  tr {
    break-inside: avoid;
  }

  th,
  td {
    padding: 2px 3px;
    border: 1px solid #999;
    text-align: center;
    white-space: nowrap;
  }

  th {
    background: #dbe3ee;
    font-weight: 700;
    /* 칸이 많아 머리줄은 두 줄로 접어 A4 가로 폭에 맞춤 */
    white-space: normal;
    word-break: keep-all;
  }

  td.left {
    text-align: left;
    white-space: normal;
  }

  td.fold {
    white-space: normal;
    word-break: keep-all;
  }

  .name {
    min-width: 150px;
  }

  td.num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  tr.vat-in td {
    background: #fdf0e6;
  }

  /* 부품 제목 줄이 쪽 맨 아래에 혼자 남지 않게 */
  tr.group {
    break-after: avoid;
  }

  tr.group td {
    border-top: 1.5px solid #555;
  }

  tr.group td,
  tfoot td {
    font-weight: 700;
    background: #f1f3f5;
  }
`;

/**
 * 현장 대장과 같은 칸 순서로 인쇄. 인쇄 창을 여는 동안만 그림.
 * 인쇄는 쪽마다 머리줄이 다시 나와야 해서(thead) 화면과 달리 table로 둠
 */
export function LedgerReport({
  ledger: { rows, adjustments },
  periodLabel,
}: {
  ledger: LedgerResult;
  periodLabel: string;
}) {
  const sum = ledgerTotals(rows);
  return createPortal(
    <div className="ledger-report">
      <Global styles={printOnly} />
      <Paper>
        <h1>부품 입출고 관리대장 | {periodLabel}</h1>
        <table>
          <thead>
            <tr>
              <th>순번</th>
              <th>입고일자</th>
              <th>업체명</th>
              <th>품번</th>
              <th className="name">품명</th>
              <th>적힌 단가(원)</th>
              <th>구분</th>
              <th>공급가 단가</th>
              <th>부가세 단가</th>
              <th>부가세 포함 단가</th>
              <th>이월</th>
              <th>입고량</th>
              <th>출고량</th>
              <th>조정</th>
              <th>재고량</th>
              <th>입고액</th>
              <th>재고액</th>
              <th>차량번호</th>
              <th>사용일자</th>
              <th>입고 문서</th>
              <th>출고 문서</th>
            </tr>
          </thead>
          <tbody>
            {groupLedgerRows(rows).map((g) => (
              <Fragment key={g.key}>
                <tr className="group">
                  <td colSpan={4}>부품 합계</td>
                  <td className="left">{g.name}</td>
                  <td colSpan={5}>{g.codes || "표준코드 없음"}</td>
                  <td>{formatNumber(g.total.carriedQty)}</td>
                  <td>{formatNumber(g.total.inQty)}</td>
                  <td>{formatNumber(g.total.outQty)}</td>
                  <td>{g.total.adjustedQty || ""}</td>
                  <td>{formatNumber(g.total.stockQty)}</td>
                  <td className="num">{formatNumber(g.total.inAmount)}</td>
                  <td className="num">{formatNumber(g.total.stockAmount)}</td>
                  <td colSpan={4} />
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.key} className={r.vatIncluded ? "vat-in" : undefined}>
                    <td>{r.seq}</td>
                    <td>{formatInDay(r)}</td>
                    <td className="fold">{r.vendorName}</td>
                    <td className="fold">{r.partNo}</td>
                    <td className="left">
                      {r.name}
                      {r.rawName && ` (서류: ${r.rawName})`}
                    </td>
                    <td className="num">{formatNumber(r.inputPrice)}</td>
                    <td className="fold">{formatVatKind(r) || "-"}</td>
                    <td className="num">{formatNumber(r.supplyPrice)}</td>
                    <td className="num">{formatNumber(r.vatPrice)}</td>
                    <td className="num">{formatNumber(r.priceWithVat)}</td>
                    <td>{r.carriedQty || ""}</td>
                    <td>{r.inQty}</td>
                    <td>{r.outQty}</td>
                    <td>{r.adjustedQty || ""}</td>
                    <td>{r.stockQty}</td>
                    <td className="num">{formatNumber(r.inAmount)}</td>
                    <td className="num">{formatNumber(r.stockAmount)}</td>
                    <td className="left">{formatPlates(r.uses, true)}</td>
                    <td className="fold">{formatUseDays(r.uses)}</td>
                    <td>{r.docNo || "-"}</td>
                    <td>
                      {outDocuments(r.uses).map((d) => (
                        <div key={d.id}>{d.docNo}</div>
                      ))}
                    </td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={10}>합계</td>
              <td>{formatNumber(sum.carriedQty)}</td>
              <td>{formatNumber(sum.inQty)}</td>
              <td>{formatNumber(sum.outQty)}</td>
              <td>{formatNumber(sum.adjustedQty)}</td>
              <td>{formatNumber(sum.stockQty)}</td>
              <td className="num">{formatNumber(sum.inAmount)}</td>
              <td className="num">{formatNumber(sum.stockAmount)}</td>
              <td colSpan={4} />
            </tr>
          </tfoot>
        </table>
        {adjustments.length > 0 && (
          <>
            <h2>재고 조정 내역</h2>
            <table>
              <thead>
                <tr>
                  <th>조정일</th>
                  <th>표준코드</th>
                  <th>품명</th>
                  <th>조정 수량</th>
                  <th>사유</th>
                  <th>고친 사람</th>
                </tr>
              </thead>
              <tbody>
                {adjustments.map((a) => (
                  <tr key={a.id}>
                    <td>{a.day}</td>
                    <td>{a.partCode}</td>
                    <td className="left">{a.partName}</td>
                    <td>{a.quantity > 0 ? `+${a.quantity}` : a.quantity}</td>
                    <td className="left">{a.reason}</td>
                    <td>{a.adjustedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Paper>
    </div>,
    document.body,
  );
}
