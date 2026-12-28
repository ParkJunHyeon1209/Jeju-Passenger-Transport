import styled from '@emotion/styled'
import { useState } from 'react'
import { useDeletePartNumberMutation, usePartNumbersQuery, useSavePartNumberMutation, useVendorsQuery } from '@/api/queries'
import { Button, DeleteButton, EditButton } from '@/components/ui/Button'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Dropdown } from '@/components/ui/Dropdown'
import { Input } from '@/components/ui/Field'
import { errorMessage, ErrorState, Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { toast } from '@/components/ui/Toast'
import { squash } from '@/lib/partKindSearch'
import type { PartNumber, StockItem } from '@/types/domain'
import { Field, Form, Hint, ReadOnly } from './masterFormParts'

type PartRef = Pick<StockItem, 'partId' | 'partCode' | 'partName'>

/** 부품 수정 창 위에 겹쳐 띄울 창 */
export type PartNumberAction = { type: 'save'; target?: PartNumber } | { type: 'delete'; target: PartNumber }

const Head = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;

  h3 {
    margin: 0;
    ${({ theme }) => theme.typography.bodyStrong}
    color: ${({ theme }) => theme.status.info.fg};
  }
`

/** 연한 파랑 머리로 창 안의 입력칸과 구분 */
const NumberTable = styled(Table)`
  th {
    color: ${({ theme }) => theme.status.info.fg};
    background: ${({ theme }) => theme.status.info.bg};
  }
`

/** 품번 입력 창(target 없으면 등록, 있으면 수정). 저장은 부르는 쪽에서 함 */
function NumberFormDialog({
  part,
  target,
  hint,
  loading,
  onSave,
  onClose,
}: {
  /** 아직 추가하지 않은 부품이면 없음 */
  part?: PartRef
  target?: Pick<PartNumber, 'partNo' | 'vendorId'>
  hint?: string
  loading?: boolean
  onSave: (value: { partNo: string; vendorId: number | null; vendorName: string | null }) => void
  onClose: () => void
}) {
  const vendors = useVendorsQuery()
  const [partNo, setPartNo] = useState(target?.partNo ?? '')
  const [vendor, setVendor] = useState(target?.vendorId ?? 0)

  const save = () => {
    if (!partNo.trim()) return toast('품번을 입력해 주세요.', 'danger')
    onSave({
      partNo: partNo.trim(),
      vendorId: vendor || null,
      vendorName: vendors.data?.find((v) => v.id === vendor)?.name ?? null,
    })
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
          <Button variant="primary" type="submit" form="part-number-form" loading={loading}>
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
        {part && (
          <ReadOnly>
            {part.partCode}
            <b>{part.partName}</b>
          </ReadOnly>
        )}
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
        {hint && <Hint>{hint}</Hint>}
      </Form>
    </Dialog>
  )
}

/** 등록된 부품의 품번 등록(target 없음)·수정 */
function SaveDialog({ part, target, onClose }: { part: PartRef; target?: PartNumber; onClose: () => void }) {
  const mutation = useSavePartNumberMutation()
  return (
    <NumberFormDialog
      part={part}
      target={target}
      hint={target && '고친 내용은 다음 서류부터 적용됩니다. 확정 문서는 그대로입니다.'}
      loading={mutation.isPending}
      onSave={({ partNo, vendorId }) =>
        mutation.mutate(
          { id: target?.id, partId: part.partId, partNo, vendorId },
          {
            onSuccess: () => {
              toast(target ? '품번을 고쳤습니다.' : '품번을 등록했습니다.', 'success')
              onClose()
            },
            onError: (e) => toast(errorMessage(e), 'danger'),
          },
        )
      }
      onClose={onClose}
    />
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

/** 겹쳐 뜨는 창. 부품 수정 양식(form) 안에 양식을 또 넣을 수 없어 표와 따로 둠 */
export function PartNumberDialogs({ part, action, onClose }: { part: PartRef; action: PartNumberAction | null; onClose: () => void }) {
  if (!action) return null
  return action.type === 'delete' ? (
    <DeleteDialog target={action.target} onClose={onClose} />
  ) : (
    <SaveDialog part={part} target={action.target} onClose={onClose} />
  )
}

/** 품번 표. 부품 수정과 부품 추가가 함께 씀 */
function NumberRows<T extends Pick<PartNumber, 'id' | 'partNo' | 'vendorName'>>({
  rows,
  onEdit,
  onDelete,
}: {
  rows: T[]
  onEdit: (row: T) => void
  onDelete: (row: T) => void
}) {
  if (rows.length === 0) return <Hint>등록한 품번이 없습니다.</Hint>
  return (
    <TableWrap>
      <NumberTable>
        <caption className="sr-only">품번</caption>
        <thead>
          <tr>
            <th scope="col">품번</th>
            <th scope="col">거래처</th>
            <th scope="col" className="num">관리</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((n) => (
            <tr key={n.id}>
              <td className="code">
                <b>{n.partNo}</b>
              </td>
              <td className={n.vendorName ? undefined : 'muted'}>{n.vendorName ?? '모든 거래처'}</td>
              <td>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                  <EditButton size="sm" aria-label={`${n.partNo} 수정`} onClick={() => onEdit(n)} />
                  <DeleteButton size="sm" aria-label={`${n.partNo} 삭제`} onClick={() => onDelete(n)} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </NumberTable>
    </TableWrap>
  )
}

/** 부품 하나의 품번 목록(부품 수정 창 안). 서류의 품번이 여기 있으면 그 표준코드로 바로 연결됨. 창의 ‘저장’과 상관없이 바로 저장함 */
export function PartNumberTable({ partId, onAction }: { partId: number; onAction: (action: PartNumberAction) => void }) {
  const numbers = usePartNumbersQuery()
  const rows = (numbers.data ?? []).filter((n) => n.partId === partId)

  return (
    <section aria-label="품번">
      <Head>
        <h3>품번{numbers.data && ` ${rows.length}개`}</h3>
        <Button size="sm" icon="plus" onClick={() => onAction({ type: 'save' })}>
          품번 등록
        </Button>
      </Head>
      {numbers.isPending ? (
        <Loading />
      ) : numbers.error ? (
        <ErrorState error={numbers.error} onRetry={() => numbers.refetch()} />
      ) : (
        <NumberRows
          rows={rows}
          onEdit={(target) => onAction({ type: 'save', target })}
          onDelete={(target) => onAction({ type: 'delete', target })}
        />
      )}
      <Hint style={{ marginTop: 8 }}>품번은 등록·수정·삭제하면 바로 저장됩니다.</Hint>
    </section>
  )
}

/** 부품 추가 창에서 적어 둔 품번. 부품이 생긴 뒤 등록하므로 id는 화면에서만 쓰는 번호 */
export type PartNumberDraft = Pick<PartNumber, 'id' | 'partNo' | 'vendorId' | 'vendorName'>

/** 부품 추가 창의 품번 목록. ‘추가’를 눌러 부품을 저장할 때 함께 등록함 */
export function PartNumberDraftTable({
  value,
  onChange,
  onOpen,
}: {
  value: PartNumberDraft[]
  onChange: (value: PartNumberDraft[]) => void
  /** 입력 창 열기(target 없으면 등록) */
  onOpen: (target?: PartNumberDraft) => void
}) {
  return (
    <section aria-label="품번">
      <Head>
        <h3>품번 {value.length}개</h3>
        <Button size="sm" icon="plus" onClick={() => onOpen()}>
          품번 등록
        </Button>
      </Head>
      <NumberRows rows={value} onEdit={onOpen} onDelete={(row) => onChange(value.filter((n) => n.id !== row.id))} />
      <Hint style={{ marginTop: 8 }}>품번은 아래 ‘추가’를 눌러 부품을 저장할 때 함께 등록됩니다.</Hint>
    </section>
  )
}

/** 부품 추가 창 위에 겹쳐 뜨는 품번 입력 창. 이미 있는 품번은 부품을 저장하기 전에 막음 */
export function PartNumberDraftDialog({
  value,
  target,
  onChange,
  onClose,
}: {
  value: PartNumberDraft[]
  target?: PartNumberDraft
  onChange: (value: PartNumberDraft[]) => void
  onClose: () => void
}) {
  const registered = usePartNumbersQuery().data ?? []
  return (
    <NumberFormDialog
      target={target}
      onSave={(number) => {
        const same = (n: Pick<PartNumber, 'partNo' | 'vendorId'>) =>
          squash(n.partNo) === squash(number.partNo) && n.vendorId === number.vendorId
        const taken = registered.find(same)
        if (taken) return toast(`이미 ${taken.partCode}에 있는 품번입니다.`, 'danger')
        if (value.some((n) => n.id !== target?.id && same(n))) return toast('이미 적은 품번입니다.', 'danger')
        onChange(
          target
            ? value.map((n) => (n.id === target.id ? { ...n, ...number } : n))
            : [...value, { id: Math.max(0, ...value.map((n) => n.id)) + 1, ...number }],
        )
        onClose()
      }}
      onClose={onClose}
    />
  )
}
