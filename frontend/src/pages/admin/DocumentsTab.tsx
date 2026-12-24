import { css, Global } from '@emotion/react'
import styled from '@emotion/styled'
import { useMemo } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { Card, CardBody } from '@/components/ui/Card'
import { Input } from '@/components/ui/Field'
import { Segmented } from '@/components/ui/Segmented'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState } from '@/components/ui/States'
import { formatNumber } from '@/lib/format'
import {
  DOCUMENT_KIND_LABEL,
  type DocumentFilter,
  type DocumentKind,
  documentFilterLabel,
  documentTotals,
  filterDocuments,
  vatOf,
} from '@/lib/documents'
import { thinScrollbar } from '@/styles/scrollbar'
import type { SettlementDocument } from '@/types/domain'

/* ---------- 화면 ---------- */

const Filters = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 12px;

  input[type='search'] {
    width: 280px;
  }

  .count {
    margin-left: auto;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

/** 문서번호·일자·구분·거래처·차량번호·공급가액·부가세·입고 금액 */
const COLS = '124px 96px 52px minmax(120px, 1fr) 100px 104px 92px 112px'
/** 좁을 때: 차량번호는 거래처 칸에, 공급가액·부가세는 입고 금액 아래에 적음 */
const NARROW_COLS = '124px 96px 52px minmax(0, 1fr) 136px'
/** 아주 좁을 때(메뉴를 편 좁은 창, 좁은 나란히 보기): 일자·구분도 문서번호 아래에 적음 */
const TIGHT_COLS = '116px minmax(0, 1fr) 132px'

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
`

const Grid = styled.div`
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.text};

  .row {
    display: grid;
    grid-template-columns: ${COLS};
  }

  .row > div {
    display: flex;
    align-items: center;
    min-width: 0;
    padding: 8px 10px;
    border-bottom: 1px solid ${({ theme }) => theme.colors.border};
    border-right: 1px solid ${({ theme }) => theme.colors.border};
    background: #fff;
    white-space: nowrap;
  }

  .row > div:last-of-type {
    border-right: 0;
  }

  .head {
    position: sticky;
    top: 0;
    z-index: 1;
  }

  .head > div {
    ${({ theme }) => theme.typography.tag}
    font-weight: 700;
    background: ${({ theme }) => theme.colors.surface};
  }

  .foot {
    position: sticky;
    bottom: 0;
    z-index: 1;
  }

  .foot > div {
    font-weight: 700;
    background: ${({ theme }) => theme.colors.surface};
    border-top: 1px solid ${({ theme }) => theme.colors.borderStrong};
    border-bottom: 0;
  }

  .body:hover > div {
    background: ${({ theme }) => theme.colors.primarySoft};
  }

  .right {
    justify-content: flex-end;
    font-variant-numeric: tabular-nums;
  }

  .center {
    justify-content: center;
  }

  .ellipsis {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .foot > .label {
    grid-column: 1 / 6;
  }

  .row > .amount {
    flex-direction: column;
    align-items: flex-end;
    justify-content: center;
  }

  .narrow-only,
  .tight-only {
    display: none;
  }

  small {
    ${({ theme }) => theme.typography.caption}
    font-weight: 400;
    color: ${({ theme }) => theme.colors.textMuted};
  }

  /* 창이 아니라 이 표의 폭을 봄(나란히 보기 포함) */
  @container (max-width: 819px) {
    .row {
      grid-template-columns: ${NARROW_COLS};
    }

    .row > .wide-only {
      display: none;
    }

    .narrow-only {
      display: inline;
    }

    .foot > .label {
      grid-column: 1 / 5;
    }
  }

  @container (max-width: 519px) {
    .row {
      grid-template-columns: ${TIGHT_COLS};
    }

    .row > .roomy-only {
      display: none;
    }

    .tight-only {
      display: block;
    }

    .foot > .label {
      grid-column: 1 / 3;
    }
  }

  a {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: ${({ theme }) => theme.colors.primary};
    text-decoration: underline;
    text-underline-offset: 3px;
  }
`

/** 좁을 때 입고 금액 아래에 적는 공급가액·부가세 */
function AmountParts({ supply, vat }: { supply: number | null; vat: number | null }) {
  return (
    <>
      {supply != null && <small className="narrow-only">공급가액 {formatNumber(supply)}</small>}
      {vat != null && <small className="narrow-only">부가세 {formatNumber(vat)}</small>}
    </>
  )
}

interface DocumentsTabProps {
  documents: SettlementDocument[]
  periodLabel: string
  /** 구분·찾기 조건. 내려받기도 같은 조건을 써서 장부 화면이 들고 있음 */
  filter: DocumentFilter
  onFilterChange: (filter: DocumentFilter) => void
}

/** 장부 > 증빙 문서: 기간 안 승인 문서 목록. 문서번호를 누르면 원본(검토 화면) */
export function DocumentsTab({ documents, periodLabel, filter, onFilterChange }: DocumentsTabProps) {
  const { kind, query } = filter
  const counts: Record<DocumentKind, number> = {
    ALL: documents.length,
    IN: documents.filter((d) => d.direction === 'IN').length,
    OUT: documents.filter((d) => d.direction === 'OUT').length,
  }
  const rows = useMemo(() => filterDocuments(documents, filter), [documents, filter])

  if (documents.length === 0)
    return (
      <Card>
        <CardBody>
          <EmptyState>{periodLabel}에 승인된 문서가 없습니다.</EmptyState>
        </CardBody>
      </Card>
    )

  const sum = documentTotals(rows)
  const filtered = rows.length !== documents.length
  const money = (v: number | null) => (v == null ? '' : formatNumber(v))

  return (
    <>
      <Filters>
        <Segmented role="group" aria-label="문서 구분">
          {(['ALL', 'IN', 'OUT'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => onFilterChange({ ...filter, kind: k })}>
              {DOCUMENT_KIND_LABEL[k]}
              <span>{formatNumber(counts[k])}</span>
            </button>
          ))}
        </Segmented>
        <Input
          type="search"
          placeholder="문서번호·거래처·차량번호 찾기"
          aria-label="증빙 문서 찾기"
          value={query}
          onChange={(e) => onFilterChange({ ...filter, query: e.target.value })}
        />
        <span className="count">{formatNumber(rows.length)}건</span>
      </Filters>

      <Paginated items={rows} resetKey={`${periodLabel}|${kind}|${query}`}>
        {(pageRows) => (
          <Scroll>
            <Grid role="table" aria-label={`${periodLabel} 증빙 문서`}>
              <div className="row head" role="row">
                <div role="columnheader" title="누르면 원본 서류가 열립니다">
                  문서번호
                </div>
                <div role="columnheader" className="roomy-only">
                  일자
                </div>
                <div role="columnheader" className="center roomy-only">
                  구분
                </div>
                <div role="columnheader">
                  거래처<span className="narrow-only">&nbsp;/ 차량번호</span>
                </div>
                <div role="columnheader" className="wide-only">
                  차량번호
                </div>
                <div role="columnheader" className="right wide-only" title="부가세 별도 금액">
                  공급가액
                </div>
                <div role="columnheader" className="right wide-only">
                  부가세
                </div>
                <div role="columnheader" className="right" title="부가세 포함 총액">
                  입고 금액
                </div>
              </div>

              {rows.length === 0 ? (
                <div className="row" role="row">
                  <div role="cell" style={{ gridColumn: '1 / -1', justifyContent: 'center', padding: 32 }}>
                    찾는 문서가 없습니다.
                  </div>
                </div>
              ) : (
                pageRows.map((d) => (
                  <div key={d.id} className="row body" role="row">
                    <div role="cell">
                      <div>
                        <Link to={`/admin/review/${d.id}`}>{d.docNo}</Link>
                        <small className="tight-only">
                          {d.day} {d.direction === 'IN' ? '입고' : '출고'}
                        </small>
                      </div>
                    </div>
                    <div role="cell" className="roomy-only">
                      {d.day}
                    </div>
                    <div role="cell" className="center roomy-only">
                      {d.direction === 'IN' ? '입고' : '출고'}
                    </div>
                    <div role="cell" title={d.vendorName ?? undefined}>
                      <span className="ellipsis">
                        {d.vendorName}
                        <span className="narrow-only">
                          {d.vendorName && d.plateNo && ' / '}
                          {d.plateNo}
                        </span>
                      </span>
                    </div>
                    <div role="cell" className="wide-only">
                      {d.plateNo}
                    </div>
                    <div role="cell" className="right wide-only">
                      {money(d.supply)}
                    </div>
                    <div role="cell" className="right wide-only">
                      {money(vatOf(d))}
                    </div>
                    <div role="cell" className="right amount">
                      {money(d.amount)}
                      <AmountParts supply={d.supply} vat={vatOf(d)} />
                    </div>
                  </div>
                ))
              )}

              <div className="row foot" role="row">
                <div role="cell" className="label">
                  {filtered ? '찾은 결과 합계' : '합계'}
                </div>
                <div role="cell" className="right wide-only">
                  {formatNumber(sum.supply)}
                </div>
                <div role="cell" className="right wide-only">
                  {formatNumber(sum.vat)}
                </div>
                <div role="cell" className="right amount">
                  {formatNumber(sum.amount)}
                  <AmountParts supply={sum.supply} vat={sum.vat} />
                </div>
              </div>
            </Grid>
          </Scroll>
        )}
      </Paginated>
    </>
  )
}

/* ---------- 인쇄(A4 세로) ---------- */

const printOnly = css`
  @media screen {
    .documents-report {
      display: none;
    }
  }

  @media print {
    @page {
      size: A4;
      margin: 12mm 10mm;
    }

    body {
      background: #fff !important;
    }

    body > *:not(.documents-report) {
      display: none !important;
    }
  }
`

const Paper = styled.div`
  color: #111;
  font-size: 8.5pt;
  line-height: 1.4;

  h1 {
    margin: 0 0 4px;
    font-size: 14pt;
  }

  p {
    margin: 0 0 8px;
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
    padding: 3px 5px;
    border: 1px solid #999;
    text-align: left;
    white-space: nowrap;
  }

  th {
    background: #eef1f5;
  }

  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  tfoot td {
    font-weight: 700;
    background: #f1f3f5;
  }
`

/** 화면에 보이는 문서만 인쇄. 쪽마다 머리줄이 다시 나와야 해서 table로 둠 */
export function DocumentsReport({ documents, periodLabel, filter }: Omit<DocumentsTabProps, 'onFilterChange'>) {
  const rows = filterDocuments(documents, filter)
  const total = documentTotals(rows)
  const conditions = documentFilterLabel(filter)
  const money = (v: number | null) => (v == null ? '' : formatNumber(v))
  return createPortal(
    <div className="documents-report">
      <Global styles={printOnly} />
      <Paper>
        <h1>증빙 문서 목록</h1>
        <p>
          {periodLabel} · 승인 문서 {formatNumber(rows.length)}건{conditions && ` · ${conditions}`}
        </p>
        <table>
          <thead>
            <tr>
              <th>문서번호</th>
              <th>일자</th>
              <th>구분</th>
              <th>거래처</th>
              <th>차량번호</th>
              <th className="num">공급가액</th>
              <th className="num">부가세</th>
              <th className="num">입고 금액</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d.id}>
                <td>{d.docNo}</td>
                <td>{d.day}</td>
                <td>{d.direction === 'IN' ? '입고' : '출고'}</td>
                <td>{d.vendorName ?? ''}</td>
                <td>{d.plateNo ?? ''}</td>
                <td className="num">{money(d.supply)}</td>
                <td className="num">{money(vatOf(d))}</td>
                <td className="num">{money(d.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={5}>{rows.length === documents.length ? '합계' : '찾은 결과 합계'}</td>
              <td className="num">{formatNumber(total.supply)}</td>
              <td className="num">{formatNumber(total.vat)}</td>
              <td className="num">{formatNumber(total.amount)}</td>
            </tr>
          </tfoot>
        </table>
      </Paper>
    </div>,
    document.body,
  )
}
