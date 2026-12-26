import styled from '@emotion/styled'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { MasterCsvType } from '@/api/dto'
import {
  fetchNextPartCode,
  PART_SCOPE_LABEL,
  useCreateMasterMutation,
  useCreateVehicleTypeMutation,
  usePartKindsQuery,
  usePartsQuery,
  useSetMasterActiveMutation,
  useUpdateMasterMutation,
  useVehicleTypesQuery,
  useVendorsQuery,
  type MasterCreate,
  type MasterUpdate,
  type PartScope,
} from '@/api/queries'
import { Button, DeleteButton } from '@/components/ui/Button'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Dropdown } from '@/components/ui/Dropdown'
import { Checkbox, CheckInput, Input, Label, Textarea } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { ItemName } from '@/components/ui/ItemName'
import { errorMessage } from '@/components/ui/States'
import { toast } from '@/components/ui/Toast'
import { POWERTRAIN_LABEL, vendorVatLabel, type Alias, type Powertrain, type StockItem, type Vehicle, type Vendor } from '@/types/domain'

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
  /* 긴 품목명이 칸을 밀어내 창에 가로 스크롤이 생기지 않게 함(드롭다운에서 말줄임) */
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  padding-bottom: 8px;
  color: ${({ theme }) => theme.colors.text};
`

const Grid2 = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
`

const ReadOnly = styled.div`
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};

  b {
    margin-left: 6px;
    color: ${({ theme }) => theme.colors.text};
  }
`

const Hint = styled.p`
  margin: 0;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textBody};
`

/** 창 아래 버튼 줄의 왼쪽(닫기 버튼 옆)에 두는 안내 글 */
const FooterHint = styled(Hint)`
  flex: 1;
  min-width: 0;
  align-self: center;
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

/** 고정 코드 목록의 한 항목. 긴 품명은 줄여 보여 주고 마우스를 올리면 전체를 보여 줌 */
const partOption = (p: { id: number; code: string; name: string }) => ({
  value: p.id,
  text: `${p.code} ${p.name}`,
  label: (
    <>
      {p.code} <ItemName name={p.name} />
    </>
  ),
})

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
            ...partOptions.map(partOption),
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

  const build = (): MasterUpdate | string => {
    const safetyStock = toNumber(safety)
    if (!name.trim()) return '표준품명을 입력해 주세요.'
    if (!unit.trim()) return '단위를 입력해 주세요.'
    if (!(safetyStock >= 0)) return '안전재고는 0 이상 숫자로 입력해 주세요.'
    return { type: 'parts', id: row.partId, name: name.trim(), unit: unit.trim(), safetyStock }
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
        <Field label="안전재고">
          <Input type="number" min={0} inputMode="numeric" value={safety} onChange={(e) => setSafety(e.target.value)} />
        </Field>
      </Grid2>
    </Form>
  )
}

/** 차종 목록 맨 위의 추가 항목 */
const AddOption = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: ${({ theme }) => theme.colors.primary};
  font-weight: 600;
`

const POWERTRAINS: Powertrain[] = ['ELECTRIC', 'DIESEL']

/** 동력원별 다음 차종 코드(전기 E1·E2…, 디젤 D1·D2…) */
function nextTypeCode(codes: string[], powertrain: Powertrain) {
  const prefix = powertrain === 'ELECTRIC' ? 'E' : 'D'
  const numbers = codes.filter((c) => new RegExp(`^${prefix}\\d+$`).test(c)).map((c) => Number(c.slice(1)))
  return `${prefix}${Math.max(0, ...numbers) + 1}`
}

