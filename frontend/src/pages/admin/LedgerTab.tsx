import { css, Global } from "@emotion/react";
import styled from "@emotion/styled";
import { type ReactNode, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { Card, CardBody } from "@/components/ui/Card";
import { Input } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { EmptyState, ErrorState, Loading } from "@/components/ui/States";
import { formatNumber, formatWon } from "@/lib/format";
import {
  formatPlates,
  formatUseDays,
  type LedgerResult,
  type LedgerRow,
} from "@/lib/ledger";
import { thinScrollbar } from "@/styles/scrollbar";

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

/** 표 안에서만 세로·가로 스크롤 → 머리줄·합계줄과 앞 3칸이 붙어 있음 */
const Scroll = styled.div`
  max-height: calc(100vh - 240px);
  min-height: 320px;
  overflow: auto;
  border: 1px solid ${({ theme }) => theme.status.neutral.border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: #fff;
  box-shadow: ${({ theme }) => theme.shadow.card};

  ${thinScrollbar}
`;

/** 대장 칸: 머리줄 이름, 너비, 정렬, 그리는 법. 앞 3칸(pin)은 가로로 넘겨도 고정 */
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
  { key: "day", label: "입고일자", width: 104, pin: true, cell: (r) => r.day },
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
    key: "partNo",
    label: "품번",
    width: 132,
    clip: true,
    cell: (r) => r.partNo || "-",
    cellTitle: (r) => r.partNo || undefined,
  },
  {
    key: "name",
    label: "품명",
    width: 240,
    wrap: true,
    cell: (r) => (
      <>
        {r.name}
        {r.partCode && <small>{r.partCode}</small>}
      </>
    ),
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
    cell: (r) => (r.vatIncluded ? "부가세 포함" : "부가세 별도"),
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
    key: "stock",
    label: "재고량",
    width: 68,
    align: "right",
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
    label: "문서번호",
    width: 124,
    hint: "누르면 원본 서류가 열립니다",
    cell: (r) => (
      <Link to={`/admin/review/${r.documentId}`} className="doc-no">
        {r.docNo}
      </Link>
    ),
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
    background: ${({ theme }) => theme.colors.primarySoft};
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

  /* 마지막 고정 칸 오른쪽에 굵은 선(넘긴 칸과 구분) */
  &.pin-edge {
    box-shadow: 2px 0 0 ${({ theme }) => theme.colors.border};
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

  .head > & {
    ${({ theme }) => theme.typography.tag}
    font-weight: 700;
    background: ${({ theme }) => theme.colors.surface};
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

function totals(rows: LedgerRow[]) {
  return rows.reduce(
    (s, r) => ({
      inQty: s.inQty + r.inQty,
      outQty: s.outQty + r.outQty,
      stockQty: s.stockQty + r.stockQty,
      inAmount: s.inAmount + r.inAmount,
      stockAmount: s.stockAmount + r.stockAmount,
    }),
    { inQty: 0, outQty: 0, stockQty: 0, inAmount: 0, stockAmount: 0 },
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
    return (ledger?.rows ?? []).filter(
      (r) =>
        (!stockOnly || r.stockQty > 0) &&
        (!q ||
          [
            r.vendorName,
            r.partNo,
            r.name,
            r.partCode ?? "",
            formatPlates(r.uses),
          ].some((v) => v.toLowerCase().includes(q))),
    );
  }, [ledger, query, stockOnly]);

  if (documentCount === 0)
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

  const all = totals(ledger.rows);
  const sum = totals(rows);
  const filtered = rows.length !== ledger.rows.length;
  const footer: Record<string, ReactNode> = {
    day: filtered ? "찾은 결과 합계" : "합계",
    in: formatNumber(sum.inQty),
    out: formatNumber(sum.outQty),
    stock: formatNumber(sum.stockQty),
    inAmount: formatNumber(sum.inAmount),
    stockAmount: formatNumber(sum.stockAmount),
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Tiles>
        <Tile>
          <span>입고</span>
          <strong>{formatNumber(ledger.rows.length)}건</strong>
        </Tile>
        <Tile>
          <span>입고액</span>
          <strong>{formatWon(all.inAmount)}</strong>
        </Tile>
        <Tile>
          <span>대장에 붙인 출고</span>
          <strong>{formatNumber(all.outQty)}개</strong>
        </Tile>
        <Tile>
          <span>남은 재고액</span>
          <strong>{formatWon(all.stockAmount)}</strong>
        </Tile>
      </Tiles>

      {(ledger.unmatchedQty > 0 || ledger.uncodedRows > 0) && (
        <Notes>
          {ledger.unmatchedQty > 0 && (
            <li>
              <Icon name="alert" size={14} />
              재고보다 많이 나가 어느 입고에도 붙이지 못한 출고가{" "}
              {formatNumber(ledger.unmatchedQty)}개 있습니다. 재고 현황에서 음수
              재고를 확인하세요.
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
              placeholder="업체·품번·품명·차량번호 찾기"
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
                <EmptyState>조건에 맞는 입고가 없습니다.</EmptyState>
              </CardBody>
            </Card>
          ) : (
            <Scroll tabIndex={0}>
              <Grid
                role="table"
                aria-label={`입출고 대장 ${periodLabel}`}
                aria-rowcount={rows.length + 2}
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
                {rows.map((r) => (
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
  font-size: 7.5pt;
  line-height: 1.35;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;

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
    padding: 2px 4px;
    border: 1px solid #999;
    text-align: center;
    white-space: nowrap;
  }

  th {
    background: #dbe3ee;
    font-weight: 700;
  }

  td.left {
    text-align: left;
    white-space: normal;
  }

  td.num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  tr.vat-in td {
    background: #fdf0e6;
  }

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
  rows,
  periodLabel,
}: {
  rows: LedgerRow[];
  periodLabel: string;
}) {
  const sum = totals(rows);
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
              <th>품명</th>
              <th>적힌 단가(원)</th>
              <th>구분</th>
              <th>공급가 단가</th>
              <th>부가세 단가</th>
              <th>부가세 포함 단가</th>
              <th>입고량</th>
              <th>출고량</th>
              <th>재고량</th>
              <th>입고액</th>
              <th>재고액</th>
              <th>차량번호</th>
              <th>사용일자</th>
              <th>문서번호</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={r.vatIncluded ? "vat-in" : undefined}>
                <td>{r.seq}</td>
                <td>{r.day}</td>
                <td>{r.vendorName}</td>
                <td>{r.partNo}</td>
                <td className="left">{r.name}</td>
                <td className="num">{formatNumber(r.inputPrice)}</td>
                <td>{r.vatIncluded ? "부가세 포함" : "부가세 별도"}</td>
                <td className="num">{formatNumber(r.supplyPrice)}</td>
                <td className="num">{formatNumber(r.vatPrice)}</td>
                <td className="num">{formatNumber(r.priceWithVat)}</td>
                <td>{r.inQty}</td>
                <td>{r.outQty}</td>
                <td>{r.stockQty}</td>
                <td className="num">{formatNumber(r.inAmount)}</td>
                <td className="num">{formatNumber(r.stockAmount)}</td>
                <td className="left">{formatPlates(r.uses, true)}</td>
                <td>{formatUseDays(r.uses)}</td>
                <td>{r.docNo}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={10}>합계</td>
              <td>{formatNumber(sum.inQty)}</td>
              <td>{formatNumber(sum.outQty)}</td>
              <td>{formatNumber(sum.stockQty)}</td>
              <td className="num">{formatNumber(sum.inAmount)}</td>
              <td className="num">{formatNumber(sum.stockAmount)}</td>
              <td colSpan={3} />
            </tr>
          </tfoot>
        </table>
      </Paper>
    </div>,
    document.body,
  );
}
