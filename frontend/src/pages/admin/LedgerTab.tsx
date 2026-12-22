import { css, Global } from "@emotion/react";
import styled from "@emotion/styled";
import { Fragment, type ReactNode, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { AdjustQty } from "@/components/domain/Move";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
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

/** 표 안에서만 세로·가로 스크롤 → 머리줄·합계줄과 앞 4칸(품명까지)이 붙어 있음 */
const Scroll = styled.div`
  max-height: calc(100vh - 240px - ${({ theme }) => theme.layout.pageTabsHeight});
  min-height: 320px;
  overflow: auto;
  border: 1px solid ${({ theme }) => theme.status.neutral.border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: #fff;
  box-shadow: ${({ theme }) => theme.shadow.card};

  ${thinScrollbar}
`;

/** 대장 칸: 머리줄 이름, 너비, 정렬, 그리는 법. 앞 4칸(pin)은 가로로 넘겨도 고정(좁은 화면은 품명만). 고정 폭을 줄이려고 품번은 품명 뒤에 둠(인쇄·CSV는 현장 대장 순서) */
interface Column {
  key: string;
  label: string;
  width: number;
  align?: "right" | "center";
  /** 칸 이름에 마우스를 올리면 나오는 설명 */
  hint?: string;
  pin?: boolean;
  /** 글이 넘치면 한 줄로 자르고 마우스를 올리면 전체 */
  clip?: boolean;
  /** 여러 줄로 감쌈(품명) */
  wrap?: boolean;
  cell: (r: LedgerRow) => ReactNode;
  /** 마우스를 올리면 나오는 칸 전체 글(잘리는 칸) */
  cellTitle?: (r: LedgerRow) => string | undefined;
}

const COLUMNS: Column[] = [
  {
    key: "seq",
    label: "순번",
    width: 44,
    align: "center",
    pin: true,
    cell: (r) => r.seq,
  },
  { key: "day", label: "입고일자", width: 104, pin: true, cell: formatInDay },
  {
    key: "vendor",
    label: "업체명",
    width: 120,
    pin: true,
    clip: true,
    cell: (r) => r.vendorName || "-",
    cellTitle: (r) => r.vendorName || undefined,
  },
  {
    key: "name",
    label: "품명",
    width: 220,
    pin: true,
    wrap: true,
    cell: (r) => (
      <>
        {r.name}
        {r.rawName && <small>서류 이름: {r.rawName}</small>}
        {r.partCode && <small>{r.partCode}</small>}
      </>
    ),
  },
  {
    key: "partNo",
    label: "품번",
    width: 132,
    clip: true,
    cell: (r) => r.partNo || "-",
    cellTitle: (r) => r.partNo || undefined,
  },
  {
    key: "input",
    label: "적힌 단가",
    width: 92,
    align: "right",
    hint: "서류에 적힌 단가 그대로",
    cell: (r) => formatNumber(r.inputPrice),
  },
  {
    key: "method",
    label: "구분",
    width: 96,
    hint: "적힌 단가에 부가세가 들어 있는지",
    cell: (r) => formatVatKind(r) || "-",
  },
  {
    key: "supply",
    label: "공급가",
    width: 88,
    align: "right",
    hint: "부가세를 뺀 단가",
    cell: (r) => formatNumber(r.supplyPrice),
  },
  {
    key: "vat",
    label: "부가세",
    width: 76,
    align: "right",
    cell: (r) => formatNumber(r.vatPrice),
  },
  {
    key: "withVat",
    label: "포함 단가",
    width: 92,
    align: "right",
    hint: "공급가 + 부가세. 입고액·재고액은 이 단가로 계산",
    cell: (r) => formatNumber(r.priceWithVat),
  },
  {
    key: "carried",
    label: "이월",
    width: 64,
    align: "right",
    hint: "기간이 시작될 때 이미 있던 수량",
    cell: (r) => (r.carriedQty ? formatNumber(r.carriedQty) : ""),
  },
  {
    key: "in",
    label: "입고량",
    width: 68,
    align: "right",
    cell: (r) => formatNumber(r.inQty),
  },
  {
    key: "out",
    label: "출고량",
    width: 68,
    align: "right",
    cell: (r) => formatNumber(r.outQty),
  },
  {
    key: "adjusted",
    label: "조정",
    width: 64,
    align: "right",
    hint: "서버 관리자가 실물에 맞춰 고친 수량. 줄인 수량은 먼저 들어온 것부터 뺌",
    cell: (r) => (r.adjustedQty ? <AdjustQty value={r.adjustedQty} /> : ""),
  },
  {
    key: "stock",
    label: "재고량",
    width: 68,
    align: "right",
    hint: "이월 + 입고량 − 출고량 + 조정",
    cell: (r) => <b>{formatNumber(r.stockQty)}</b>,
  },
  {
    key: "inAmount",
    label: "입고액",
    width: 104,
    align: "right",
    hint: "포함 단가 × 입고",
    cell: (r) => formatNumber(r.inAmount),
  },
  {
    key: "stockAmount",
    label: "재고액",
    width: 104,
    align: "right",
    hint: "포함 단가 × 남은 재고",
    cell: (r) => formatNumber(r.stockAmount),
  },
  {
    key: "plates",
    label: "차량번호",
    width: 150,
    clip: true,
    cell: (r) => formatPlates(r.uses, true),
    cellTitle: (r) => formatPlates(r.uses) || undefined,
  },
  {
    key: "days",
    label: "사용일자",
    width: 130,
    clip: true,
    cell: (r) => formatUseDays(r.uses),
    cellTitle: (r) => formatUseDays(r.uses) || undefined,
  },
  {
    key: "source",
    label: "입고 문서",
    width: 124,
    hint: "누르면 원본 입고 서류가 열립니다",
    cell: (r) =>
      r.documentId == null ? (
        "-"
      ) : (
        <Link to={`/admin/review/${r.documentId}`} className="doc-no">
          {r.docNo}
        </Link>
      ),
  },
  {
    key: "outDocs",
    label: "출고 문서",
    width: 124,
    wrap: true,
    hint: "이 줄에서 나간 출고 서류. 누르면 원본이 열립니다",
    cell: (r) =>
      r.uses.length === 0
        ? "-"
        : outDocuments(r.uses).map((d) => (
            <Link key={d.id} to={`/admin/review/${d.id}`} className="doc-no">
              {d.docNo}
            </Link>
          )),
  },
];

const TEMPLATE = COLUMNS.map((c) => `${c.width}px`).join(" ");
/** 고정 칸의 왼쪽 위치(앞 칸 너비 합) */
const PIN_LEFT = COLUMNS.map((_, i) =>
  COLUMNS.slice(0, i).reduce((sum, c) => sum + c.width, 0),
);
const LAST_PIN = COLUMNS.findLastIndex((c) => c.pin);

/** div 격자 표. 줄마다 같은 칸 너비(TEMPLATE)라 칸이 세로로 맞음 */
const Grid = styled.div`
  width: max-content;
  min-width: 100%;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.text};
`;

const Row = styled.div`
  display: grid;
  grid-template-columns: ${TEMPLATE};

  &.head {
    position: sticky;
    top: 0;
    z-index: 2;
  }

  &.foot {
    position: sticky;
    bottom: 0;
    z-index: 2;
  }

  &.body:hover > div {
    background: ${({ theme }) => theme.colors.canvas};
  }
`;

const Cell = styled.div`
  display: flex;
  align-items: center;
  min-width: 0;
  padding: 8px 10px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border};
  border-right: 1px solid ${({ theme }) => theme.colors.border};
  background: #fff;
  white-space: nowrap;

  &.right {
    justify-content: flex-end;
    font-variant-numeric: tabular-nums;
  }

  &.center {
    justify-content: center;
  }

  &.pin {
    position: sticky;
    z-index: 1;
  }

  /* 좁은 화면(나란히 보기 등)에서 앞 4칸을 다 고정하면 나머지 칸이 안 보여서 품명만 고정 */
  &.pin:not(.pin-edge) {
    ${({ theme }) => theme.breakpoints.mobile} {
      position: static;
    }
  }

  /* 마지막 고정 칸 오른쪽에 굵은 선(넘긴 칸과 구분) */
  &.pin-edge {
    box-shadow: 2px 0 0 ${({ theme }) => theme.colors.border};

    ${({ theme }) => theme.breakpoints.mobile} {
      /* 앞 칸이 고정되지 않으니 맨 왼쪽에 붙임(칸마다 준 style의 left를 덮음) */
      left: 0 !important;
    }
  }

  /* 넘치는 글은 한 줄로 자름(차량번호·사용일자 등) */
  .ellipsis {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &.wrap {
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    white-space: normal;
    word-break: keep-all;

    small {
      ${({ theme }) => theme.typography.caption}
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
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

  a {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: ${({ theme }) => theme.colors.primary};
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  /* 문서번호(D261206-003)는 고정폭 숫자로 */
  a.doc-no {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
`;

function cellClass(c: Column, i: number) {
  return [
    c.align,
    c.pin && "pin",
    i === LAST_PIN && "pin-edge",
    c.wrap && "wrap",
  ]
    .filter(Boolean)
    .join(" ");
}

const pinStyle = (c: Column, i: number) =>
  c.pin ? { left: PIN_LEFT[i] } : undefined;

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
                role="table"
                aria-label={`입출고 대장 ${periodLabel}`}
                aria-rowcount={rows.length + groups.length + 2}
              >
                <Row className="head" role="row">
                  {COLUMNS.map((c, i) => (
                    <Cell
                      key={c.key}
                      role="columnheader"
                      className={cellClass({ ...c, wrap: false }, i)}
                      style={pinStyle(c, i)}
                      title={c.hint}
                    >
                      {c.label}
                    </Cell>
                  ))}
                </Row>
                {groups.map((g) => {
                  const cells: Record<string, ReactNode> = {
                    day: "부품 합계",
                    name: (
                      <>
                        {g.name}
                        <small>{g.codes || "표준코드 없음"}</small>
                      </>
                    ),
                    ...totalCells(g.total),
                  };
                  return (
                    <Fragment key={g.key}>
                      <Row className="group" role="row">
                        {COLUMNS.map((c, i) => (
                          <Cell
                            key={c.key}
                            role="cell"
                            className={cellClass(c, i)}
                            style={pinStyle(c, i)}
                          >
                            {cells[c.key]}
                          </Cell>
                        ))}
                      </Row>
                      {g.rows.map((r) => (
                        <Row key={r.key} className="body" role="row">
                          {COLUMNS.map((c, i) => (
                            <Cell
                              key={c.key}
                              role="cell"
                              className={cellClass(c, i)}
                              style={pinStyle(c, i)}
                              title={c.cellTitle?.(r)}
                            >
                              {c.clip ? (
                                <span className="ellipsis">{c.cell(r)}</span>
                              ) : (
                                c.cell(r)
                              )}
                            </Cell>
                          ))}
                        </Row>
                      ))}
                    </Fragment>
                  );
                })}
                <Row className="foot" role="row">
                  {COLUMNS.map((c, i) => (
                    <Cell
                      key={c.key}
                      role="cell"
                      className={cellClass({ ...c, wrap: false }, i)}
                      style={pinStyle(c, i)}
                    >
                      {footer[c.key]}
                    </Cell>
                  ))}
                </Row>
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