/** 목록에 없는 차종을 추가하는 창. 차량 창 위에 겹쳐 뜨고, 추가하면 그 차종을 바로 고름 */
function VehicleTypeCreateDialog({
  onCreated,
  onClose,
}: {
  onCreated: (id: number) => void
  onClose: () => void
}) {
  const create = useCreateVehicleTypeMutation()
  const codes = (useVehicleTypesQuery().data ?? []).map((t) => t.code)
  const nameRef = useRef<HTMLInputElement>(null)
  // autoFocus는 Dialog가 창으로 옮기는 포커스에 덮이므로 그 뒤에 옮김
  useEffect(() => nameRef.current?.focus(), [])
  const [name, setName] = useState('')
  const [powertrain, setPowertrain] = useState<Powertrain | ''>('')
  /** 직접 고친 코드. null이면 동력원에 맞는 다음 번호를 씀 */
  const [typedCode, setTypedCode] = useState<string | null>(null)
  const [maker, setMaker] = useState('')
  const code = typedCode ?? (powertrain ? nextTypeCode(codes, powertrain) : '')

  const add = () => {
    if (create.isPending) return
    if (!name.trim()) return toast('차종 이름을 입력해 주세요.', 'danger')
    if (!powertrain) return toast('동력원을 골라 주세요.', 'danger')
    if (!/^[A-Z0-9]{2,3}$/.test(code.trim())) return toast('차종 코드는 영문 대문자와 숫자 2~3자리입니다(예: E6).', 'danger')
    create.mutate(
      { code: code.trim(), name: name.trim(), powertrain, maker: maker.trim() || null },
      {
        onSuccess: (created) => {
          toast('차종을 추가했습니다.', 'success')
          onCreated(created.id)
          onClose()
        },
        onError: (e) => toast(errorMessage(e), 'danger'),
      },
    )
  }

  return (
    <Dialog
      open
      title="차종 추가"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" type="submit" form="vehicle-type-create" loading={create.isPending}>
            추가
          </Button>
        </>
      }
    >
      <Form id="vehicle-type-create" onSubmit={prevent(add)}>
        <Field label="차종 이름">
          <Input
            ref={nameRef}
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
            placeholder="예: 일렉시티Ⅱ EV"
            required
          />
        </Field>
        <Grid2>
          <Field label="동력원">
            <Dropdown
              block
              value={powertrain}
              aria-label="동력원"
              placeholder="동력원 선택"
              options={POWERTRAINS.map((p) => ({ value: p, label: POWERTRAIN_LABEL[p] }))}
              onChange={setPowertrain}
            />
          </Field>
          <Field label="차종 코드">
            <Input
              className="code"
              value={code}
              maxLength={3}
              onChange={(e) => setTypedCode(e.target.value.toUpperCase() || null)}
              placeholder="예: E6"
            />
          </Field>
        </Grid2>
        <Field label="제조사 (선택)">
          <Input value={maker} maxLength={50} onChange={(e) => setMaker(e.target.value)} placeholder="예: 현대" />
        </Field>
        <Hint>차종 코드와 동력원은 추가한 뒤 바꿀 수 없습니다.</Hint>
      </Form>
    </Dialog>
  )
}

/** 차종 목록에서 '목록에 없는 차종 추가'를 나타내는 값(실제 id는 1부터) */
const ADD_TYPE = -1

/** 차량 추가·수정의 차종 칸. 목록 맨 위 항목으로 새 차종 추가 창을 엶 */
function VehicleTypeDropdown({ value, onChange, onAdd }: { value: number; onChange: (id: number) => void; onAdd: () => void }) {
  const types = useVehicleTypesQuery()
  return (
    <Dropdown
      block
      value={value}
      aria-label="차종"
      placeholder="차종 선택"
      disabled={!types.data}
      options={[
        {
          value: ADD_TYPE,
          label: (
            <AddOption>
              <Icon name="plus" size={16} />
              목록에 없는 차종 추가
            </AddOption>
          ),
        },
        ...(types.data ?? []).map((t) => ({ value: t.id, label: t.name })),
      ]}
      onChange={(id) => (id === ADD_TYPE ? onAdd() : onChange(id))}
    />
  )
}

