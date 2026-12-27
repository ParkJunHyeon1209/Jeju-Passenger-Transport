import { useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  downloadMasterCsv,
  useAliasesQuery,
  useCandidatesQuery,
  usePartNumbersQuery,
  useStocksQuery,
  useVendorsQuery,
} from '@/api/queries'
import { ImportButton } from '@/components/domain/ImportButton'
import {
  MasterCreateDialog,
  MasterDeleteDialog,
  MasterEditDialog,
  type MasterTarget,
} from '@/components/domain/MasterEditDialog'
import { Active, RowActions } from '@/components/domain/MasterRow'
import { MasterImportDialog } from '@/components/domain/MasterImportDialog'
import { MenuPageHeader } from '@/components/layout/MenuPageHeader'
import { Button } from '@/components/ui/Button'
import { Card, CardBody } from '@/components/ui/Card'
import { Input, Toolbar, ToolbarSearch } from '@/components/ui/Field'
import { ItemName } from '@/components/ui/ItemName'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState, errorMessage, Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { toast } from '@/components/ui/Toast'
import { useIsServerAdmin } from '@/hooks/useIsServerAdmin'
import { formatNumber } from '@/lib/format'
import { includesKeyword as has } from '@/lib/search'
import { ChangeHistoryPanel } from '@/pages/admin/ChangeHistoryPanel'
import { LegacyImportPanel } from '@/pages/admin/LegacyImportPanel'
import { VehiclesPanel } from '@/pages/admin/VehiclesPanel'
import { vendorVatLabel } from '@/types/domain'

type MasterTab = 'aliases' | 'parts' | 'vendors'
/** 표·버튼이 달라 따로 만든 화면. import = 기존 기록 정리(엑셀 대장 표기 → 별칭) */
const PANELS = {
  vehicles: VehiclesPanel,
  history: ChangeHistoryPanel,
} as const
type Tab = MasterTab | 'import'
const TABS: Tab[] = ['aliases', 'parts', 'vendors', 'import']
const ADD_LABEL: Record<MasterTab, string> = { aliases: '별칭 추가', parts: '부품 추가', vendors: '거래처 추가' }
const TAB_LABEL: Record<MasterTab, string> = { aliases: '별칭', parts: '부품', vendors: '거래처' }

/** DB 관리. 주소의 tab으로 화면을 고름 */
export function DbPage() {
  const [params] = useSearchParams()
  const tab = params.get('tab')
  const Panel = tab && tab in PANELS ? PANELS[tab as keyof typeof PANELS] : MasterPanel
  return <Panel />
}

/** 검색칸 안내. 아래 MasterPanel이 실제로 찾는 칸과 맞춤 */
const SEARCH_PLACEHOLDER = {
  aliases: '별칭·부품종류·고정 코드·고정 거래처 검색',
  parts: '표준코드·표준품명·부품종류·품번 검색',
  vendors: '거래처 이름·다른 표기 검색',
}

/** 품번 하나와 나머지 개수. 품번으로 검색했으면 맞는 것을 먼저 보여 줌. 전체는 마우스를 올리면 나옴 */
function PartNumbers({ numbers, keyword }: { numbers: string[]; keyword: string }) {
  if (numbers.length === 0) return <span className="muted">-</span>
  const shown = (keyword.trim() && numbers.find((n) => has(keyword, n))) || numbers[0]
  return (
    <span title={numbers.length > 1 ? numbers.join(', ') : undefined}>
      <span className="code">{shown}</span>
      {numbers.length > 1 && <span className="muted nowrap"> 외 {numbers.length - 1}개</span>}
    </span>
  )
}

