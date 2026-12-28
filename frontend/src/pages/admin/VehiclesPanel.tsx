import styled from '@emotion/styled'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  downloadMasterCsv,
  useSetVehicleTypeActiveMutation,
  useUpdateVehicleTypeMutation,
  useVehiclesQuery,
  useVehicleTypesQuery,
} from '@/api/queries'
import { ImportButton } from '@/components/domain/ImportButton'
import {
  MasterCreateDialog,
  MasterDeleteDialog,
  MasterEditDialog,
  VehicleTypeCreateDialog,
  type MasterTarget,
} from '@/components/domain/MasterEditDialog'
import { Field, Form, Grid2, Hint, ReadOnly } from '@/components/domain/masterFormParts'
import { MasterImportDialog } from '@/components/domain/MasterImportDialog'
import { Active, RowActions } from '@/components/domain/MasterRow'
import { MenuPageHeader } from '@/components/layout/MenuPageHeader'
import { Button, EditButton } from '@/components/ui/Button'
import { Card, CardBody, PageHeader } from '@/components/ui/Card'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Input, Toolbar, ToolbarSearch } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState, errorMessage, ErrorState, Loading } from '@/components/ui/States'
import { ClickableRow, Table, TableWrap } from '@/components/ui/Table'
import { toast } from '@/components/ui/Toast'
import { usePageTab } from '@/hooks/usePageTab'
import { includesKeyword } from '@/lib/search'
import { POWERTRAIN_LABEL, type Vehicle, type VehicleType } from '@/types/domain'

const Back = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-bottom: 12px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};
`

const TypeLink = styled(Link)`
  font-weight: 700;

  &:hover {
    text-decoration: underline;
  }
`

const SectionTitle = styled.h2`
  margin: 0 0 8px;
  ${({ theme }) => theme.typography.cardTitle}