function VehicleForm({ id, row, onSubmit }: FormProps<Vehicle>) {
  const [plate, setPlate] = useState(row.plateNo)
  const [typeId, setTypeId] = useState(row.typeId)
  const [addingType, setAddingType] = useState(false)
  const [year, setYear] = useState(String(row.modelYear))

  const build = (): MasterUpdate | string => {
    const plateNo = plate.replace(/\s+/g, '')
    const modelYear = toNumber(year)
    if (!plateNo) return '차량번호를 입력해 주세요.'
    if (!typeId) return '차종을 골라 주세요.'
    if (!Number.isInteger(modelYear) || modelYear < 1990 || modelYear > maxYear)
      return `연식은 1990~${maxYear} 사이로 입력해 주세요.`
    return { type: 'vehicles', id: row.id, plateNo, vehicleTypeId: typeId, modelYear }
  }

  return (
    <>
      <Form id={id} onSubmit={prevent(() => onSubmit(build()))}>
        <Field label="차량번호">
          <Input value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="예: 제주70자1234" required />
        </Field>
        <Grid2>
          <Field label="차종">
            <VehicleTypeDropdown value={typeId} onChange={setTypeId} onAdd={() => setAddingType(true)} />
          </Field>
          <Field label="연식">
            <Input type="number" min={1990} max={maxYear} value={year} onChange={(e) => setYear(e.target.value)} />
          </Field>
        </Grid2>
      </Form>
      {addingType && <VehicleTypeCreateDialog onCreated={setTypeId} onClose={() => setAddingType(false)} />}
    </>
  )
}

const AliasFields = styled.fieldset`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;

  legend {
    margin-bottom: 6px;
    padding: 0;
    ${({ theme }) => theme.typography.label}
    color: ${({ theme }) => theme.colors.textBody};
  }

  > button {
    justify-self: start;
  }
`

const AliasRow = styled.div`
  display: flex;
  gap: 8px;

  > input {
    flex: 1;
    min-width: 0;
  }
`

type VatChoice = 'INCLUDED' | 'EXCLUDED' | 'UNKNOWN'
const VAT_VALUE: Record<VatChoice, boolean | null> = { INCLUDED: true, EXCLUDED: false, UNKNOWN: null }
const vatChoiceOf = (v: boolean | null): VatChoice => (v == null ? 'UNKNOWN' : v ? 'INCLUDED' : 'EXCLUDED')

