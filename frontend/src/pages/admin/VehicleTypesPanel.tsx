import { useState } from 'react'
import { useSetVehicleTypeActiveMutation, useUpdateVehicleTypeMutation, useVehiclesQuery, useVehicleTypesQuery } from '@/api/queries'
import { Field, Form, Grid2, Hint, ReadOnly } from '@/components/domain/masterFormParts'
import { VehicleTypeCreateDialog } from '@/components/domain/MasterEditDialog'
import { MenuPageHeader } from '@/components/layout/MenuPageHeader'
import { Button, EditButton } from '@/components/ui/Button'
import { Card, CardBody } from '@/components/ui/Card'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Input, Toolbar, ToolbarSearch } from '@/components/ui/Field'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState, errorMessage, ErrorState, Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { toast } from '@/components/ui/Toast'
import { includesKeyword } from '@/lib/search'
import { POWERTRAIN_LABEL, type VehicleType } from '@/types/domain'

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

/** A-13 차종 관리(DB 관리 > 차종 관리) */
export function VehicleTypesPanel() {
  const types = useVehicleTypesQuery()
  const vehicles = useVehiclesQuery()
  const [keyword, setKeyword] = useState('')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<VehicleType | null>(null)
  const [switching, setSwitching] = useState<VehicleType | null>(null)
  const rows = (types.data ?? []).filter((t) =>
    includesKeyword(keyword, t.code, t.name, POWERTRAIN_LABEL[t.powertrain], t.maker, t.segment),
  )
  const countOf = (typeId: number) => vehicles.data?.filter((v) => v.typeId === typeId).length

  return (
    <>
      <MenuPageHeader count={types.data?.length} />
      <Card>
        <CardBody>
          <Toolbar>
            <ToolbarSearch>
              <Input
                type="search"
                placeholder="코드·차종 이름·동력·제조사·차급 검색"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                aria-label="검색"
              />
            </ToolbarSearch>
            <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
              차종 추가
            </Button>
          </Toolbar>
          {types.isPending ? (
            <Loading />
          ) : types.error ? (
            <ErrorState error={types.error} onRetry={() => types.refetch()} />
          ) : rows.length === 0 ? (
            <EmptyState>차종이 없습니다.</EmptyState>
          ) : (
            <Paginated items={rows} resetKey={keyword}>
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
                        <tr key={t.id}>
                          <td className="code">{t.code}</td>
                          <td>
                            <b>{t.name}</b>
                            <span className="narrow-sub">{[t.maker, t.segment].filter(Boolean).join(' · ')}</span>
                          </td>
                          <td>{POWERTRAIN_LABEL[t.powertrain]}</td>
                          <td className="col-wide">{t.maker ?? '-'}</td>
                          <td className="muted col-wide">{t.segment ?? '-'}</td>
                          <td className="num">{countOf(t.id) ?? '-'}</td>
                          <td className={t.active ? undefined : 'muted'}>{t.active ? '사용' : '중지'}</td>
                          <td>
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
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </TableWrap>
              )}
            </Paginated>
          )}
        </CardBody>
      </Card>
      {creating && <VehicleTypeCreateDialog onClose={() => setCreating(false)} />}
      {editing && <EditDialog type={editing} onClose={() => setEditing(null)} />}
      {switching && (
        <ActiveDialog type={switching} vehicleCount={countOf(switching.id) ?? 0} onClose={() => setSwitching(null)} />
      )}
    </>
  )
}
