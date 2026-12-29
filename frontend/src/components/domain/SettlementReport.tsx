import { css, Global } from '@emotion/react'
import styled from '@emotion/styled'
import { createPortal } from 'react-dom'
import { formatNumber, formatWon } from '@/lib/format'
import type { SettlementData, SettlementDocument } from '@/types/domain'

/**
 * 결산서(PDF 저장·제출용 인쇄 화면). 화면에는 보이지 않고 인쇄할 때만 나옴.
 * PRD: "엑셀로 받거나 PDF로 인쇄해 제출하고 보관함" → 브라우저 인쇄 창에서 'PDF로 저장'.
 * 문서로 낼 때는 금액을 공급가액(부가세 별도) · 부가세 · 합계로 나눠 적음(화면은 합계만).
 */

export interface VehicleReport {
  plate: string
  vehicleType: string | null
  documents: SettlementDocument[]
  lineCount: number
  outQty: number
  parts: { partCode: string | null; partName: string; docCount: number; quantity: number; lastDay: string }[]
}

interface Props {
  from: string
  to: string
  data: SettlementData
  /** 차량을 골랐으면 그 차량 결산서 */
  vehicle?: VehicleReport
}

const printOnly = css`
  @media screen {
    .settlement-report {
      display: none;
    }
  }

  @media print {
    @page {
      size: A4;
      margin: 14mm 12mm;
    }

    body {
      background: #fff !important;
    }

    body > *:not(.settlement-report) {
      display: none !important;
    }
  }
`

const Paper = styled.div`
  color: #111;
  font-size: 10pt;
  line-height: 1.45;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;

  h1 {
    margin: 0 0 4px;
    font-size: 17pt;
  }

  h2 {
    margin: 18px 0 6px;
    font-size: 11.5pt;
    break-after: avoid;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 9pt;
  }

  thead {
    display: table-header-group;
  }

  tr {
    break-inside: avoid;
  }

  th,
  td {
    padding: 4px 6px;
    border: 1px solid #bbb;
    text-align: left;
    vertical-align: top;
  }

  th {
    background: #f1f3f5;
    font-weight: 700;
  }

  .num {
    text-align: right;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .code {
    font-family: ui-monospace, Menlo, monospace;
    white-space: nowrap;
  }

  tfoot td {
    font-weight: 700;
    background: #fafafa;
  }
`

const Head = styled.header`
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 16px;
  padding-bottom: 8px;
  border-bottom: 2px solid #111;

  p {
    margin: 0;
    color: #444;
  }

  dl {
    display: grid;
    grid-template-columns: auto auto;
    gap: 2px 10px;
    margin: 0;
    font-size: 9pt;
  }

  dt {
    color: #555;
  }

  dd {
    margin: 0;
    font-weight: 600;
  }
`

const Note = styled.p`
  margin: 8px 0 0;
  padding: 6px 8px;
  border: 1px solid #e0b000;
  background: #fff8e1;
  font-size: 9pt;
`

const Foot = styled.footer`
  margin-top: 16px;
  padding-top: 6px;
  border-top: 1px solid #bbb;
  font-size: 8.5pt;
  color: #555;
`

const now = () => new Date().toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })

/**
 * 금액 세 칸: 공급가액(부가세 별도) · 부가세 · 합계.
 * 합계는 서버가 보낸 부가세 포함 금액(영수증은 적힌 금액 그대로)이고, 부가세는 합계 − 공급가액(PR #26).
 */
function Money({ supply, total }: { supply: number | null; total: number | null }) {
  if (supply == null || total == null)
    return (
      <>
        <td className="num">-</td>
        <td className="num">-</td>
        <td className="num">-</td>
      </>
    )
  return (
    <>
      <td className="num">{formatWon(supply)}</td>
      <td className="num">{formatWon(total - supply)}</td>
      <td className="num">{formatWon(total)}</td>
    </>
  )
}

