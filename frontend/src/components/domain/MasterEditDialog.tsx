import styled from '@emotion/styled'
import { useState, type FormEvent, type ReactNode } from 'react'
import type { MasterCsvType } from '@/api/dto'
import {
  usePartKindsQuery,
  usePartsQuery,
  useSetMasterActiveMutation,
  useUpdateMasterMutation,
  useVehicleTypesQuery,
  type MasterUpdate,
} from '@/api/queries'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Dropdown } from '@/components/ui/Dropdown'
import { Input, Label, Textarea } from '@/components/ui/Field'
import { errorMessage } from '@/components/ui/States'
import { toast } from '@/components/ui/Toast'
import type { Alias, StockItem, Vehicle, Vendor } from '@/types/domain'

/** 수정·삭제할 기준 정보 한 줄 */
export type MasterTarget =
  | { type: 'aliases'; row: Alias }
  | { type: 'parts'; row: StockItem }
  | { type: 'vehicles'; row: Vehicle }
  | { type: 'vendors'; row: Vendor }

const TYPE_LABEL: Record<MasterCsvType, string> = { aliases: '별칭', parts: '부품', vehicles: '차량', vendors: '거래처' }

/** 목록·확인 창에 보여 줄 이름 */
function targetName(t: MasterTarget) {
  switch (t.type) {
    case 'aliases':
      return t.row.alias
    case 'parts':
      return `${t.row.partCode} ${t.row.partName}`
    case 'vehicles':
      return t.row.plateNo
    case 'vendors':
      return t.row.name
  }
}

const targetId = (t: MasterTarget) => (t.type === 'parts' ? t.row.partId : t.row.id)

const Form = styled.form`
  display: grid;
  gap: 14px;
  padding-bottom: 8px;
  color: ${({ theme }) => theme.colors.text};
`

const Grid2 = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
`

const ReadOnly = styled.div`
  font-size: 14px;
  color: ${({ theme }) => theme.colors.textSub};

  b {
    margin-left: 6px;
    color: ${({ theme }) => theme.colors.text};
  }
`

const Hint = styled.p`
  margin: 0;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.textSub};
