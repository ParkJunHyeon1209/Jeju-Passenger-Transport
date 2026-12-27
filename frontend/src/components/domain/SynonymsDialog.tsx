import { useState } from 'react'
import { useDeleteSynonymMutation, useSaveSynonymMutation, useSynonymsQuery } from '@/api/queries'
import { Button, DeleteButton, EditButton } from '@/components/ui/Button'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Input, Toolbar, ToolbarSearch } from '@/components/ui/Field'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState, errorMessage, ErrorState, Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { toast } from '@/components/ui/Toast'
import { includesKeyword } from '@/lib/search'
import type { Synonym } from '@/types/domain'
import { Field, Form, Grid2, Hint } from './masterFormParts'

function EditDialog({ synonym, onClose }: { synonym: Synonym | null; onClose: () => void }) {
  const save = useSaveSynonymMutation()
  const [from, setFrom] = useState(synonym?.fromText ?? '')
  const [to, setTo] = useState(synonym?.toText ?? '')
  const [order, setOrder] = useState(synonym ? String(synonym.sortOrder) : '')
  const [note, setNote] = useState(synonym?.note ?? '')

  const submit = () => {
    if (!from.trim()) return toast('찾을 글자를 입력해 주세요.', 'danger')
    const sortOrder = order.trim() ? Number(order) : null
    if (sortOrder != null && (!Number.isInteger(sortOrder) || sortOrder < 1)) return toast('순서는 1 이상 숫자로 입력해 주세요.', 'danger')
    save.mutate(
      { id: synonym?.id, fromText: from.trim(), toText: to.trim(), sortOrder, note: note.trim() || null },
      {
        onSuccess: () => {
          toast(synonym ? '규칙을 고쳤습니다.' : '규칙을 추가했습니다.', 'success')
          onClose()
        },
        onError: (e) => toast(errorMessage(e), 'danger'),
      },
    )
  }

  return (
    <Dialog
      open
      title={synonym ? '규칙 수정' : '규칙 추가'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" type="submit" form="synonym-form" loading={save.isPending}>
            {synonym ? '저장' : '추가'}
          </Button>
        </>
      }
    >
      <Form
        id="synonym-form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <Grid2>
          <Field label="찾을 글자">
            <Input value={from} maxLength={100} onChange={(e) => setFrom(e.target.value)} placeholder="예: 휠터" required />
          </Field>
          <Field label="바꿀 글자">
            <Input value={to} maxLength={100} onChange={(e) => setTo(e.target.value)} placeholder="비우면 지움" />
          </Field>
        </Grid2>
        <Field label="순서">
          <Input
            type="number"
            min={1}
            inputMode="numeric"
            value={order}
            onChange={(e) => setOrder(e.target.value)}
            placeholder={synonym ? undefined : '비우면 맨 뒤'}
          />
        </Field>
        <Field label="메모 (선택)">
          <Input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="예: 오타" />
        </Field>
        <Hint>글자 안 어디에 있든 바꿉니다. ‘앞’처럼 짧은 글자는 ‘앞유리’ 같은 다른 표기에도 걸리니 주의하세요.</Hint>
      </Form>
    </Dialog>
  )
}

function DeleteDialog({ synonym, onClose }: { synonym: Synonym; onClose: () => void }) {
  const remove = useDeleteSynonymMutation()
  return (
    <ConfirmDialog
      open
      title="규칙 삭제"
      confirmLabel="삭제"
      confirmVariant="danger"
      loading={remove.isPending}
      onConfirm={() =>
        remove.mutate(synonym.id, {
          onSuccess: () => {
            toast('규칙을 삭제했습니다.', 'success')
            onClose()
          },
          onError: (e) => toast(errorMessage(e), 'danger'),
        })
      }
      onClose={onClose}
    >
      <p style={{ margin: '0 0 8px' }}>
        <b>
          {synonym.fromText} → {synonym.toText || '(지움)'}
        </b>
      </p>
      <p style={{ margin: 0 }}>다음에 만드는 묶음부터 쓰지 않습니다. 되돌리려면 다시 추가해야 합니다.</p>
    </ConfirmDialog>
  )
}

/** A-15 표기 묶기 규칙. 기존 기록 정리에서만 쓰므로 그 화면의 버튼으로 엶. 문서 판독에는 쓰지 않음(PRD 7장 라) */
export function SynonymsDialog({ onClose }: { onClose: () => void }) {
  const synonyms = useSynonymsQuery()
  const [keyword, setKeyword] = useState('')
  /** 'new' = 추가 */
  const [editing, setEditing] = useState<Synonym | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Synonym | null>(null)
  const rows = (synonyms.data ?? []).filter((s) => includesKeyword(keyword, s.fromText, s.toText, s.note))

  return (
    <>
      <Dialog
        open
        wide
        title="표기 묶기 규칙"
        onClose={onClose}
        footer={
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
        }
      >
        <Hint style={{ marginBottom: 12 }}>후보를 만들 때 순서대로 적용해 같은 부품의 표기를 묶습니다. 문서 판독에는 쓰지 않습니다.</Hint>
        <Toolbar>
          <ToolbarSearch>
            <Input
              type="search"
              placeholder="찾을 글자·바꿀 글자·메모 검색"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              aria-label="검색"
            />
          </ToolbarSearch>
          <Button variant="primary" icon="plus" onClick={() => setEditing('new')}>
            규칙 추가
          </Button>
        </Toolbar>
        {synonyms.isPending ? (
          <Loading />
        ) : synonyms.error ? (
          <ErrorState error={synonyms.error} onRetry={() => synonyms.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState>규칙이 없습니다.</EmptyState>
        ) : (
          <Paginated items={rows} resetKey={keyword}>
            {(page) => (
              <TableWrap>
                <Table>
                  <caption className="sr-only">표기 묶기 규칙</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="num">순서</th>
                      <th scope="col">찾을 글자</th>
                      <th scope="col">바꿀 글자</th>
                      <th scope="col" className="col-wide">메모</th>
                      <th scope="col" className="num">관리</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.map((s) => (
                      <tr key={s.id}>
                        <td className="num">{s.sortOrder}</td>
                        <td>
                          <b>{s.fromText}</b>
                          {s.note && <span className="narrow-sub">{s.note}</span>}
                        </td>
                        <td className={s.toText ? undefined : 'muted'}>{s.toText || '(지움)'}</td>
                        <td className="muted col-wide">{s.note ?? '-'}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                            <EditButton size="sm" aria-label={`${s.fromText} 수정`} onClick={() => setEditing(s)} />
                            <DeleteButton size="sm" aria-label={`${s.fromText} 삭제`} onClick={() => setDeleting(s)} />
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
      </Dialog>
      {editing && <EditDialog synonym={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && <DeleteDialog synonym={deleting} onClose={() => setDeleting(null)} />}
    </>
  )
}
