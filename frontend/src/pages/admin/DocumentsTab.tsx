import { css, Global } from '@emotion/react'
import styled from '@emotion/styled'
import { useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { DirectionFilter } from '@/components/domain/DirectionFilter'
import { DirectionLabel } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input, Toolbar } from '@/components/ui/Field'
import { FilterGroup } from '@/components/ui/FilterChips'
import { FilterActions, ListSummary, SearchBox } from '@/components/ui/ListFilters'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState } from '@/components/ui/States'
import { ClickableRow, Table, TableWrap } from '@/components/ui/Table'
import { formatNumber } from '@/lib/format'
import {
  DOCUMENT_KIND_LABEL,
  type DocumentFilter,
  documentFilterLabel,
  documentTotals,
  filterDocuments,
  vatOf,
} from '@/lib/documents'
import type { SettlementDocument } from '@/types/domain'

/* ---------- 화면 ---------- */

/** 표 맨 아래 합계 */
const TotalRow = styled.tr`
  td {
    font-weight: 700;
    background: ${({ theme }) => theme.colors.surface};
    border-top: 1px solid ${({ theme }) => theme.colors.borderStrong};
    border-bottom: 0;
  }
`

interface DocumentsTabProps {
  documents: SettlementDocument[]
  periodLabel: string
  /** 구분·찾기 조건. 내려받기도 같은 조건을 써서 장부 화면이 들고 있음 */
  filter: DocumentFilter
  onFilterChange: (filter: DocumentFilter) => void
  onRefresh: () => void
}

/** 장부 > 증빙 문서: 기간 안 승인 문서 목록. 문서 검토 목록과 같은 모양. 줄을 누르면 원본(검토 화면) */
export function DocumentsTab({ documents, periodLabel, filter, onFilterChange, onRefresh }: DocumentsTabProps) {
  const navigate = useNavigate()
  const { kind, query } = filter
  const rows = useMemo(() => filterDocuments(documents, filter), [documents, filter])

  const sum = documentTotals(rows)
  const money = (v: number | null) => (v == null ? '' : formatNumber(v))

  return (
    <Card>
      <div style={{ padding: 16 }}>
        <Toolbar>
          <SearchBox>
            <Input
              type="search"
              placeholder="문서번호·거래처·차량번호 검색"
              aria-label="증빙 문서 검색"
              value={query}
              onChange={(e) => onFilterChange({ ...filter, query: e.target.value })}
            />
          </SearchBox>
          <FilterGroup>
            <span aria-hidden="true">구분</span>
            <DirectionFilter value={kind} onChange={(value) => onFilterChange({ ...filter, kind: value })} />
          </FilterGroup>
          <FilterActions>
            <Button icon="refresh" onClick={onRefresh}>
              새로고침
            </Button>
          </FilterActions>
        </Toolbar>

        <ListSummary aria-label="문서 건수">
          {DOCUMENT_KIND_LABEL[kind]} <b>{formatNumber(rows.length)}건</b>
        </ListSummary>

        {rows.length === 0 ? (
          <EmptyState>{documents.length === 0 ? `${periodLabel}에 승인된 문서가 없습니다.` : '해당하는 문서가 없습니다.'}</EmptyState>
        ) : (
          <Paginated items={rows} resetKey={`${periodLabel}|${kind}|${query}`}>
            {(pageRows) => (
              <TableWrap>
                <Table>
                  <caption className="sr-only">{periodLabel} 증빙 문서</caption>
                  <thead>
                    <tr>
                      <th scope="col">문서번호</th>
                      <th scope="col">구분</th>
                      <th scope="col">거래처 / 차량</th>
                      <th scope="col">일자</th>
                      <th scope="col" className="num col-wide" title="부가세 별도 금액">
                        공급가액
                      </th>
                      <th scope="col" className="num col-wide">
                        부가세
                      </th>
                      <th scope="col" className="num" title="부가세 포함 총액">
                        입고 금액
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((d) => (
                      <ClickableRow
                        key={d.id}
                        tabIndex={0}
                        onClick={() => navigate(`/admin/review/${d.id}`)}
                        onKeyDown={(e) => e.key === 'Enter' && navigate(`/admin/review/${d.id}`)}
                      >
                        <td>
                          <span className="code">{d.docNo}</span>
                        </td>
                        <td>
                          <DirectionLabel direction={d.direction} />
                        </td>
                        <td>{d.direction === 'IN' ? d.vendorName : d.plateNo}</td>
                        <td className="muted nowrap">{d.day}</td>
                        <td className="num col-wide">{money(d.supply)}</td>
                        <td className="num col-wide">{money(vatOf(d))}</td>
                        <td className="num">
                          {money(d.amount)}
                          <AmountParts supply={d.supply} vat={vatOf(d)} />
                        </td>
                      </ClickableRow>
                    ))}
                  </tbody>
                  <tfoot>
                    <TotalRow>
                      <td colSpan={4}>{rows.length !== documents.length ? '찾은 결과 합계' : '합계'}</td>
                      <td className="num col-wide">{formatNumber(sum.supply)}</td>
                      <td className="num col-wide">{formatNumber(sum.vat)}</td>
                      <td className="num">
                        {formatNumber(sum.amount)}
                        <AmountParts supply={sum.supply} vat={sum.vat} />
                      </td>
                    </TotalRow>
                  </tfoot>
                </Table>
              </TableWrap>
            )}
          </Paginated>
        )}
      </div>
    </Card>
  )
}

/** 좁은 화면에서 입고 금액 아래에 적는 공급가액·부가세 */
function AmountParts({ supply, vat }: { supply: number | null; vat: number | null }) {
  return (
    <>
      {supply != null && <span className="narrow-sub">공급가액 {formatNumber(supply)}</span>}
      {vat != null && <span className="narrow-sub">부가세 {formatNumber(vat)}</span>}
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
export function DocumentsReport({ documents, periodLabel, filter }: Omit<DocumentsTabProps, 'onFilterChange' | 'onRefresh'>) {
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
