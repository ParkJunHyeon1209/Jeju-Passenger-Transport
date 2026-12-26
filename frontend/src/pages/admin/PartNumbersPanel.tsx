import { useState } from 'react'
import {
  useDeletePartNumberMutation,
  usePartKindsQuery,
  usePartNumbersQuery,
  usePartsQuery,
  useSavePartNumberMutation,
  useVendorsQuery,
} from '@/api/queries'
import { Field, Form, Hint } from '@/components/domain/masterFormParts'
import { MenuPageHeader } from '@/components/layout/MenuPageHeader'
import { Button, DeleteButton, EditButton } from '@/components/ui/Button'
import { Card, CardBody } from '@/components/ui/Card'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Dropdown } from '@/components/ui/Dropdown'
import { Input, Toolbar, ToolbarSearch } from '@/components/ui/Field'
import { ItemName } from '@/components/ui/ItemName'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState, errorMessage, ErrorState, Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { toast } from '@/components/ui/Toast'
import { includesKeyword } from '@/lib/search'
import type { PartNumber } from '@/types/domain'

/** 품번 등록(target 없음)·수정 */
function PartNumberDialog({ target, onClose }: { target?: PartNumber; onClose: () => void }) {
  const mutation = useSavePartNumberMutation()
  const kinds = usePartKindsQuery()
  const parts = usePartsQuery()
  const vendors = useVendorsQuery()
  const [partNo, setPartNo] = useState(target?.partNo ?? '')
  // 부품종류를 직접 고르기 전에는 지금 연결된 부품의 종류를 보여 줌
  const [pickedKind, setPickedKind] = useState<number | null>(null)
  const [part, setPart] = useState(target?.partId ?? 0)
  const [vendor, setVendor] = useState(target?.vendorId ?? 0)
  const targetKindName = parts.data?.find((p) => p.id === target?.partId)?.kindName
  const kind = pickedKind ?? kinds.data?.find((k) => k.name === targetKindName)?.id ?? 0
  const kindName = kinds.data?.find((k) => k.id === kind)?.name

  const save = () => {
    if (!partNo.trim()) return toast('품번을 입력해 주세요.', 'danger')
    if (!part) return toast('연결할 부품을 골라 주세요.', 'danger')
    mutation.mutate(
      { id: target?.id, partId: part, partNo: partNo.trim(), vendorId: vendor || null },
      {
        onSuccess: () => {
          toast(target ? '품번을 고쳤습니다.' : '품번을 등록했습니다.', 'success')
          onClose()
        },
        onError: (e) => toast(errorMessage(e), 'danger'),
      },
    )
  }

  return (
    <Dialog
      open
      title={target ? '품번 수정' : '품번 등록'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" type="submit" form="part-number-form" loading={mutation.isPending}>
            {target ? '저장' : '등록'}
          </Button>
        </>
      }
    >
      <Form
        id="part-number-form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <Field label="품번">
          <Input
            className="code"
            value={partNo}
            maxLength={50}
            onChange={(e) => setPartNo(e.target.value)}
            placeholder="예: 59130-8A700"
            required
          />
        </Field>
        <Field label="부품종류">
          <Dropdown
            block
            value={kind}
            aria-label="부품종류"
            placeholder="부품종류 선택"
            disabled={kinds.isPending}
            options={(kinds.data ?? []).map((k) => ({ value: k.id, label: k.name }))}
            onChange={(v) => {
              setPickedKind(v)
              setPart(0)
            }}
          />
        </Field>
        <Field label="연결할 부품">
          <Dropdown
            block
            value={part}
            aria-label="연결할 부품"
            placeholder={kind ? '부품 선택' : '부품종류를 먼저 고르세요'}
            disabled={!kind || parts.isPending}
            options={(parts.data ?? [])
              .filter((p) => (p.active || p.id === target?.partId) && p.kindName === kindName)
              .map((p) => ({
                value: p.id,
                text: `${p.code} ${p.name}`,
                label: (
                  <>
                    {p.code} <ItemName name={p.name} />
                  </>
                ),
              }))}
            onChange={setPart}
          />
        </Field>
        <Field label="거래처 (선택)">
          <Dropdown
            block
            value={vendor}
            aria-label="거래처"
            disabled={vendors.isPending}
            options={[
              { value: 0, label: '모든 거래처' },
              ...(vendors.data ?? []).filter((v) => v.active || v.id === target?.vendorId).map((v) => ({ value: v.id, label: v.name })),
            ]}
            onChange={setVendor}
          />
        </Field>
        <Hint>거래처를 정하면 그 거래처 서류에 이 품번이 나올 때만 연결합니다. 거래처가 따로 쓰는 번호일 때 고르세요.</Hint>
        {target && <Hint>고친 내용은 다음 서류부터 적용됩니다. 확정 문서는 그대로입니다.</Hint>}
      </Form>
    </Dialog>
  )
}