`

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Label>
      {label}
      {children}
    </Label>
  )
}

/** 연식 상한(내년식까지) */
const maxYear = new Date().getFullYear() + 1

const toNumber = (v: string) => (v.trim() === '' ? NaN : Number(v))

/** A-08·A-13 기준 정보 한 줄 수정 */
export function MasterEditDialog({ target, onClose }: { target: MasterTarget; onClose: () => void }) {
  const update = useUpdateMasterMutation()
  const formId = `master-edit-${target.type}`

  const submit = (body: MasterUpdate | string) => {
    if (typeof body === 'string') {
      toast(body, 'danger')
      return
    }
    update.mutate(body, {
      onSuccess: () => {
        toast(`${TYPE_LABEL[target.type]} 정보를 고쳤습니다.`, 'success')
        onClose()
      },
      onError: (e) => toast(errorMessage(e), 'danger'),
    })
  }

  return (
    <Dialog
      open
      title={`${TYPE_LABEL[target.type]} 수정`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" type="submit" form={formId} loading={update.isPending}>
            저장
          </Button>
        </>
      }
    >
      {target.type === 'aliases' && <AliasForm id={formId} row={target.row} onSubmit={submit} />}
      {target.type === 'parts' && <PartForm id={formId} row={target.row} onSubmit={submit} />}
      {target.type === 'vehicles' && <VehicleForm id={formId} row={target.row} onSubmit={submit} />}
      {target.type === 'vendors' && <VendorForm id={formId} row={target.row} onSubmit={submit} />}
    </Dialog>
  )
}

interface FormProps<T> {
  id: string
  row: T
  /** 고친 값, 또는 입력이 잘못됐을 때 안내 글 */
  onSubmit: (body: MasterUpdate | string) => void
}

const prevent = (fn: () => void) => (e: FormEvent) => {
  e.preventDefault()
  fn()
}

function AliasForm({ id, row, onSubmit }: FormProps<Alias>) {
  const kinds = usePartKindsQuery()
  const parts = usePartsQuery()
  const initialKind = kinds.data?.find((k) => k.name === row.partKind)?.id ?? 0
  const initialPart = parts.data?.find((p) => p.code === row.fixedCode)?.id ?? 0
  const [kindId, setKindId] = useState<number | null>(null)
  const [partId, setPartId] = useState<number | null>(null)
  const kind = kindId ?? initialKind
  const part = partId ?? initialPart
  const kindName = kinds.data?.find((k) => k.id === kind)?.name
  const partOptions = (parts.data ?? []).filter((p) => p.kindName === kindName)

  return (
    <Form
      id={id}
      onSubmit={prevent(() =>
        onSubmit(
          kind ? { type: 'aliases', id: row.id, partKindId: kind, fixedPartId: part || null } : '부품종류를 골라 주세요.',
        ),
      )}
    >
      <ReadOnly>
        서류 표기<b>{row.alias}</b>
      </ReadOnly>
      <Field label="부품종류">
        <Dropdown
          block
          value={kind}
          aria-label="부품종류"
          disabled={kinds.isPending}
          options={(kinds.data ?? []).map((k) => ({ value: k.id, label: k.name }))}
          onChange={(v) => {
            setKindId(v)
            setPartId(0)
          }}
        />
      </Field>
      <Field label="고정 코드">
        <Dropdown
          block
          value={part}
          aria-label="고정 코드"
          disabled={parts.isPending}
          options={[
            { value: 0, label: '고정 안 함 (AI가 차량에 맞춰 고름)' },
            ...partOptions.map((p) => ({ value: p.id, label: `${p.code} ${p.name}` })),
          ]}
          onChange={setPartId}
        />
      </Field>
      <Hint>고정 코드를 정하면 이 표기는 언제나 그 부품으로 연결됩니다.</Hint>
    </Form>
  )
}

function PartForm({ id, row, onSubmit }: FormProps<StockItem>) {
  const [name, setName] = useState(row.partName)
  const [unit, setUnit] = useState(row.unit)
  const [safety, setSafety] = useState(String(row.safetyStock))
  const [opening, setOpening] = useState(String(row.opening))
  const moved = row.confirmedIn > 0 || row.confirmedOut > 0

  const build = (): MasterUpdate | string => {
    const safetyStock = toNumber(safety)
    const openingStock = toNumber(opening)
    if (!name.trim()) return '표준품명을 입력해 주세요.'
    if (!unit.trim()) return '단위를 입력해 주세요.'
    if (!(safetyStock >= 0)) return '안전재고는 0 이상 숫자로 입력해 주세요.'
    if (!(openingStock >= 0)) return '기초재고는 0 이상 숫자로 입력해 주세요.'
    return { type: 'parts', id: row.partId, name: name.trim(), unit: unit.trim(), safetyStock, openingStock }
  }

  return (
    <Form id={id} onSubmit={prevent(() => onSubmit(build()))}>
      <ReadOnly>
        표준코드<b className="code">{row.partCode}</b>
      </ReadOnly>
      <Field label="표준품명">
        <Input value={name} onChange={(e) => setName(e.target.value)} required />
      </Field>
      <Grid2>
        <Field label="부품종류">
          <Input value={row.partKind} disabled />
        </Field>
        <Field label="단위">
          <Input value={unit} onChange={(e) => setUnit(e.target.value)} required />
        </Field>
        <Field label="기초재고">
          <Input
            type="number"
            min={0}
            inputMode="numeric"
            value={opening}
            onChange={(e) => setOpening(e.target.value)}
            disabled={moved}
          />
        </Field>
        <Field label="안전재고">
          <Input type="number" min={0} inputMode="numeric" value={safety} onChange={(e) => setSafety(e.target.value)} />
        </Field>
      </Grid2>
      {moved && <Hint>확정된 입출고가 있는 부품이라 기초재고는 바꿀 수 없습니다.</Hint>}
    </Form>
  )
}

function VehicleForm({ id, row, onSubmit }: FormProps<Vehicle>) {
  const types = useVehicleTypesQuery()
  const [typeId, setTypeId] = useState(row.typeId)
  const [year, setYear] = useState(String(row.modelYear))

  const build = (): MasterUpdate | string => {
    const modelYear = toNumber(year)
    if (!typeId) return '차종을 골라 주세요.'
    if (!Number.isInteger(modelYear) || modelYear < 1990 || modelYear > maxYear)
      return `연식은 1990~${maxYear} 사이로 입력해 주세요.`
    return { type: 'vehicles', id: row.id, vehicleTypeId: typeId, modelYear }
  }

  return (
    <Form id={id} onSubmit={prevent(() => onSubmit(build()))}>
      <ReadOnly>
        차량번호<b>{row.plateNo}</b>
      </ReadOnly>
      <Grid2>
        <Field label="차종">
          <Dropdown
            block
            value={typeId}
            aria-label="차종"
            disabled={types.isPending}
            options={(types.data ?? []).map((t) => ({ value: t.id, label: t.name }))}
            onChange={setTypeId}
          />
        </Field>
        <Field label="연식">
          <Input type="number" min={1990} max={maxYear} value={year} onChange={(e) => setYear(e.target.value)} />
        </Field>
      </Grid2>
      <Hint>차량번호를 바꾸려면 새 차량으로 추가하고 이 차량을 삭제해 주세요.</Hint>
    </Form>
  )
}

function VendorForm({ id, row, onSubmit }: FormProps<Vendor>) {
  const [name, setName] = useState(row.name)
  return (
    <Form
      id={id}
      onSubmit={prevent(() =>
        onSubmit(name.trim() ? { type: 'vendors', id: row.id, name: name.trim() } : '거래처명을 입력해 주세요.'),
      )}
    >
      <Field label="거래처명">
        <Input value={name} onChange={(e) => setName(e.target.value)} required />
      </Field>
      {row.aliases && <Hint>다른 표기: {row.aliases}</Hint>}
    </Form>
  )
}

/**
 * 삭제(사용 중지) 또는 복구 확인.
 * 예전 문서가 이 항목을 가리킬 수 있어 지우지 않고 '중지'로 두며, 언제든 복구할 수 있음.
 */
export function MasterDeleteDialog({ target, onClose }: { target: MasterTarget; onClose: () => void }) {
  const setActive = useSetMasterActiveMutation()
  const [reason, setReason] = useState('')
  const restoring = !target.row.active
  const label = TYPE_LABEL[target.type]

  const confirm = () =>
    setActive.mutate(
      { type: target.type, id: targetId(target), active: restoring, reason },
      {
        onSuccess: () => {
          toast(restoring ? `${label}을(를) 복구했습니다.` : `${label}을(를) 삭제했습니다. ‘복구’로 되돌릴 수 있습니다.`, 'success')
          onClose()
        },
        onError: (e) => toast(errorMessage(e), 'danger'),
      },
    )

  return (
    <ConfirmDialog
      open
      title={restoring ? `${label} 복구` : `${label} 삭제`}
      confirmLabel={restoring ? '복구' : '삭제'}
      confirmVariant={restoring ? 'primary' : 'danger'}
      loading={setActive.isPending}
      onConfirm={confirm}
      onClose={onClose}
    >
      <p style={{ margin: '0 0 8px' }}>
        <b>{targetName(target)}</b>
      </p>
      {restoring ? (
        <p style={{ margin: 0 }}>다시 ‘사용’ 상태로 돌려 AI 연결과 선택지에 나오게 합니다.</p>
      ) : (
        <p style={{ margin: 0 }}>
          AI 연결과 선택지에서 빠지고 목록에는 ‘중지’로 남습니다. 예전 기록은 그대로 두며, 같은 줄의 ‘복구’로 되돌릴 수
          있습니다.
        </p>
      )}
      {!restoring && target.type === 'aliases' && (
        <Label style={{ marginTop: 12 }}>
          사유 (선택)
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 잘못 등록된 표기" />
        </Label>
      )}
    </ConfirmDialog>
  )
}
