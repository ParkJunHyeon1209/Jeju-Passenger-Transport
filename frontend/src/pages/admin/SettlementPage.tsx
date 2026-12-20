import styled from '@emotion/styled'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { downloadSettlementExcel, useDocumentDetailsQuery, useSettlementQuery, useVehiclesQuery } from '@/api/queries'
import { SettlementReport } from '@/components/domain/SettlementReport'
import { DirectionLabel } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/Card'
import { Dropdown } from '@/components/ui/Dropdown'
import { Input, Label, Toolbar } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { EmptyState, ErrorState, errorMessage, Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { Tabs } from '@/components/ui/Tabs'
import { toast } from '@/components/ui/Toast'
import { formatNumber, formatWon, toYmd } from '@/lib/format'
import { POWERTRAIN_LABEL, type SettlementDocument } from '@/types/domain'

/** 원본 문서로 가는 글자 링크(배지처럼 보이지 않게) */
const SourceLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  ${({ theme }) => theme.typography.label}
  color: ${({ theme }) => theme.colors.primary};
  text-decoration: underline;
  text-underline-offset: 3px;

  &:hover {
    color: ${({ theme }) => theme.colors.primaryDark};
  }
`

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
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
  }

  strong {
    display: block;
    margin-top: 4px;
    ${({ theme }) => theme.typography.pageTitle}
    color: ${({ theme }) => theme.colors.text};
  }

  /* 숫자가 아닌 글자 값(차종)은 한 단계 작게 */
  strong.text {
    ${({ theme }) => theme.typography.sectionTitle}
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
  ${({ theme }) => theme.typography.body}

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

type Tab = 'summary' | 'documents'

function monthStart() {
  const d = new Date()
  return toYmd(new Date(d.getFullYear(), d.getMonth(), 1))
}

/** 주소 값 하나만 바꾸고 나머지(탭·차량)는 그대로 */
const withParam = (key: string, value: string | null) => (prev: URLSearchParams) => {
  const next = new URLSearchParams(prev)
  if (value) next.set(key, value)
  else next.delete(key)
  return next
}

/**
 * A-11 결산·증빙: 기간별 입출고 집계(표준코드·거래처·차량), 근거 문서.
 * 차량을 고르면 그 차량의 승인된 정비일지만 봄(입고·거래처는 차량과 상관없어 뺌).
 * 결산 API는 차량을 받지 않아서, 차량별 부품은 그 차량 정비일지 상세를 모아 화면에서 더함.
 */
export function SettlementPage() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'documents' ? 'documents' : 'summary'
  const plate = params.get('vehicle') ?? ''
  const [from, setFrom] = useState(monthStart)
  const [to, setTo] = useState(() => toYmd(new Date()))
  const { data, isPending, error, refetch } = useSettlementQuery(from, to)
  const { data: vehicles } = useVehiclesQuery()
  const [exporting, setExporting] = useState(false)

  /** 서버는 기간만 받음. 차량을 골라도 파일에는 전체 차량이 담김 */
  const exportExcel = async () => {
    setExporting(true)
    try {
      await downloadSettlementExcel(from, to)
      toast(
        plate
          ? `${from} ~ ${to} 결산을 내려받았습니다. 파일에는 모든 차량이 담깁니다.`
          : `${from} ~ ${to} 결산을 내려받았습니다.`,
        'success',
      )
    } catch (e) {
      toast(errorMessage(e), 'danger')
    } finally {
      setExporting(false)
    }
  }

  const inQty = data?.rows.reduce((s, r) => s + r.inQty, 0) ?? 0
  const outQty = data?.rows.reduce((s, r) => s + r.outQty, 0) ?? 0
  const amount = data?.totalInAmount ?? 0

  const documents = useMemo(
    () => (data?.documents ?? []).filter((d) => !plate || (d.direction === 'OUT' && d.plateNo === plate)),
    [data, plate],
  )
  const vehicleRow = plate ? data?.vehicles.find((v) => v.plateNo === plate) : undefined
  const vehicleParts = useVehicleParts(plate ? documents : [])

  /**
   * PDF: 결산서(인쇄용 화면)를 그린 뒤 브라우저 인쇄 창을 엶 → 'PDF로 저장'.
   * 저장 파일 이름은 문서 제목을 따르므로 잠깐 '결산_기간'으로 바꿈
   */
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    if (!printing) return
    const title = document.title
    document.title = plate ? `결산_${from}_${to}_${plate}` : `결산_${from}_${to}`
    // 결산서가 그려진 뒤(이 effect 다음 틱) 인쇄 창. print()는 창을 닫을 때까지 기다림
    const timer = window.setTimeout(() => {
      window.print()
      document.title = title
      setPrinting(false)
    }, 0)
    return () => {
      window.clearTimeout(timer)
      document.title = title
    }
  }, [printing, from, to, plate])
  const canPrint = !!data && !vehicleParts.isPending && !vehicleParts.error

  return (
    <>
      <PageHeader
        title="결산·증빙"
        description="기간 안에 승인된 문서만 집계합니다. 금액은 모두 부가세 10% 포함 총액입니다."
        actions={
          <>
            <Button icon="download" loading={exporting} onClick={exportExcel}>
              내보내기
            </Button>
            <Button icon="file" disabled={!canPrint} onClick={() => setPrinting(true)}>
              PDF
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
            <Label>
              차량
              <Dropdown
                value={plate}
                onChange={(v) => setParams(withParam('vehicle', v), { replace: true })}
                aria-label="차량"
                minWidth={280}
                options={[
                  { value: '', label: '모든 차량' },
                  ...(vehicles ?? []).map((v) => ({
                    value: v.plateNo,
                    label: `${v.plateNo} · ${v.vehicleType} (${POWERTRAIN_LABEL[v.powertrain]}, ${v.modelYear})`,
                  })),
                ]}
              />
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

          {plate ? (
            <Tiles>
              <Tile>
                <span>정비일지</span>
                <strong>{formatNumber(documents.length)}건</strong>
              </Tile>
              <Tile>
                <span>출고 줄</span>
                <strong>{formatNumber(vehicleRow?.lineCount ?? 0)}</strong>
              </Tile>
              <Tile>
                <span>출고 수량</span>
                <strong>{formatNumber(vehicleRow?.outQty ?? 0)}</strong>
              </Tile>
              <Tile>
                <span>차종</span>
                <strong className="text">
                  {vehicles?.find((v) => v.plateNo === plate)?.vehicleType ?? vehicleRow?.vehicleLabel ?? '-'}
                </strong>
              </Tile>
            </Tiles>
          ) : (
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
          )}

          <Tabs
            label="결산 보기"
            value={tab}
            onChange={(v) => setParams(withParam('tab', v === 'summary' ? null : v), { replace: true })}
            items={[
              { value: 'summary', label: '집계' },
              { value: 'documents', label: '증빙 문서', count: documents.length },
            ]}
          />

          <div style={{ marginTop: 16 }}>
            {tab === 'summary' && plate ? (
              <VehicleParts plate={plate} documents={documents} {...vehicleParts} />
            ) : tab === 'summary' ? (
              <>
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
                  <CardHeader
                    title="차량별 출고 집계"
                    description="승인된 정비일지 기준입니다."
                  />
                  <CardBody>
                    {data.vehicles.length === 0 ? (
                      <EmptyState>기간 안에 승인된 정비일지가 없습니다.</EmptyState>
                    ) : (
                      <TableWrap>
                        <Table>
                          <caption className="sr-only">차량별 출고 집계</caption>
                          <thead>
                            <tr>
                              <th scope="col">차량번호</th>
                              <th scope="col">차종</th>
                              <th scope="col" className="num">
                                정비일지
                              </th>
                              <th scope="col" className="num">
                                출고 줄
                              </th>
                              <th scope="col" className="num">
                                출고 수량
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.vehicles.map((v) => (
                              <tr key={v.plateNo}>
                                <td>
                                  <b>{v.plateNo}</b>
                                </td>
                                <td className="muted">{v.vehicleLabel ?? '-'}</td>
                                <td className="num">{v.count}건</td>
                                <td className="num">{formatNumber(v.lineCount)}</td>
                                <td className="num">{formatNumber(v.outQty)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </Table>
                      </TableWrap>
                    )}
                  </CardBody>
                </Card>
              </>
            ) : (
              <Card>
                <CardHeader title="증빙 문서" description="각 문서의 원본 사진은 검토 화면에서 볼 수 있습니다." />
                <CardBody>
                  {documents.length === 0 ? (
                    <EmptyState>{plate ? `기간 안에 ${plate}의 승인된 정비일지가 없습니다.` : '승인된 문서가 없습니다.'}</EmptyState>
                  ) : (
                    <TableWrap>
                      <Table>
                        <caption className="sr-only">증빙 문서</caption>
                        <thead>
                          <tr>
                            <th scope="col">문서번호</th>
                            <th scope="col">일자</th>
                            <th scope="col">구분</th>
                            <th scope="col">거래처 / 차량</th>
                            <th scope="col" className="num">
                              금액
                            </th>
                            <th scope="col" />
                          </tr>
                        </thead>
                        <tbody>
                          {documents.map((d) => (
                            <tr key={d.id}>
                              <td className="code">{d.docNo}</td>
                              <td>{d.day}</td>
                              <td>
                                <DirectionLabel direction={d.direction} />
                              </td>
                              <td>{d.direction === 'IN' ? d.vendorName : d.plateNo}</td>
                              <td className="num">{d.direction === 'IN' ? formatWon(d.amount) : '-'}</td>
                              <td>
                                <SourceLink to={`/admin/review/${d.id}`}>
                                  <Icon name="image" size={14} />
                                  원본
                                </SourceLink>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    </TableWrap>
                  )}
                </CardBody>
              </Card>
            )}
          </div>
        </>
      )}
      {printing && data && (
        <SettlementReport
          from={from}
          to={to}
          data={data}
          vehicle={
            plate
              ? {
                  plate,
                  vehicleType: vehicles?.find((v) => v.plateNo === plate)?.vehicleType ?? vehicleRow?.vehicleLabel ?? null,
                  documents,
                  lineCount: vehicleRow?.lineCount ?? 0,
                  outQty: vehicleRow?.outQty ?? 0,
                  parts: vehicleParts.parts,
                }
              : undefined
          }
        />
      )}
    </>
  )
}

/* ---------- 차량 하나: 그 차량에 나간 부품 ---------- */

export interface UsedPart {
  partCode: string | null
  partName: string
  docCount: number
  quantity: number
  lastDay: string
}

/** 차량의 승인 정비일지 상세를 모아 표준코드별로 더함(결산 API가 차량을 받지 않아서). 문서가 없으면 부르지 않음 */
function useVehicleParts(documents: SettlementDocument[]) {
  const { data, isPending, error } = useDocumentDetailsQuery(documents.map((d) => d.id))
  const parts = useMemo(() => {
    const byCode = new Map<string, UsedPart & { docs: Set<number> }>()
    for (const doc of data ?? []) {
      for (const item of doc.items) {
        if (item.notPart || !item.quantity) continue
        const key = item.partCode ?? `?${item.partName ?? item.rawName}`
        const day = documents.find((d) => d.id === doc.id)?.day ?? ''
        const row = byCode.get(key) ?? {
          partCode: item.partCode,
          partName: item.partName ?? item.rawName,
          docCount: 0,
          quantity: 0,
          lastDay: '',
          docs: new Set<number>(),
        }
        row.docs.add(doc.id)
        row.docCount = row.docs.size
        row.quantity += item.quantity
        if (day > row.lastDay) row.lastDay = day
        byCode.set(key, row)
      }
    }
    return [...byCode.values()].sort((a, b) => b.quantity - a.quantity || (a.partCode ?? '').localeCompare(b.partCode ?? ''))
  }, [data, documents])
  return { parts, isPending: documents.length > 0 && isPending, error }
}

function VehicleParts({
  plate,
  documents,
  parts,
  isPending,
  error,
}: { plate: string; documents: SettlementDocument[] } & ReturnType<typeof useVehicleParts>) {
  return (
    <Card>
      <CardHeader title={`${plate}에 쓴 부품`} description="기간 안에 승인된 이 차량 정비일지의 출고 줄을 표준코드별로 더했습니다." />
      <CardBody>
        {documents.length === 0 ? (
          <EmptyState>기간 안에 이 차량의 승인된 정비일지가 없습니다.</EmptyState>
        ) : isPending ? (
          <Loading label="정비일지를 모으는 중…" />
        ) : error ? (
          <ErrorState error={error} />
        ) : parts.length === 0 ? (
          <EmptyState>출고한 부품이 없습니다.</EmptyState>
        ) : (
          <TableWrap>
            <Table>
              <caption className="sr-only">{plate}에 쓴 부품</caption>
              <thead>
                <tr>
                  <th scope="col">표준코드</th>
                  <th scope="col">품명</th>
                  <th scope="col" className="num">
                    정비일지
                  </th>
                  <th scope="col" className="num">
                    출고 수량
                  </th>
                  <th scope="col">마지막 출고일</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((p) => (
                  <tr key={p.partCode ?? p.partName}>
                    <td className="code">{p.partCode ?? '-'}</td>
                    <td>{p.partName}</td>
                    <td className="num">{p.docCount}건</td>
                    <td className="num">
                      <b>{formatNumber(p.quantity)}</b>
                    </td>
                    <td className="muted">{p.lastDay}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        )}
      </CardBody>
    </Card>
  )
}