/** A-08 부품목록·별칭, A-13 거래처 관리, A-09 기존 기록 정리. 파일로 가져오기와 기존 기록 정리는 서버 관리자만 */
function MasterPanel() {
  const [params] = useSearchParams()
  const tab = (TABS.includes(params.get('tab') as Tab) ? params.get('tab') : 'aliases') as Tab
  const [keyword, setKeyword] = useState('')
  const canImport = useIsServerAdmin()
  const [importing, setImporting] = useState(false)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<MasterTarget | null>(null)
  const [deleting, setDeleting] = useState<MasterTarget | null>(null)
  const actions = (target: MasterTarget) => (
    <td>
      <RowActions target={target} onEdit={() => setEditing(target)} onDelete={() => setDeleting(target)} />
    </td>
  )
  const aliases = useAliasesQuery()
  const parts = useStocksQuery()
  const partNumbers = usePartNumbersQuery()
  const vendors = useVendorsQuery()
  const candidates = useCandidatesQuery('PENDING', canImport)
  const count = { aliases, parts, vendors, import: candidates }[tab].data?.length

  const loading =
    (tab === 'aliases' && aliases.isPending) ||
    (tab === 'parts' && parts.isPending) ||
    (tab === 'vendors' && vendors.isPending)

  const numbersOf = (partId: number) => (partNumbers.data ?? []).filter((n) => n.partId === partId).map((n) => n.partNo)
  const aliasRows = (aliases.data ?? []).filter((a) => has(keyword, a.alias, a.partKind, a.fixedCode, a.fixedVendor))
  const partRows = (parts.data ?? []).filter((p) => has(keyword, p.partCode, p.partName, p.partKind, ...numbersOf(p.partId)))
  const vendorRows = (vendors.data ?? []).filter((v) => has(keyword, v.name, v.aliases))

  return (
    <>
      <MenuPageHeader count={count} />
      {tab === 'import' ? (
        <LegacyImportPanel />
      ) : (
        <Card>
          <CardBody>
            <Toolbar>
              <ToolbarSearch>
                <Input
                  type="search"
                  placeholder={SEARCH_PLACEHOLDER[tab]}
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  aria-label="검색"
                />
              </ToolbarSearch>
              <Button
                icon="download"
                onClick={() => downloadMasterCsv(tab, TAB_LABEL[tab]).catch((e) => toast(errorMessage(e), 'danger'))}
              >
                내보내기
              </Button>
              <ImportButton label="파일로 가져오기" onClick={() => setImporting(true)} />
              <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
                {ADD_LABEL[tab]}
              </Button>
            </Toolbar>

            {loading ? (
              <Loading />
            ) : (
              <TableWrap>
                {tab === 'aliases' &&
                  (aliasRows.length === 0 ? (
                    <EmptyState>별칭이 없습니다.</EmptyState>
                  ) : (
                    <Paginated items={aliasRows} resetKey={keyword}>
                      {(rows) => (
                        <Table>
                          <caption className="sr-only">별칭</caption>
                          <thead>
                            <tr>
                              <th scope="col">서류 표기(별칭)</th>
                              <th scope="col">부품종류</th>
                              <th scope="col" className="col-wide">고정 코드</th>
                              <th scope="col" className="col-wide">고정 거래처</th>
                              <th scope="col" className="col-wide">출처</th>
                              <th scope="col">상태</th>
                              <th scope="col" className="num">
                                관리
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((a) => (
                              <tr key={a.id}>
                                <td>
                                  <b><ItemName name={a.alias} /></b>
                                  <span className="narrow-sub">
                                    {[a.fixedCode, a.fixedVendor, a.source === 'OPERATION' ? '운영 중 추가' : '초기 등록']
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </span>
                                </td>
                                <td>{a.partKind}</td>
                                <td className="code col-wide">{a.fixedCode ?? '-'}</td>
                                <td className="muted col-wide">{a.fixedVendor ?? '-'}</td>
                                <td className="col-wide">
                                  {a.source === 'OPERATION' ? '운영 중 추가' : <span className="muted">초기 등록</span>}
                                </td>
                                <td>
                                  <Active active={a.active} />
                                </td>
                                {actions({ type: 'aliases', row: a })}
                              </tr>
                            ))}
                          </tbody>
                        </Table>
                      )}
                    </Paginated>
                  ))}

                {tab === 'parts' && (
                  <Paginated items={partRows} resetKey={keyword}>
                    {(rows) => (
                      <Table>
                        <caption className="sr-only">부품목록</caption>
                        <thead>
                          <tr>
                            <th scope="col" className="col-wide">표준코드</th>
                            <th scope="col">표준품명</th>
                            <th scope="col">부품종류</th>
                            <th scope="col" className="col-wide">품번</th>
                            <th scope="col" className="col-wide">단위</th>
                            <th scope="col" className="num">
                              안전재고
                            </th>
                            <th scope="col">상태</th>
                            <th scope="col" className="num">
                              관리
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((p) => (
                            <tr key={p.partCode}>
                              <td className="code col-wide">{p.partCode}</td>
                              <td>
                                <ItemName name={p.partName} />
                                <span className="narrow-sub">
                                  {p.partCode} · {p.unit}
                                </span>
                              </td>
                              <td>
                                {p.partKind}
                                <span className="narrow-sub">
                                  <PartNumbers numbers={numbersOf(p.partId)} keyword={keyword} />
                                </span>
                              </td>
                              <td className="col-wide">
                                <PartNumbers numbers={numbersOf(p.partId)} keyword={keyword} />
                              </td>
                              <td className="muted col-wide">{p.unit}</td>
                              <td className="num">{formatNumber(p.safetyStock)}</td>
                              <td>
                                <Active active={p.active} />
                              </td>
                              {actions({ type: 'parts', row: p })}
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    )}
                  </Paginated>
                )}

                {tab === 'vendors' && (
                  <Paginated items={vendorRows} resetKey={keyword}>
                    {(rows) => (
                      <Table>
                        <caption className="sr-only">거래처</caption>
                        <thead>
                          <tr>
                            <th scope="col">거래처</th>
                            <th scope="col">다른 표기</th>
                            <th scope="col">단가 부가세</th>
                            <th scope="col">상태</th>
                            <th scope="col" className="num">
                              관리
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((v) => (
                            <tr key={v.name}>
                              <td>
                                <b>{v.name}</b>
                              </td>
                              <td className="muted">{v.aliases || '-'}</td>
                              <td className={v.vatIncluded == null ? 'muted' : undefined}>{vendorVatLabel(v.vatIncluded)}</td>
                              <td>
                                <Active active={v.active} />
                              </td>
                              {actions({ type: 'vendors', row: v })}
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    )}
                  </Paginated>
                )}
              </TableWrap>
            )}
          </CardBody>
        </Card>
      )}
      {importing && tab !== 'import' && <MasterImportDialog type={tab} onClose={() => setImporting(false)} />}
      {creating && tab !== 'import' && <MasterCreateDialog type={tab} onClose={() => setCreating(false)} />}
      {editing && <MasterEditDialog key={`${editing.type}-${editing.type === 'parts' ? editing.row.partId : editing.row.id}`} target={editing} onClose={() => setEditing(null)} />}
      {deleting && <MasterDeleteDialog target={deleting} onClose={() => setDeleting(null)} />}
    </>
  )
}
