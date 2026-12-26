import { useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  downloadMasterCsv,
  useAliasesQuery,
  useCandidatesQuery,
  useStocksQuery,
  useVehiclesQuery,
  useVendorsQuery,
} from '@/api/queries'
import { ImportButton } from '@/components/domain/ImportButton'
import {
  MasterCreateDialog,
  MasterDeleteDialog,
  MasterEditDialog,
  type MasterTarget,
} from '@/components/domain/MasterEditDialog'
import { MasterImportDialog } from '@/components/domain/MasterImportDialog'
import { MenuPageHeader } from '@/components/layout/MenuPageHeader'
import { Button, DeleteButton, EditButton } from '@/components/ui/Button'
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
import { PartNumbersPanel } from '@/pages/admin/PartNumbersPanel'
import { VehicleTypesPanel } from '@/pages/admin/VehicleTypesPanel'
import { POWERTRAIN_LABEL, vendorVatLabel } from '@/types/domain'

type MasterTab = 'aliases' | 'parts' | 'vehicles' | 'vendors'
/** 표·버튼이 달라 따로 만든 화면. import = 기존 기록 정리(엑셀 대장 표기 → 별칭) */
const PANELS = {
  'part-numbers': PartNumbersPanel,
  'vehicle-types': VehicleTypesPanel,
  history: ChangeHistoryPanel,
} as const
type Tab = MasterTab | 'import'
const TABS: Tab[] = ['aliases', 'parts', 'vehicles', 'vendors', 'import']
const ADD_LABEL: Record<MasterTab, string> = { aliases: '별칭 추가', parts: '부품 추가', vehicles: '차량 추가', vendors: '거래처 추가' }
const TAB_LABEL: Record<MasterTab, string> = { aliases: '별칭', parts: '부품', vehicles: '차량', vendors: '거래처' }

/** 사용 여부: 대부분 ‘사용’이라 글자만, ‘중지’는 흐린 글자로 구분 */
function Active({ active }: { active: boolean }) {
  return active ? <span>사용</span> : <span className="muted">중지</span>
}

/** 줄 끝 수정·삭제(중지된 줄은 복구) 버튼 */
function RowActions({ target, onEdit, onDelete }: { target: MasterTarget; onEdit: () => void; onDelete: () => void }) {
  return (
    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
      <EditButton size="sm" onClick={onEdit} disabled={!target.row.active} />
      {target.row.active ? (
        <DeleteButton size="sm" onClick={onDelete} />
      ) : (
        <Button size="sm" icon="refresh" onClick={onDelete}>
          복구
        </Button>
      )}
    </div>
  )
}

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
  parts: '표준코드·표준품명·부품종류 검색',
  vehicles: '차량번호·차종·동력·연식 검색',
  vendors: '거래처 이름·다른 표기 검색',
}

/** A-08 부품목록·별칭, A-13 차량·거래처 관리, A-09 기존 기록 정리. 파일로 가져오기와 기존 기록 정리는 서버 관리자만 */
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
  const vehicles = useVehiclesQuery()
  const vendors = useVendorsQuery()
  const candidates = useCandidatesQuery('PENDING', canImport)
  const count = { aliases, parts, vehicles, vendors, import: candidates }[tab].data?.length

  const loading =
    (tab === 'aliases' && aliases.isPending) ||
    (tab === 'parts' && parts.isPending) ||
    (tab === 'vehicles' && vehicles.isPending) ||
    (tab === 'vendors' && vendors.isPending)

  const aliasRows = (aliases.data ?? []).filter((a) => has(keyword, a.alias, a.partKind, a.fixedCode, a.fixedVendor))
  const partRows = (parts.data ?? []).filter((p) => has(keyword, p.partCode, p.partName, p.partKind))
  const vehicleRows = (vehicles.data ?? []).filter((v) => has(keyword, v.plateNo, v.vehicleType, POWERTRAIN_LABEL[v.powertrain], v.modelYear))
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
                              <td>{p.partKind}</td>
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

                {tab === 'vehicles' && (
                  <Paginated items={vehicleRows} resetKey={keyword}>
                    {(rows) => (
                      <Table>
                        <caption className="sr-only">차량</caption>
                        <thead>
                          <tr>
                            <th scope="col">차량번호</th>
                            <th scope="col">차종</th>
                            <th scope="col">동력</th>
                            <th scope="col" className="num">
                              연식
                            </th>
                            <th scope="col">상태</th>
                            <th scope="col" className="num">
                              관리
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((v) => (
                            <tr key={v.plateNo}>
                              <td>
                                <b>{v.plateNo}</b>
                              </td>
                              <td>{v.vehicleType}</td>
                              <td>{POWERTRAIN_LABEL[v.powertrain]}</td>
                              <td className="num">{v.modelYear}</td>
                              <td>
                                <Active active={v.active} />
                              </td>
                              {actions({ type: 'vehicles', row: v })}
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