function VendorForm({ id, row, onSubmit }: FormProps<Vendor>) {
  const [name, setName] = useState(row.name)
  /** key는 화면에서 줄을 구분하는 값. 이미 저장된 표기는 그 id, 새 줄은 음수 */
  const [aliases, setAliases] = useState(() => row.aliasList.map((a) => ({ key: a.id, text: a.alias })))
  const [vat, setVat] = useState(vatChoiceOf(row.vatIncluded))
  const nextKey = useRef(-1)
  const addRef = useRef<HTMLButtonElement>(null)

  const build = (): MasterUpdate | string => {
    if (!name.trim()) return '거래처명을 입력해 주세요.'
    // 비운 줄은 지운 것으로 봄
    const texts = aliases.map((a) => a.text.trim()).filter(Boolean)
    if (new Set(texts).size !== texts.length) return '같은 표기가 두 번 있습니다. 하나를 지워 주세요.'
    return {
      type: 'vendors',
      id: row.id,
      name: name.trim(),
      aliases: texts,
      removedAliasIds: row.aliasList.filter((a) => !texts.includes(a.alias)).map((a) => a.id),
      vatIncluded: vat === vatChoiceOf(row.vatIncluded) ? undefined : VAT_VALUE[vat],
    }
  }

  return (
    <Form id={id} onSubmit={prevent(() => onSubmit(build()))}>
      <Field label="거래처명">
        <Input value={name} onChange={(e) => setName(e.target.value)} required />
      </Field>
      <Field label="서류 단가의 부가세">
        <Dropdown
          value={vat}
          aria-label="서류 단가의 부가세"
          block
          options={(['INCLUDED', 'EXCLUDED', 'UNKNOWN'] as const).map((value) => ({
            value,
            label: value === 'UNKNOWN' ? '모름 (서류 이름으로 판단)' : vendorVatLabel(VAT_VALUE[value]),
          }))}
          onChange={setVat}
        />
      </Field>
      {vat !== vatChoiceOf(row.vatIncluded) && (
        <Hint>저장하면 이 거래처의 지난 서류와 결산 금액도 새 기준으로 다시 계산됩니다.</Hint>
      )}
      <AliasFields>
        <legend>다른 표기</legend>
        {aliases.map((a, i) => (
          <AliasRow key={a.key}>
            <Input
              value={a.text}
              maxLength={100}
              aria-label={`다른 표기 ${i + 1}`}
              placeholder="예: (주)한라부품상사"
              autoFocus={a.key < 0}
              onChange={(e) => setAliases((list) => list.map((x) => (x.key === a.key ? { ...x, text: e.target.value } : x)))}
            />
            <DeleteButton
              aria-label={`다른 표기 ${i + 1} 삭제`}
              onClick={() => {
                setAliases((list) => list.filter((x) => x.key !== a.key))
                addRef.current?.focus()
              }}
            />
          </AliasRow>
        ))}
        <Button
          ref={addRef}
          size="sm"
          icon="plus"
          onClick={() => {
            const key = nextKey.current--
            setAliases((list) => [...list, { key, text: '' }])
          }}
        >
          표기 추가
        </Button>
      </AliasFields>
      <Hint>서류에 이 이름으로 적혀 있어도 같은 거래처로 연결됩니다. 거래처명을 바꾸면 예전 이름은 다른 표기로 남습니다.</Hint>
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

/* ---------- 추가 ---------- */

const TypeChecks = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding-top: 4px;
`

const CodeRow = styled.div`
  display: flex;
  gap: 8px;

  > input {
    flex: 1;
  }
`

/** 추가 창에 미리 채울 값(문서 검토에서 서류 표기를 그대로 넘김) */
export interface MasterCreateInitial {
  /** 거래처명·부품 품명 */
  name?: string
  plateNo?: string
  partKindId?: number
}

interface CreateFormProps {
  id: string
  initial?: MasterCreateInitial
  /** 새 값, 또는 입력이 잘못됐을 때 안내 글 */
  onSubmit: (body: MasterCreate | string) => void
}

/** 숫자 칸(빈칸이면 null) */
const toOptional = (v: string) => (v.trim() === '' ? null : Number(v))

/** A-08·A-13 기준 정보 한 줄 추가. 백엔드 POST /master/{type} */
export function MasterCreateDialog({
  type,
  initial,
  onCreated,
  onClose,
}: {
  type: MasterCsvType
  initial?: MasterCreateInitial
  /** 추가한 항목의 id(문서 검토에서 바로 고르게 함) */
  onCreated?: (id: number) => void
  onClose: () => void
}) {
  const create = useCreateMasterMutation()
  const formId = `master-create-${type}`

  const submit = (body: MasterCreate | string) => {
    if (typeof body === 'string') {
      toast(body, 'danger')
      return
    }
    create.mutate(body, {
      onSuccess: (created) => {
        toast(`${TYPE_LABEL[type]}을(를) 추가했습니다.`, 'success')
        const id = (created as { id?: number } | null)?.id
        if (id != null) onCreated?.(id)
        onClose()
      },
      onError: (e) => toast(errorMessage(e), 'danger'),
    })
  }

  return (
    <Dialog
      open
      title={`${TYPE_LABEL[type]} 추가`}
      onClose={onClose}
      footer={
        <>
          {type === 'vehicles' && <FooterHint>차량번호의 띄어쓰기는 빼고 저장합니다.</FooterHint>}
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" type="submit" form={formId} loading={create.isPending}>
            추가
          </Button>
        </>
      }
    >
      {type === 'aliases' && <AliasCreateForm id={formId} onSubmit={submit} />}
      {type === 'parts' && <PartCreateForm id={formId} initial={initial} onSubmit={submit} />}
      {type === 'vehicles' && <VehicleCreateForm id={formId} initial={initial} onSubmit={submit} />}
      {type === 'vendors' && <VendorCreateForm id={formId} initial={initial} onSubmit={submit} />}
    </Dialog>
  )
}

function AliasCreateForm({ id, onSubmit }: CreateFormProps) {
  const kinds = usePartKindsQuery()
  const parts = usePartsQuery()
  const vendors = useVendorsQuery()
  const [text, setText] = useState('')
  const [kind, setKind] = useState(0)
  const [part, setPart] = useState(0)
  const [vendor, setVendor] = useState(0)
  const kindName = kinds.data?.find((k) => k.id === kind)?.name
  const partOptions = (parts.data ?? []).filter((p) => p.kindName === kindName)

  const build = (): MasterCreate | string => {
    if (!text.trim()) return '서류 표기를 입력해 주세요.'
    if (!kind) return '부품종류를 골라 주세요.'
    return { type: 'aliases', aliasText: text.trim(), partKindId: kind, fixedPartId: part || null, fixedVendorId: vendor || null }
  }

  return (
    <Form id={id} onSubmit={prevent(() => onSubmit(build()))}>
      <Field label="서류 표기(별칭)">
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="예: 앞패드" required autoFocus />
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
            setKind(v)
            setPart(0)
          }}
        />
      </Field>
      <Field label="고정 코드 (선택)">
        <Dropdown
          block
          value={part}
          aria-label="고정 코드"
          disabled={parts.isPending || !kind}
          options={[
            { value: 0, label: '고정 안 함 (AI가 차량에 맞춰 고름)' },
            ...partOptions.map(partOption),
          ]}
          onChange={setPart}
        />
      </Field>
      <Field label="고정 거래처 (선택)">
        <Dropdown
          block
          value={vendor}
          aria-label="고정 거래처"
          disabled={vendors.isPending}
          options={[
            { value: 0, label: '모든 거래처' },
            ...(vendors.data ?? []).filter((v) => v.active).map((v) => ({ value: v.id, label: v.name })),
          ]}
          onChange={setVendor}
        />
      </Field>
      <Hint>고정 거래처를 정하면 그 거래처 서류에 이 표기가 나올 때만 연결합니다.</Hint>
    </Form>
  )
}

const SCOPES: PartScope[] = ['ALL', 'POWERTRAIN', 'TYPE', 'TYPE_YEAR']

function PartCreateForm({ id, initial, onSubmit }: CreateFormProps) {
  const kinds = usePartKindsQuery()
  const types = useVehicleTypesQuery()
  const [kind, setKind] = useState(initial?.partKindId ?? 0)
  const [code, setCode] = useState('')
  const [suggesting, setSuggesting] = useState(false)
  const [name, setName] = useState(initial?.name ?? '')
  const [unit, setUnit] = useState('개')
  const [scope, setScope] = useState<PartScope>('ALL')
  const [powertrain, setPowertrain] = useState<Powertrain | ''>('')
  const [typeIds, setTypeIds] = useState<number[]>([])
  const [yearFrom, setYearFrom] = useState('')
  const [yearTo, setYearTo] = useState('')
  const [safety, setSafety] = useState('0')
  const [price, setPrice] = useState('')
  const needsTypes = scope === 'TYPE' || scope === 'TYPE_YEAR'

  /** 적은 앞부분(예: BRK-D1)에 이어질 빈 번호 채우기 */
  const suggest = () => {
    const prefix = code.trim().split('-').slice(0, 2).join('-')
    setSuggesting(true)
    fetchNextPartCode(prefix)
      .then(setCode)
      .catch((e) => toast(errorMessage(e), 'danger'))
      .finally(() => setSuggesting(false))
  }

  const toggleType = (typeId: number, on: boolean) =>
    setTypeIds((ids) => (on ? [...ids, typeId] : ids.filter((i) => i !== typeId)))

  const build = (): MasterCreate | string => {
    const c = code.trim()
    if (!kind) return '부품종류를 골라 주세요.'
    if (!/^[A-Z]{3}-[A-Z0-9]{2,3}-\d{3}$/.test(c)) return '표준코드 형식은 부품군-적용-번호입니다(예: BRK-D1-007).'
    if (!name.trim()) return '표준품명을 입력해 주세요.'
    if (!unit.trim()) return '단위를 입력해 주세요.'
    if (scope === 'POWERTRAIN' && !powertrain) return '적용 동력원을 골라 주세요.'
    if (needsTypes && typeIds.length === 0) return '적용 차종을 하나 이상 골라 주세요.'
    const from = toOptional(yearFrom)
    const to = toOptional(yearTo)
    if (scope === 'TYPE_YEAR') {
      if (from == null && to == null) return '적용 연식(시작 또는 끝)을 입력해 주세요.'
      for (const y of [from, to])
        if (y != null && (!Number.isInteger(y) || y < 1990 || y > maxYear)) return `연식은 1990~${maxYear} 사이로 입력해 주세요.`
      if (from != null && to != null && from > to) return '연식 시작이 끝보다 늦습니다.'
    }
    const safetyStock = toNumber(safety)
    const lastPrice = toOptional(price)
    if (!(safetyStock >= 0)) return '안전재고는 0 이상 숫자로 입력해 주세요.'
    if (lastPrice != null && !(lastPrice >= 0)) return '기준단가는 0 이상 숫자로 입력해 주세요.'
    return {
      type: 'parts',
      code: c,
      name: name.trim(),
      partKindId: kind,
      scope,
      powertrain: scope === 'POWERTRAIN' ? (powertrain as Powertrain) : null,
      yearFrom: scope === 'TYPE_YEAR' ? from : null,
      yearTo: scope === 'TYPE_YEAR' ? to : null,
      vehicleTypeIds: needsTypes ? typeIds : [],
      unit: unit.trim(),
      safetyStock,
      lastPrice,
    }
  }

  return (
    <Form id={id} onSubmit={prevent(() => onSubmit(build()))}>
      <Field label="부품종류">
        <Dropdown
          block
          value={kind}
          aria-label="부품종류"
          placeholder="부품종류 선택"
          disabled={kinds.isPending}
          options={(kinds.data ?? []).map((k) => ({ value: k.id, label: k.name }))}
          onChange={setKind}
        />
      </Field>
      <Field label="표준코드">
        <CodeRow>
          <Input
            className="code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="예: BRK-D1-007"
            required
          />
          <Button type="button" onClick={suggest} loading={suggesting} disabled={!code.trim()}>
            다음 번호
          </Button>
        </CodeRow>
      </Field>
      <Hint>앞부분(예: BRK-D1)만 적고 ‘다음 번호’를 누르면 비어 있는 다음 번호를 채웁니다.</Hint>
      <Field label="표준품명">
        <Input value={name} onChange={(e) => setName(e.target.value)} required />
      </Field>
      <Grid2>
        <Field label="적용범위">
          <Dropdown
            block
            value={scope}
            aria-label="적용범위"
            options={SCOPES.map((s) => ({ value: s, label: PART_SCOPE_LABEL[s] }))}
            onChange={setScope}
          />
        </Field>
        <Field label="단위">
          <Input value={unit} onChange={(e) => setUnit(e.target.value)} required />
        </Field>
      </Grid2>
      {scope === 'POWERTRAIN' && (
        <Field label="적용 동력원">
          <Dropdown
            block
            value={powertrain}
            aria-label="적용 동력원"
            placeholder="동력원 선택"
            options={POWERTRAINS.map((p) => ({ value: p, label: POWERTRAIN_LABEL[p] }))}
            onChange={setPowertrain}
          />
        </Field>
      )}
      {needsTypes && (
        <div>
          <Label as="div">적용 차종</Label>
          <TypeChecks>
            {(types.data ?? []).map((t) => (
              <Checkbox key={t.id}>
                <CheckInput type="checkbox" checked={typeIds.includes(t.id)} onChange={(e) => toggleType(t.id, e.target.checked)} />
                {t.name}
              </Checkbox>
            ))}
          </TypeChecks>
        </div>
      )}
      {scope === 'TYPE_YEAR' && (
        <Grid2>
          <Field label="연식 시작">
            <Input type="number" min={1990} max={maxYear} value={yearFrom} onChange={(e) => setYearFrom(e.target.value)} />
          </Field>
          <Field label="연식 끝 (비우면 이후 전부)">
            <Input type="number" min={1990} max={maxYear} value={yearTo} onChange={(e) => setYearTo(e.target.value)} />
          </Field>
        </Grid2>
      )}
      <Grid2>
        <Field label="안전재고">
          <Input type="number" min={0} inputMode="numeric" value={safety} onChange={(e) => setSafety(e.target.value)} />
        </Field>
        <Field label="기준단가 (선택)">
          <Input type="number" min={0} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
      </Grid2>
    </Form>
  )
}

function VehicleCreateForm({ id, initial, onSubmit }: CreateFormProps) {
  const [plate, setPlate] = useState(initial?.plateNo ?? '')
  const [typeId, setTypeId] = useState(0)
  const [addingType, setAddingType] = useState(false)
  const [year, setYear] = useState(() => String(new Date().getFullYear()))

  const build = (): MasterCreate | string => {
    const plateNo = plate.replace(/\s+/g, '')
    const modelYear = toNumber(year)
    if (!plateNo) return '차량번호를 입력해 주세요.'
    if (!typeId) return '차종을 골라 주세요.'
    if (!Number.isInteger(modelYear) || modelYear < 1990 || modelYear > maxYear)
      return `연식은 1990~${maxYear} 사이로 입력해 주세요.`
    return { type: 'vehicles', plateNo, vehicleTypeId: typeId, modelYear }
  }

  return (
    <>
      <Form id={id} onSubmit={prevent(() => onSubmit(build()))}>
        <Field label="차량번호">
          <Input value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="예: 제주70자1234" required autoFocus />
        </Field>
        <Grid2>
          <Field label="차종">
            <VehicleTypeDropdown value={typeId} onChange={setTypeId} onAdd={() => setAddingType(true)} />
          </Field>
          <Field label="연식">
            <Input type="number" min={1990} max={maxYear} value={year} onChange={(e) => setYear(e.target.value)} />
          </Field>
        </Grid2>
      </Form>
      {addingType && <VehicleTypeCreateDialog onCreated={setTypeId} onClose={() => setAddingType(false)} />}
    </>
  )
}

function VendorCreateForm({ id, initial, onSubmit }: CreateFormProps) {
  const [name, setName] = useState(initial?.name ?? '')
  return (
    <Form
      id={id}
      onSubmit={prevent(() => onSubmit(name.trim() ? { type: 'vendors', name: name.trim() } : '거래처명을 입력해 주세요.'))}
    >
      <Field label="거래처명">
        <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      </Field>
      <Hint>서류에 다르게 적히는 이름(다른 표기)과 단가의 부가세 포함 여부는 거래처를 추가한 뒤 ‘수정’에서 넣을 수 있습니다.</Hint>
    </Form>
  )
}