`

const LIST = '/admin/db?tab=vehicles'
const typeUrl = (id: number) => `/admin/db/vehicles/${id}`

/** 차종 수정. 코드는 표준코드에 들어 있고 동력원은 부품 적용 조건이라 바꿀 수 없음 */
function EditDialog({ type, onClose }: { type: VehicleType; onClose: () => void }) {
  const update = useUpdateVehicleTypeMutation()
  const [name, setName] = useState(type.name)
  const [maker, setMaker] = useState(type.maker ?? '')
  const [segment, setSegment] = useState(type.segment ?? '')

  const save = () => {
    if (!name.trim()) return toast('차종 이름을 입력해 주세요.', 'danger')
    update.mutate(
      { id: type.id, name: name.trim(), maker: maker.trim() || null, segment: segment.trim() || null },
      {
        onSuccess: () => {
          toast('차종 정보를 고쳤습니다.', 'success')
          onClose()
        },
        onError: (e) => toast(errorMessage(e), 'danger'),
      },
    )
  }

  return (
    <Dialog
      open
      title="차종 수정"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" type="submit" form="vehicle-type-edit" loading={update.isPending}>
            저장
          </Button>
        </>
      }
    >
      <Form
        id="vehicle-type-edit"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <ReadOnly>
          차종 코드<b className="code">{type.code}</b> · {POWERTRAIN_LABEL[type.powertrain]}
        </ReadOnly>
        <Field label="차종 이름">
          <Input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Grid2>
          <Field label="제조사 (선택)">
            <Input value={maker} maxLength={50} onChange={(e) => setMaker(e.target.value)} placeholder="예: 현대" />
          </Field>
          <Field label="차급 (선택)">
            <Input value={segment} maxLength={50} onChange={(e) => setSegment(e.target.value)} placeholder="예: 대형 저상버스" />
          </Field>
        </Grid2>
        <Hint>차종 코드와 동력원은 바꿀 수 없습니다.</Hint>
      </Form>
    </Dialog>
  )
}

function ActiveDialog({ type, vehicleCount, onClose }: { type: VehicleType; vehicleCount: number; onClose: () => void }) {
  const setActive = useSetVehicleTypeActiveMutation()
  const restoring = !type.active
  const confirm = () =>
    setActive.mutate(
      { id: type.id, active: restoring },
      {
        onSuccess: () => {
          toast(restoring ? '차종을 복구했습니다.' : '차종을 사용 중지했습니다. ‘복구’로 되돌릴 수 있습니다.', 'success')
          onClose()
        },
        onError: (e) => toast(errorMessage(e), 'danger'),
      },
    )

  return (
    <ConfirmDialog
      open
      title={restoring ? '차종 복구' : '차종 사용 중지'}
      confirmLabel={restoring ? '복구' : '사용 중지'}
      confirmVariant={restoring ? 'primary' : 'danger'}
      loading={setActive.isPending}
      onConfirm={confirm}
      onClose={onClose}
    >
      <p style={{ margin: '0 0 8px' }}>
        <b>
          {type.code} {type.name}
        </b>
      </p>
      <p style={{ margin: 0 }}>
        {restoring
          ? '차량과 부품에서 이 차종을 다시 고를 수 있게 합니다.'
          : `차량과 부품을 추가·수정할 때 이 차종을 새로 고를 수 없게 됩니다. 이미 이 차종인 차량${vehicleCount > 0 ? ` ${vehicleCount}대` : ''}와 부품은 그대로 쓰고, 같은 줄의 ‘복구’로 되돌릴 수 있습니다.`}
      </p>
    </ConfirmDialog>
  )
}

/** 차량 표. 한 차종 안에서는 모든 줄이 같은 값인 차종·동력을 뺌 */
function VehicleTable({ rows, resetKey, showType = false }: { rows: Vehicle[]; resetKey: string; showType?: boolean }) {
  const [editing, setEditing] = useState<MasterTarget | null>(null)
  const [deleting, setDeleting] = useState<MasterTarget | null>(null)

  return (
    <>
      <Paginated items={rows} resetKey={resetKey}>
        {(page) => (
          <TableWrap>
            <Table>
              <caption className="sr-only">차량</caption>
              <thead>
                <tr>
                  <th scope="col">차량번호</th>
                  {showType && <th scope="col">차종</th>}
                  {showType && <th scope="col">동력</th>}
                  <th scope="col" className="num">연식</th>
                  <th scope="col">상태</th>
                  <th scope="col" className="num">관리</th>
                </tr>
              </thead>
              <tbody>
                {page.map((v) => {
                  const target: MasterTarget = { type: 'vehicles', row: v }
                  return (
                    <tr key={v.id}>
                      <td>
                        <b>{v.plateNo}</b>
                      </td>
                      {showType && <td>{v.vehicleType}</td>}
                      {showType && <td>{POWERTRAIN_LABEL[v.powertrain]}</td>}
                      <td className="num">{v.modelYear}</td>
                      <td>
                        <Active active={v.active} />
                      </td>
                      <td>
                        <RowActions target={target} onEdit={() => setEditing(target)} onDelete={() => setDeleting(target)} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </Table>
          </TableWrap>
        )}
      </Paginated>
      {editing && <MasterEditDialog target={editing} onClose={() => setEditing(null)} />}
      {deleting && <MasterDeleteDialog target={deleting} onClose={() => setDeleting(null)} />}
    </>
  )
}

function TypeTable({ rows, vehicles, resetKey }: { rows: VehicleType[]; vehicles?: Vehicle[]; resetKey: string }) {
  const navigate = useNavigate()
  const [editing, setEditing] = useState<VehicleType | null>(null)
  const [switching, setSwitching] = useState<VehicleType | null>(null)
  const countOf = (typeId: number) => vehicles?.filter((v) => v.typeId === typeId).length

  return (
    <>
      <Paginated items={rows} resetKey={resetKey}>
        {(page) => (
          <TableWrap>
            <Table>
              <caption className="sr-only">차종</caption>
              <thead>
                <tr>
                  <th scope="col">코드</th>
                  <th scope="col">차종 이름</th>
                  <th scope="col">동력</th>
                  <th scope="col" className="col-wide">제조사</th>
                  <th scope="col" className="col-wide">차급</th>
                  <th scope="col" className="num">차량 수</th>
                  <th scope="col">상태</th>
                  <th scope="col" className="num">관리</th>
                </tr>
              </thead>
              <tbody>
                {page.map((t) => (
                  <ClickableRow key={t.id} onClick={() => navigate(typeUrl(t.id))}>
                    <td className="code">{t.code}</td>
                    <td>
                      {/* 키보드로도 들어갈 수 있게 이름은 링크로 둠 */}
                      <TypeLink to={typeUrl(t.id)} onClick={(e) => e.stopPropagation()}>
                        {t.name}
                      </TypeLink>
                      <span className="narrow-sub">{[t.maker, t.segment].filter(Boolean).join(' · ')}</span>
                    </td>
                    <td>{POWERTRAIN_LABEL[t.powertrain]}</td>
                    <td className="col-wide">{t.maker ?? '-'}</td>
                    <td className="muted col-wide">{t.segment ?? '-'}</td>
                    <td className="num">{countOf(t.id) ?? '-'}</td>
                    <td>
                      <Active active={t.active} />
                    </td>
                    <td onClick={(e) => e.stopPropagation()} style={{ cursor: 'default' }}>
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <EditButton size="sm" onClick={() => setEditing(t)} disabled={!t.active} />
                        {t.active ? (
                          <Button size="sm" variant="danger" onClick={() => setSwitching(t)}>
                            사용 중지
                          </Button>
                        ) : (
                          <Button size="sm" icon="refresh" onClick={() => setSwitching(t)}>
                            복구
                          </Button>
                        )}
                      </div>
                    </td>
                  </ClickableRow>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        )}
      </Paginated>
      {editing && <EditDialog type={editing} onClose={() => setEditing(null)} />}
      {switching && (
        <ActiveDialog type={switching} vehicleCount={countOf(switching.id) ?? 0} onClose={() => setSwitching(null)} />
      )}
    </>
  )
}

/** 첫 화면: 차종 목록. 검색하면 차종을 거치지 않고 맞는 차량도 바로 보여 줌 */
function TypeList({
  types,
  vehicles,
  keyword,
  onKeyword,
}: {
  types: VehicleType[]
  vehicles?: Vehicle[]
  keyword: string
  onKeyword: (keyword: string) => void
}) {
  const [adding, setAdding] = useState<'type' | 'vehicle' | null>(null)
  const [importing, setImporting] = useState(false)
  const searching = keyword.trim() !== ''
  const typeRows = types.filter((t) => includesKeyword(keyword, t.code, t.name, POWERTRAIN_LABEL[t.powertrain], t.maker, t.segment))
  const vehicleRows = searching ? (vehicles ?? []).filter((v) => includesKeyword(keyword, v.plateNo, v.modelYear)) : []

  return (
    <Card>
      <CardBody>
        <Toolbar>
          <ToolbarSearch>
            <Input
              type="search"
              placeholder="차량번호·연식·차종 이름·코드·동력·제조사·차급 검색"
              value={keyword}
              onChange={(e) => onKeyword(e.target.value)}
              aria-label="검색"
            />
          </ToolbarSearch>
          <Button icon="download" onClick={() => downloadMasterCsv('vehicles', '차량').catch((e) => toast(errorMessage(e), 'danger'))}>
            내보내기
          </Button>
          <ImportButton label="파일로 가져오기" onClick={() => setImporting(true)} />
          <Button icon="plus" onClick={() => setAdding('type')}>
            차종 추가
          </Button>
          <Button variant="primary" icon="plus" onClick={() => setAdding('vehicle')}>
            차량 추가
          </Button>
        </Toolbar>
        {vehicleRows.length > 0 && (
          <section style={{ marginBottom: typeRows.length > 0 ? 24 : 0 }}>
            <SectionTitle>차량 {vehicleRows.length}대</SectionTitle>
            <VehicleTable rows={vehicleRows} resetKey={keyword} showType />
          </section>
        )}
        {typeRows.length > 0 && (
          <section>
            {searching && <SectionTitle>차종 {typeRows.length}개</SectionTitle>}
            <TypeTable rows={typeRows} vehicles={vehicles} resetKey={keyword} />
          </section>
        )}
        {typeRows.length === 0 &&
          vehicleRows.length === 0 &&
          (searching && !vehicles ? (
            <Loading />
          ) : (
            <EmptyState>{searching ? '맞는 차량이나 차종이 없습니다.' : '차종이 없습니다.'}</EmptyState>
          ))}
      </CardBody>
      {adding === 'type' && <VehicleTypeCreateDialog onClose={() => setAdding(null)} />}
      {adding === 'vehicle' && <MasterCreateDialog type="vehicles" onClose={() => setAdding(null)} />}
      {importing && <MasterImportDialog type="vehicles" onClose={() => setImporting(false)} />}
    </Card>
  )
}

/** 차종 하나의 차량 목록 */
function TypeVehicles({ type, vehicles }: { type: VehicleType; vehicles: Vehicle[] }) {
  const [keyword, setKeyword] = useState('')
  const [creating, setCreating] = useState(false)
  const all = vehicles.filter((v) => v.typeId === type.id)
  const rows = all.filter((v) => includesKeyword(keyword, v.plateNo, v.modelYear))

  return (
    <>
      <PageHeader
        title={`${type.name}${type.active ? '' : ' (중지)'}`}
        description={[type.code, POWERTRAIN_LABEL[type.powertrain], type.maker, type.segment, `차량 ${all.length}대`]
          .filter(Boolean)
          .join(' · ')}
      />
      <Card>
        <CardBody>
          <Toolbar>
            <ToolbarSearch>
              <Input
                type="search"
                placeholder="차량번호·연식 검색"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                aria-label="검색"
              />
            </ToolbarSearch>
            <Button
              variant="primary"
              icon="plus"
              disabled={!type.active}
              title={type.active ? undefined : '사용 중지한 차종에는 차량을 추가할 수 없습니다.'}
              onClick={() => setCreating(true)}
            >
              차량 추가
            </Button>
          </Toolbar>
          {rows.length === 0 ? (
            <EmptyState>{all.length === 0 ? '이 차종의 차량이 없습니다.' : '맞는 차량이 없습니다.'}</EmptyState>
          ) : (
            <VehicleTable rows={rows} resetKey={keyword} />
          )}
        </CardBody>
        {creating && (
          <MasterCreateDialog type="vehicles" initial={{ vehicleTypeId: type.id }} onClose={() => setCreating(false)} />
        )}
      </Card>
    </>
  )
}

/** 차종 상세(차량 관리에서 차종을 눌러 들어옴). 차종마다 탭이 따로 열려 차량 관리 탭은 늘 차종 목록임 */
export function VehicleTypePage() {
  const typeId = Number(useParams().typeId)
  const types = useVehicleTypesQuery()
  const vehicles = useVehiclesQuery()
  const type = types.data?.find((t) => t.id === typeId)
  const failed = [types, vehicles].find((q) => q.error)
  usePageTab({ title: type && `${type.name} 차량` })

  return (
    <>
      <Back to={LIST}>
        <Icon name="chevronLeft" size={18} />
        차종 목록
      </Back>
      {failed ? (
        <ErrorState error={failed.error} onRetry={() => failed.refetch()} />
      ) : !types.data || !vehicles.data ? (
        <Loading />
      ) : type ? (
        <TypeVehicles type={type} vehicles={vehicles.data} />
      ) : (
        <EmptyState>없는 차종입니다.</EmptyState>
      )}
    </>
  )
}

/** A-13 차량 관리(DB 관리 > 차량 관리). 차종 목록. 차종을 누르면 그 차종의 차량이 새 탭(VehicleTypePage)으로 열림 */
export function VehiclesPanel() {
  const types = useVehicleTypesQuery()
  const vehicles = useVehiclesQuery()
  const [keyword, setKeyword] = useState('')
  const failed = [types, vehicles].find((q) => q.error)

  return (
    <>
      <MenuPageHeader count={vehicles.data?.length} />
      {failed ? (
        <ErrorState error={failed.error} onRetry={() => failed.refetch()} />
      ) : !types.data ? (
        <Loading />
      ) : (
        <TypeList types={types.data} vehicles={vehicles.data} keyword={keyword} onKeyword={setKeyword} />
      )}
    </>
  )
}
