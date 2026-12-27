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

/** 품번 등록(target 없음)·수정 */
function SaveDialog({ part, target, onClose }: { part: PartRef; target?: PartNumber; onClose: () => void }) {
  const mutation = useSavePartNumberMutation()
  const vendors = useVendorsQuery()
  const [partNo, setPartNo] = useState(target?.partNo ?? '')
  const [vendor, setVendor] = useState(target?.vendorId ?? 0)

  const save = () => {
    if (!partNo.trim()) return toast('품번을 입력해 주세요.', 'danger')
    mutation.mutate(
      { id: target?.id, partId: part.partId, partNo: partNo.trim(), vendorId: vendor || null },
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
        <ReadOnly>
          {part.partCode}
          <b>{part.partName}</b>
        </ReadOnly>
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

/** 겹쳐 뜨는 창. 부품 수정 양식(form) 안에 양식을 또 넣을 수 없어 표와 따로 둠 */
export function PartNumberDialogs({ part, action, onClose }: { part: PartRef; action: PartNumberAction | null; onClose: () => void }) {
  if (!action) return null
  return action.type === 'delete' ? (
    <DeleteDialog target={action.target} onClose={onClose} />
  ) : (
    <SaveDialog part={part} target={action.target} onClose={onClose} />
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
      ) : rows.length === 0 ? (
        <Hint>등록한 품번이 없습니다.</Hint>
      ) : (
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
                      <EditButton size="sm" aria-label={`${n.partNo} 수정`} onClick={() => onAction({ type: 'save', target: n })} />
                      <DeleteButton size="sm" aria-label={`${n.partNo} 삭제`} onClick={() => onAction({ type: 'delete', target: n })} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </NumberTable>
        </TableWrap>
      )}
      <Hint style={{ marginTop: 8 }}>품번은 등록·수정·삭제하면 바로 저장됩니다.</Hint>
    </section>
  )
}