const MONEY_HEAD = (
  <>
    <th className="num">공급가액(부가세 별도)</th>
    <th className="num">부가세(10%)</th>
    <th className="num">합계</th>
  </>
)

export function SettlementReport({ from, to, data, vehicle }: Props) {
  const inQty = data.rows.reduce((s, r) => s + r.inQty, 0)
  const outQty = data.rows.reduce((s, r) => s + r.outQty, 0)
  /** 재고 조정이 있는 기간에만 조정 열을 보임(기간 시작 재고 + 입고 − 출고 + 조정 = 기간 끝 재고) */
  const hasAdjusted = data.rows.some((r) => r.adjustedQty !== 0)

  return createPortal(
    <div className="settlement-report">
      <Global styles={printOnly} />
      <Paper>
        <Head>
          <div>
            <h1>{vehicle ? `차량별 부품 출고 결산서 · ${vehicle.plate}` : '부품 입출고 결산서'}</h1>
            <p>제주여객자동차 정비 부품 재고 관리 · 관리팀이 승인한 문서만 집계(서류 일자 기준)</p>
          </div>
          <dl>
            <dt>기간</dt>
            <dd>
              {from} ~ {to}
            </dd>
            {vehicle && (
              <>
                <dt>차량</dt>
                <dd>
                  {vehicle.plate}
                  {vehicle.vehicleType ? ` (${vehicle.vehicleType})` : ''}
                </dd>
              </>
            )}
            <dt>출력</dt>
            <dd>{now()}</dd>
          </dl>
        </Head>

        {data.unapprovedCount > 0 && (
          <Note>
            기간 안에 아직 승인되지 않은 문서가 {data.unapprovedCount}건 있어 이 결산서에 빠져 있습니다.
          </Note>
        )}

        {vehicle ? (
          <>
            <h2>요약</h2>
            <table>
              <tbody>
                <tr>
                  <th>정비일지</th>
                  <td className="num">{formatNumber(vehicle.documents.length)}건</td>
                  <th>출고 줄</th>
                  <td className="num">{formatNumber(vehicle.lineCount)}</td>
                  <th>출고 수량</th>
                  <td className="num">{formatNumber(vehicle.outQty)}</td>
                </tr>
              </tbody>
            </table>

            <h2>1. 이 차량에 쓴 부품</h2>
            {vehicle.parts.length === 0 ? (
              <p>출고한 부품이 없습니다.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>표준코드</th>
                    <th>품명</th>
                    <th className="num">정비일지</th>
                    <th className="num">출고 수량</th>
                    <th>마지막 출고일</th>
                  </tr>
                </thead>
                <tbody>
                  {vehicle.parts.map((p) => (
                    <tr key={p.partCode ?? p.partName}>
                      <td className="code">{p.partCode ?? '-'}</td>
                      <td>{p.partName}</td>
                      <td className="num">{p.docCount}건</td>
                      <td className="num">{formatNumber(p.quantity)}</td>
                      <td>{p.lastDay}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <h2>2. 증빙 문서(정비일지)</h2>
            <DocumentTable documents={vehicle.documents} />
          </>
        ) : (
          <>
            <h2>요약</h2>
            <table>
              <tbody>
                <tr>
                  <th>승인 문서</th>
                  <td className="num">{formatNumber(data.documents.length)}건</td>
                  <th>입고 수량</th>
                  <td className="num">{formatNumber(inQty)}</td>
                  <th>출고 수량</th>
                  <td className="num">{formatNumber(outQty)}</td>
                </tr>
                <tr>
                  <th>입고 공급가액(부가세 별도)</th>
                  <td className="num">{formatWon(data.totalInSupply)}</td>
                  <th>부가세(10%)</th>
                  <td className="num">{formatWon(data.totalInAmount - data.totalInSupply)}</td>
                  <th>입고 금액 합계</th>
                  <td className="num">
                    <b>{formatWon(data.totalInAmount)}</b>
                  </td>
                </tr>
              </tbody>
            </table>

            <h2>1. 표준코드별 입출고</h2>
            {data.rows.length === 0 ? (
              <p>기간 안에 승인된 문서가 없습니다.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>표준코드</th>
                    <th>품명</th>
                    <th className="num">기간 시작 재고</th>
                    <th className="num">입고</th>
                    <th className="num">출고</th>
                    {hasAdjusted && <th className="num">조정</th>}
                    <th className="num">기간 끝 재고</th>
                    <th className="num">입고 공급가액(부가세 별도)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.partCode}>
                      <td className="code">{r.partCode}</td>
                      <td>{r.partName}</td>
                      <td className="num">{formatNumber(r.startQty)}</td>
                      <td className="num">{formatNumber(r.inQty)}</td>
                      <td className="num">{formatNumber(r.outQty)}</td>
                      {hasAdjusted && <td className="num">{formatNumber(r.adjustedQty)}</td>}
                      <td className="num">{formatNumber(r.endQty)}</td>
                      <td className="num">{formatWon(r.inSupply)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3}>합계</td>
                    <td className="num">{formatNumber(inQty)}</td>
                    <td className="num">{formatNumber(outQty)}</td>
                    {hasAdjusted && <td />}
                    <td />
                    <td className="num">{formatWon(data.totalInSupply)}</td>
                  </tr>
                </tfoot>
              </table>
            )}

            <h2>2. 거래처별 입고 금액</h2>
            {data.vendors.length === 0 ? (
              <p>입고 문서가 없습니다.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>거래처</th>
                    <th className="num">문서</th>
                    {MONEY_HEAD}
                  </tr>
                </thead>
                <tbody>
                  {data.vendors.map((v) => (
                    <tr key={v.vendor}>
                      <td>{v.vendor}</td>
                      <td className="num">{v.count}건</td>
                      <Money supply={v.supply} total={v.amount} />
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <h2>3. 차량별 출고 집계</h2>
            {data.vehicles.length === 0 ? (
              <p>기간 안에 승인된 정비일지가 없습니다.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>차량번호</th>
                    <th>차종</th>
                    <th className="num">정비일지</th>
                    <th className="num">출고 줄</th>
                    <th className="num">출고 수량</th>
                  </tr>
                </thead>
                <tbody>
                  {data.vehicles.map((v) => (
                    <tr key={v.plateNo}>
                      <td>{v.plateNo}</td>
                      <td>{v.vehicleLabel ?? '-'}</td>
                      <td className="num">{v.count}건</td>
                      <td className="num">{formatNumber(v.lineCount)}</td>
                      <td className="num">{formatNumber(v.outQty)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <h2>4. 증빙 문서</h2>
            <DocumentTable documents={data.documents} />
          </>
        )}

        <Foot>
          금액은 서류에 적힌 단가 기준입니다. 부가세 별도 서류는 10%를 더하고(원 단위 미만 버림), 영수증처럼 부가세가 포함된
          서류는 적힌 금액을 공급가액과 부가세로 나눴습니다. 문서 원본 사진은 검토 화면에서 문서번호로 찾을 수 있습니다.
        </Foot>
      </Paper>
    </div>,
    document.body,
  )
}

function DocumentTable({ documents }: { documents: SettlementDocument[] }) {
  if (documents.length === 0) return <p>승인된 문서가 없습니다.</p>
  const hasIn = documents.some((d) => d.direction === 'IN')
  return (
    <table>
      <thead>
        <tr>
          <th>문서번호</th>
          <th>서류 일자</th>
          <th>구분</th>
          <th>거래처 / 차량</th>
          {hasIn && MONEY_HEAD}
        </tr>
      </thead>
      <tbody>
        {documents.map((d) => (
          <tr key={d.id}>
            <td className="code">{d.docNo}</td>
            <td>{d.day}</td>
            <td>{d.direction === 'IN' ? '입고' : '출고'}</td>
            <td>{d.direction === 'IN' ? d.vendorName : d.plateNo}</td>
            {hasIn && <Money supply={d.supply} total={d.amount} />}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
