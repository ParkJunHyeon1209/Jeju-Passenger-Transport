import styled from '@emotion/styled'
import { useState } from 'react'
import { Link } from 'react-router'
import { useSettlementQuery } from '@/api/queries'
import { Badge, DirectionLabel } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/Card'
import { Input, Label, Toolbar } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { EmptyState, ErrorState, Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { toast } from '@/components/ui/Toast'
import { formatNumber, formatWon, toYmd } from '@/lib/format'

const Tiles = styled.div`
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
  margin-bottom: 16px;

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: repeat(2, 1fr);
  }
`

const Tile = styled.div`
  padding: 16px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: #fff;
  border: 1px solid ${({ theme }) => theme.colors.border};

  span {
    display: block;
    font-size: 13px;
    color: ${({ theme }) => theme.colors.textSub};
  }

  strong {
    font-size: 24px;
    font-weight: 800;
  }
`

const Warn = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
  padding: 12px 16px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.status.warning.bg};
  border: 1px solid ${({ theme }) => theme.status.warning.border};
  color: ${({ theme }) => theme.status.warning.fg};
  font-size: 14px;

  a {
    margin-left: auto;
    font-weight: 700;
    text-decoration: underline;
  }
`

const Two = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
  gap: 16px;
  margin-bottom: 16px;

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: 1fr;
  }
`

function monthStart() {
  const d = new Date()
  return toYmd(new Date(d.getFullYear(), d.getMonth(), 1))
}

const notReady = () => toast('내보내기·인쇄는 시안에서 동작하지 않습니다.', 'info')

/** A-11 결산·증빙: 기간별 입출고 집계, 거래처별 금액, 근거 문서 */
export function SettlementPage() {
  const [from, setFrom] = useState(monthStart)
  const [to, setTo] = useState(() => toYmd(new Date()))
  const { data, isPending, error, refetch } = useSettlementQuery(from, to)

  const inQty = data?.rows.reduce((s, r) => s + r.inQty, 0) ?? 0
  const outQty = data?.rows.reduce((s, r) => s + r.outQty, 0) ?? 0
  const amount = data?.vendors.reduce((s, v) => s + v.amount, 0) ?? 0

  return (
    <>
      <PageHeader
        title="결산·증빙"
        description="기간 안에 승인된 문서만 집계합니다. 금액은 입고 단가 기준입니다."
        actions={
          <>
            <Button icon="download" onClick={notReady}>
              엑셀
            </Button>
            <Button icon="file" onClick={notReady}>
              PDF
            </Button>
            <Button icon="printer" onClick={notReady}>
              인쇄
            </Button>
          </>
        }
      />

      <Card style={{ marginBottom: 16 }}>
        <CardBody>
          <Toolbar>
            <Label>
              시작일
              <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            </Label>
            <Label>
              종료일
              <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
            </Label>
          </Toolbar>
        </CardBody>
      </Card>

      {isPending ? (
        <Loading />
      ) : error || !data ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : (
        <>
          {data.unapprovedCount > 0 && (
            <Warn role="status">
              <Icon name="alert" size={18} />
              기간 안에 아직 승인되지 않은 문서가 {data.unapprovedCount}건 있습니다. 승인 전에는 결산에 빠집니다.
              <Link to="/admin/review">검토하러 가기</Link>
            </Warn>
          )}

          <Tiles>
            <Tile>
              <span>승인 문서</span>
              <strong>{formatNumber(data.documents.length)}건</strong>
            </Tile>
            <Tile>
              <span>입고 수량</span>
              <strong>{formatNumber(inQty)}</strong>
            </Tile>
            <Tile>
              <span>출고 수량</span>
              <strong>{formatNumber(outQty)}</strong>
            </Tile>
            <Tile>
              <span>입고 금액</span>
              <strong>{formatWon(amount)}</strong>
            </Tile>
          </Tiles>

          <Two>
            <Card>
              <CardHeader title="표준코드별 입출고" description="기간 시작 재고 + 입고 − 출고 = 기간 끝 재고" />
              <CardBody>
                {data.rows.length === 0 ? (
                  <EmptyState>기간 안에 승인된 문서가 없습니다.</EmptyState>
                ) : (
                  <TableWrap>
                    <Table>
                      <caption className="sr-only">표준코드별 입출고</caption>
                      <thead>
                        <tr>
                          <th scope="col">표준코드</th>
                          <th scope="col">품명</th>
                          <th scope="col" className="num">
                            시작
                          </th>
                          <th scope="col" className="num">
                            입고
                          </th>
                          <th scope="col" className="num">
                            출고
                          </th>
                          <th scope="col" className="num">
                            끝
                          </th>
                          <th scope="col" className="num">
                            입고 금액
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.rows.map((r) => (
                          <tr key={r.partCode}>
                            <td className="code">{r.partCode}</td>
                            <td>{r.partName}</td>
                            <td className="num muted">{formatNumber(r.startQty)}</td>
                            <td className="num">{formatNumber(r.inQty)}</td>
                            <td className="num">{formatNumber(r.outQty)}</td>
                            <td className="num">
                              <b>{formatNumber(r.endQty)}</b>
                            </td>
                            <td className="num">{formatWon(r.inAmount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </TableWrap>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="거래처별 입고 금액" />
              <CardBody>
                {data.vendors.length === 0 ? (
                  <EmptyState>입고 문서가 없습니다.</EmptyState>
                ) : (
                  <TableWrap>
                    <Table>
                      <caption className="sr-only">거래처별 입고 금액</caption>
                      <thead>
                        <tr>
                          <th scope="col">거래처</th>
                          <th scope="col" className="num">
                            문서
                          </th>
                          <th scope="col" className="num">
                            금액
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.vendors.map((v) => (
                          <tr key={v.vendor}>
                            <td>{v.vendor}</td>
                            <td className="num">{v.count}건</td>
                            <td className="num">{formatWon(v.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </TableWrap>
                )}
              </CardBody>
            </Card>
          </Two>

          <Card>
            <CardHeader title="증빙 문서" description="각 문서의 원본 사진은 검토 화면에서 볼 수 있습니다." />
            <CardBody>
              {data.documents.length === 0 ? (
                <EmptyState>승인된 문서가 없습니다.</EmptyState>
              ) : (
                <TableWrap>
                  <Table>
                    <caption className="sr-only">증빙 문서</caption>
                    <thead>
                      <tr>
                        <th scope="col">문서번호</th>
                        <th scope="col">서류 일자</th>
                        <th scope="col">구분</th>
                        <th scope="col">서류</th>
                        <th scope="col">거래처 / 차량</th>
                        <th scope="col" className="num">
                          금액
                        </th>
                        <th scope="col" />
                      </tr>
                    </thead>
                    <tbody>
                      {data.documents.map((d) => (
                        <tr key={d.id}>
                          <td className="code">{d.docNo}</td>
                          <td>{d.docDate}</td>
                          <td>
                            <DirectionLabel direction={d.direction} />
                          </td>
                          <td>{d.docType}</td>
                          <td>{d.direction === 'IN' ? d.vendorName : d.plateNo}</td>
                          <td className="num">{d.direction === 'IN' ? formatWon(d.amount) : '-'}</td>
                          <td>
                            <Link to={`/admin/review/${d.id}`}>
                              <Badge tone="info" icon="image">
                                원본
                              </Badge>
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </TableWrap>
              )}
            </CardBody>
          </Card>
        </>
      )}
    </>
  )
}