function DeleteDialog({ target, onClose }: { target: PartNumber; onClose: () => void }) {
  const remove = useDeletePartNumberMutation()
  return (
    <ConfirmDialog
      open
      title="품번 삭제"
      confirmLabel="삭제"
      confirmVariant="danger"
      loading={remove.isPending}
      onConfirm={() =>
        remove.mutate(target.id, {
          onSuccess: () => {
            toast('품번을 삭제했습니다.', 'success')
            onClose()
          },
          onError: (e) => toast(errorMessage(e), 'danger'),
        })
      }
      onClose={onClose}
    >
      <p style={{ margin: '0 0 8px' }}>
        <b className="code">{target.partNo}</b> → {target.partCode} {target.partName}
        {target.vendorName && ` (${target.vendorName} 전용)`}
      </p>
      <p style={{ margin: 0 }}>
        다음 서류부터 이 품번으로 부품을 찾지 않습니다. 확정 문서는 그대로입니다. 되돌리려면 다시 등록해야 합니다.
      </p>
    </ConfirmDialog>
  )
}

/** 품번 관리(DB 관리 > 품번 관리). 서류의 품번이 여기 있으면 그 표준코드로 바로 연결됨 */
export function PartNumbersPanel() {
  const numbers = usePartNumbersQuery()
  const [keyword, setKeyword] = useState('')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<PartNumber | null>(null)
  const [deleting, setDeleting] = useState<PartNumber | null>(null)
  const rows = (numbers.data ?? []).filter((n) => includesKeyword(keyword, n.partNo, n.partCode, n.partName, n.vendorName))

  return (
    <>
      <MenuPageHeader count={numbers.data?.length} />
      <Card>
        <CardBody>
          <Toolbar>
            <ToolbarSearch>
              <Input
                type="search"
                placeholder="품번·표준코드·표준품명·거래처 검색"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                aria-label="검색"
              />
            </ToolbarSearch>
            <Button variant="primary" icon="plus" onClick={() => setCreating(true)}>
              품번 등록
            </Button>
          </Toolbar>
          {numbers.isPending ? (
            <Loading />
          ) : numbers.error ? (
            <ErrorState error={numbers.error} onRetry={() => numbers.refetch()} />
          ) : rows.length === 0 ? (
            <EmptyState>품번이 없습니다.</EmptyState>
          ) : (
            <Paginated items={rows} resetKey={keyword}>
              {(page) => (
                <TableWrap>
                  <Table>
                    <caption className="sr-only">품번</caption>
                    <thead>
                      <tr>
                        <th scope="col">품번</th>
                        <th scope="col" className="col-wide">표준코드</th>
                        <th scope="col">표준품명</th>
                        <th scope="col">거래처</th>
                        <th scope="col" className="num">관리</th>
                      </tr>
                    </thead>
                    <tbody>
                      {page.map((n) => (
                        <tr key={n.id}>
                          <td className="code">
                            <b>{n.partNo}</b>
                          </td>
                          <td className="code col-wide">{n.partCode}</td>
                          <td>
                            <ItemName name={n.partName} />
                            <span className="narrow-sub">{n.partCode}</span>
                          </td>
                          <td className={n.vendorName ? undefined : 'muted'}>{n.vendorName ?? '모든 거래처'}</td>
                          <td>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                              <EditButton size="sm" aria-label={`${n.partNo} 수정`} onClick={() => setEditing(n)} />
                              <DeleteButton size="sm" aria-label={`${n.partNo} 삭제`} onClick={() => setDeleting(n)} />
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
      {creating && <PartNumberDialog onClose={() => setCreating(false)} />}
      {editing && <PartNumberDialog target={editing} onClose={() => setEditing(null)} />}
      {deleting && <DeleteDialog target={deleting} onClose={() => setDeleting(null)} />}
    </>
  )
}
