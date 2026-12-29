import styled from '@emotion/styled'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError } from '@/api/client'
import type { MasterCsvType } from '@/api/dto'
import {
  useCreateMasterMutation,
  useCreatePartGroupMutation,
  useCreatePartKindMutation,
  useCreateVehicleTypeMutation,
  useNextPartCodeQuery,
  useRefreshNextPartCode,
  usePartGroupsQuery,
  usePartKindsQuery,
  usePartsQuery,
  useSetMasterActiveMutation,
  useUpdateMasterMutation,
  useVehicleTypesQuery,
  useVendorsQuery,
  VendorPartialSaveError,
  type MasterCreate,
  type MasterUpdate,
  type VendorSaveStep,
} from '@/api/queries'
import { Button, DeleteButton } from '@/components/ui/Button'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Dropdown } from '@/components/ui/Dropdown'
import { Input, Label, Textarea } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { ItemName } from '@/components/ui/ItemName'
import { ErrorState, errorMessage, Loading } from '@/components/ui/States'
import { StatusIcon } from '@/components/ui/StatusIcon'
import { toast } from '@/components/ui/Toast'
import { applyCodeUse, byTypeCode, codeUseOf, COMMON_USES } from '@/lib/partCode'
import { buildApplication, maxYear, sameApplication, selectableTypes, toApplicationDraft, type ApplicationDraft } from '@/lib/partApplication'
import { buildPackaging, samePackaging, stockUnitOf, toPackagingDraft, type PackagingDraft } from '@/lib/partPackaging'
import {
  Field,
  FixedInput,
  Form,
  Grid2,
  Grid3,
  Hint,
  PartApplicationFields,
  PartPackagingFields,
  PartUnitField,
  ReadOnly,
} from './masterFormParts'
import { PartKindSelect } from './PartKindSelect'
import {
  PartNumberDialogs,
  PartNumberDraftDialog,
  PartNumberDraftTable,
  PartNumberTable,
  type PartNumberAction,
  type PartNumberDraft,
} from './PartNumbers'
import { POWERTRAIN_LABEL, vendorVatLabel, type Alias, type PartApplication, type Powertrain, type StockItem, type Vehicle, type Vendor } from '@/types/domain'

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

/** 창 아래 버튼 줄의 왼쪽(닫기 버튼 옆)에 두는 안내 글 */
const FooterHint = styled(Hint)`
  flex: 1;
  min-width: 0;
  align-self: center;
`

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
      // 일부만 저장되면 무엇이 저장됐는지는 칸 옆 아이콘으로 보여 줌. 지우다 막힌 표기는 칸이 없어 까닭을 토스트로 알림
      onError: (e) => {
        const partial = e instanceof VendorPartialSaveError ? e : undefined
        const shown = partial && partial.steps.find((s) => !s.saved)?.field !== 'removed'
        toast(shown ? '확인이 필요합니다.' : errorMessage(partial ? partial.cause : e), 'danger')
      },
    })
  }

  return (
    <Dialog
      open
      wide={target.type === 'parts'}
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
      {target.type === 'vendors' && (
        <VendorForm
          id={formId}
          row={target.row}
          partial={update.error instanceof VendorPartialSaveError ? update.error : undefined}
          onSubmit={submit}
        />
      )}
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
        <PartKindSelect
          value={kind}
          onChange={(k) => {
            setKindId(k?.id ?? 0)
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

/** 적용 조건은 재고 목록에 없어 부품 목록에서 찾음 */
function PartForm(props: FormProps<StockItem>) {
  const parts = usePartsQuery()
  const part = parts.data?.find((p) => p.id === props.row.partId)
  if (parts.isPending) return <Loading />
  if (!part) return <ErrorState error={parts.error} onRetry={() => parts.refetch()} />
  return <PartFields {...props} current={part.application} currentPackaging={toPackagingDraft(part, props.row.unit)} />
}

function PartFields({
  id,
  row,
  current,
  currentPackaging,
  onSubmit,
}: FormProps<StockItem> & { current: PartApplication; currentPackaging: PackagingDraft }) {
  const [application, setApplication] = useState(() => toApplicationDraft(current))
  const [name, setName] = useState(row.partName)
  const [unit, setUnit] = useState(row.unit)
  const [packaging, setPackaging] = useState(currentPackaging)
  const [safety, setSafety] = useState(String(row.safetyStock))
  const [numberAction, setNumberAction] = useState<PartNumberAction | null>(null)

  const build = (): MasterUpdate | string => {
    const safetyStock = toNumber(safety)
    if (!name.trim()) return '표준품명을 입력해 주세요.'
    if (!stockUnitOf(packaging, unit)) return '단위를 입력해 주세요.'
    const packed = buildPackaging(packaging)
    if (typeof packed === 'string') return packed
    if (!(safetyStock >= 0)) return '안전재고는 0 이상 숫자로 입력해 주세요.'
    const applied = buildApplication(application)
    if (typeof applied === 'string') return applied
    return {
      type: 'parts',
      id: row.partId,
      name: name.trim(),
      unit: stockUnitOf(packaging, unit),
      safetyStock,
      ...(!samePackaging(packaging, currentPackaging) && { packaging: packed }),
      ...(!sameApplication(applied, current) && applied),
    }
  }

  return (
    <>
      <Form id={id} onSubmit={prevent(() => onSubmit(build()))}>
        <ReadOnly>
          표준코드<b className="code">{row.partCode}</b>
        </ReadOnly>
        <Field label="표준품명">
          <Input value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Grid3>
          <Field label="부품종류">
            <FixedInput value={row.partKind} disabled />
          </Field>
          <PartUnitField value={unit} packaging={packaging} onChange={setUnit} />
          <Field label="안전재고">
            <Input type="number" min={0} inputMode="numeric" value={safety} onChange={(e) => setSafety(e.target.value)} />
          </Field>
        </Grid3>
        <PartPackagingFields value={packaging} onChange={setPackaging} />
        <PartNumberTable partId={row.partId} onAction={setNumberAction} />
        <PartApplicationFields value={application} onChange={setApplication} />
        <Hint>
          적용 조건이나 묶음 단위를 바꿔도 확정 문서는 그대로입니다. 검토 대기 문서에는 문서 상세의 ‘코드 다시 정하기’로 반영합니다.
        </Hint>
      </Form>
      <PartNumberDialogs part={row} action={numberAction} onClose={() => setNumberAction(null)} />
    </>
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
export function VehicleTypeCreateDialog({
  onCreated,
  onClose,
}: {
  onCreated?: (id: number) => void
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
          onCreated?.(created.id)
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
        ...selectableTypes(types.data, [value]).map((t) => ({ value: t.id, label: t.active ? t.name : `${t.name} (중지)` })),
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
  align-items: center;
  gap: 8px;

  > input {
    flex: 1;
    min-width: 0;
  }
`

type VatChoice = 'INCLUDED' | 'EXCLUDED' | 'UNKNOWN'
const VAT_VALUE: Record<VatChoice, boolean | null> = { INCLUDED: true, EXCLUDED: false, UNKNOWN: null }
const vatChoiceOf = (v: boolean | null): VatChoice => (v == null ? 'UNKNOWN' : v ? 'INCLUDED' : 'EXCLUDED')

/** 칸 옆에 저장 결과를 붙인 줄 */
const MarkRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;

  > input,
  > div {
    flex: 1;
    min-width: 0;
  }
`

/** 저장 결과 아이콘 자리. 결과가 없어도 비워 두어 칸 너비가 바뀌지 않게 함 */
const MarkSlot = styled.span`
  flex: none;
  display: inline-flex;
  width: 28px;
  height: 28px;
`

function VendorForm({ id, row, partial, onSubmit }: FormProps<Vendor> & { partial?: VendorPartialSaveError }) {
  const [name, setName] = useState(row.name)
  /** key는 화면에서 줄을 구분하는 값. 이미 저장된 표기는 그 id, 새 줄은 음수 */
  const [aliases, setAliases] = useState(() => row.aliasList.map((a) => ({ key: a.id, text: a.alias })))
  const [vat, setVat] = useState(vatChoiceOf(row.vatIncluded))
  /** 저장된 표기와 저장을 눌러 보낸 표기. 일부만 저장된 뒤 지운 표기도 서버에서 지우려고 모아 둠 */
  const [known, setKnown] = useState(() => row.aliasList.map((a) => a.alias))
  const nextKey = useRef(-1)
  const addRef = useRef<HTMLButtonElement>(null)

  const build = (): MasterUpdate | string => {
    if (!name.trim()) return '거래처명을 입력해 주세요.'
    // 비운 줄은 지운 것으로 봄
    const texts = aliases.map((a) => a.text.trim()).filter(Boolean)
    if (new Set(texts).size !== texts.length) return '같은 표기가 두 번 있습니다. 하나를 지워 주세요.'
    const removedAliases = known.filter((a) => !texts.includes(a))
    setKnown([...new Set([...known, ...texts])])
    return {
      type: 'vendors',
      id: row.id,
      name: name.trim(),
      aliases: texts,
      removedAliases,
      vatIncluded: vat === vatChoiceOf(row.vatIncluded) ? undefined : VAT_VALUE[vat],
    }
  }

  /** 이 칸의 저장 결과. 칸을 고치면 표시가 사라지게 보낸 값과 견줌 */
  const stepOf = (field: VendorSaveStep['field'], value: string) =>
    partial?.steps.find((s) => s.field === field && s.value === value.trim())
  const nameStep = stepOf('name', name)
  const vatStep = stepOf('vat', String(VAT_VALUE[vat]))
  /** 저장이 막힌 칸(뒤의 칸은 막힌 것이 아니라 아직 안 보낸 것). 툴팁에 까닭을 붙임 */
  const blocked = partial?.steps.find((s) => !s.saved)
  const markOf = (step?: VendorSaveStep) => (
    <MarkSlot>
      {step?.saved && <StatusIcon tone="success" icon="check" label="저장됨" />}
      {step?.saved === false && (
        <StatusIcon
          tone="danger"
          icon="x"
          label={step === blocked ? `저장 안 됨: ${errorMessage(partial?.cause)}` : '저장 안 됨'}
        />
      )}
    </MarkSlot>
  )

  return (
    <Form id={id} onSubmit={prevent(() => onSubmit(build()))}>
      <Field label="거래처명">
        <MarkRow>
          <Input
            value={name}
            aria-label="거래처명"
            aria-invalid={nameStep?.saved === false || undefined}
            onChange={(e) => setName(e.target.value)}
            required
          />
          {markOf(nameStep)}
        </MarkRow>
      </Field>
      <Field label="서류 단가의 부가세">
        <MarkRow>
          <div>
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
          </div>
          {markOf(vatStep)}
        </MarkRow>
      </Field>
      {vat !== vatChoiceOf(row.vatIncluded) && (
        <Hint>저장하면 이 거래처의 지난 서류와 결산 금액도 새 기준으로 다시 계산됩니다.</Hint>
      )}
      <AliasFields>
        <legend>다른 표기</legend>
        {aliases.map((a, i) => {
          const step = stepOf('alias', a.text)
          return (
            <AliasRow key={a.key}>
              <Input
                value={a.text}
                maxLength={100}
                aria-label={`다른 표기 ${i + 1}`}
                aria-invalid={step?.saved === false || undefined}
                placeholder="예: (주)한라부품상사"
                autoFocus={a.key < 0}
                onChange={(e) => setAliases((list) => list.map((x) => (x.key === a.key ? { ...x, text: e.target.value } : x)))}
              />
              {markOf(step)}
              <DeleteButton
                aria-label={`다른 표기 ${i + 1} 삭제`}
                onClick={() => {
                  setAliases((list) => list.filter((x) => x.key !== a.key))
                  addRef.current?.focus()
                }}
              />
            </AliasRow>
          )
        })}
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

/** 추가 창에 미리 채울 값(문서 검토에서는 서류 표기, 차량 관리에서는 보던 차종) */
export interface MasterCreateInitial {
  /** 거래처명·부품 품명 */
  name?: string
  plateNo?: string
  vehicleTypeId?: number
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
  const refreshNextCode = useRefreshNextPartCode()
  const formId = `master-create-${type}`

  const submit = (body: MasterCreate | string) => {
    if (typeof body === 'string') {
      toast(body, 'danger')
      return
    }
    create.mutate(body, {
      onSuccess: (created) => {
        const failed = created?.failedNumbers ?? []
        if (failed.length > 0) {
          toast(
            `부품은 추가했지만 품번 ${failed.map((f) => f.partNo).join(', ')}은(는) 등록하지 못했습니다. ${errorMessage(failed[0].error)} 부품 수정에서 다시 등록해 주세요.`,
            'danger',
          )
        } else toast(`${TYPE_LABEL[type]}을(를) 추가했습니다.`, 'success')
        if (created?.id != null) onCreated?.(created.id)
        onClose()
      },
      onError: (e) => {
        if (body.type === 'parts' && e instanceof ApiError && e.code === 'CODE_EXISTS') {
          // 창을 연 사이 다른 사람이 같은 번호를 씀. 칸의 번호를 새로 받고, 바뀐 번호를 보고 다시 누르게 함
          refreshNextCode()
          toast(`${body.code}은(는) 방금 다른 사람이 추가했습니다. 번호를 새로 받았으니 확인하고 ‘추가’를 다시 눌러 주세요.`, 'danger')
        } else toast(errorMessage(e), 'danger')
      },
    })
  }

  return (
    <Dialog
      open
      wide={type === 'parts'}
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
        <PartKindSelect
          value={kind}
          onChange={(k) => {
            setKind(k?.id ?? 0)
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

/** 부품군 목록에서 '목록에 없는 부품군 추가'를 나타내는 값(실제 이름은 비어 있지 않음) */
const ADD_GROUP = ' '

/** 부품군 고르기. 값은 부품군 이름이고, 목록 맨 위 항목으로 새 부품군 추가 창을 엶 */
function PartGroupDropdown({
  value,
  codeOnly,
  locked,
  onChange,
  onAdd,
}: {
  value: string
  /** 고른 뒤 칸에는 영문 코드만 보임(표준코드의 앞 칸). 목록에는 이름도 함께 나옴 */
  codeOnly?: boolean
  /** 부품종류가 정한 부품군이라 바꿀 수 없음 */
  locked?: boolean
  onChange: (name: string) => void
  onAdd: () => void
}) {
  const groups = usePartGroupsQuery()
  return (
    <Dropdown
      block
      value={value}
      aria-label="부품군"
      placeholder="부품군 선택"
      renderValue={codeOnly ? groups.data?.find((g) => g.name === value)?.code : undefined}
      disabled={!groups.data || locked}
      options={[
        {
          value: ADD_GROUP,
          label: (
            <AddOption>
              <Icon name="plus" size={16} />
              목록에 없는 부품군 추가
            </AddOption>
          ),
        },
        ...(groups.data ?? []).map((g) => ({ value: g.name, label: `${g.code} ${g.name}` })),
      ]}
      onChange={(name) => (name === ADD_GROUP ? onAdd() : onChange(name))}
    />
  )
}

/** 부품군 추가. 영문 3글자는 표준코드의 앞 칸이 되므로 이름과 함께 받음 */
function PartGroupCreateDialog({ onCreated, onClose }: { onCreated: (name: string) => void; onClose: () => void }) {
  const create = useCreatePartGroupMutation()
  const nameRef = useRef<HTMLInputElement>(null)
  // autoFocus는 Dialog가 창으로 옮기는 포커스에 덮이므로 그 뒤에 옮김
  useEffect(() => nameRef.current?.focus(), [])
  const [name, setName] = useState('')
  const [code, setCode] = useState('')

  const add = () => {
    if (create.isPending) return
    if (!name.trim()) return toast('부품군 이름을 입력해 주세요.', 'danger')
    if (!/^[A-Z]{3}$/.test(code)) return toast('영문 코드는 대문자 3글자로 입력해 주세요(예: BRK).', 'danger')
    create.mutate(
      { code, name: name.trim() },
      {
        onSuccess: (created) => {
          toast(`부품군 ‘${created.code} ${created.name}’을(를) 추가했습니다.`, 'success')
          onCreated(created.name)
          onClose()
        },
        onError: (e) => toast(errorMessage(e), 'danger'),
      },
    )
  }

  return (
    <Dialog
      open
      title="부품군 추가"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" type="submit" form="part-group-create" loading={create.isPending}>
            추가
          </Button>
        </>
      }
    >
      <Form id="part-group-create" onSubmit={prevent(add)}>
        <Grid2>
          <Field label="부품군 이름">
            <Input ref={nameRef} value={name} maxLength={50} onChange={(e) => setName(e.target.value)} placeholder="예: 브레이크" required />
          </Field>
          <Field label="영문 코드 (3글자)">
            <Input
              className="code"
              value={code}
              maxLength={3}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="예: BRK"
              required
            />
          </Field>
        </Grid2>
        <Hint>영문 코드는 표준코드의 앞 세 글자가 됩니다. 추가한 뒤에는 화면에서 바꾸거나 지울 수 없습니다.</Hint>
      </Form>
    </Dialog>
  )
}

/** 없는 부품종류를 새로 추가하기 전 확인 창. 서버가 부품군을 함께 받으므로 여기서 고름 */
function PartKindCreateDialog({
  name,
  onCreated,
  onClose,
}: {
  name: string
  onCreated: (id: number) => void
  onClose: () => void
}) {
  const create = useCreatePartKindMutation()
  const [group, setGroup] = useState('')
  const [addingGroup, setAddingGroup] = useState(false)

  const add = () =>
    create.mutate(
      { name, partGroup: group },
      {
        onSuccess: (created) => {
          toast(`부품종류 ‘${created.name}’을(를) 추가했습니다.`, 'success')
          onCreated(created.id)
          onClose()
        },
        onError: (e) => toast(errorMessage(e), 'danger'),
      },
    )

  return (
    <ConfirmDialog
      open
      title={`없는 부품종류입니다. ‘${name}’을(를) 새로 추가할까요?`}
      confirmLabel="추가"
      loading={create.isPending}
      confirmDisabled={!group}
      onConfirm={add}
      onClose={onClose}
    >
      <p style={{ marginTop: 0 }}>
        추가하면 바로 등록되어 부품을 저장하지 않아도 남고, 화면에서 지울 수 없습니다. 같은 뜻의 종류가 이미 있는지 먼저 확인해 주세요.
      </p>
      <Field label="부품군">
        <PartGroupDropdown value={group} onChange={setGroup} onAdd={() => setAddingGroup(true)} />
      </Field>
      {addingGroup && <PartGroupCreateDialog onCreated={setGroup} onClose={() => setAddingGroup(false)} />}
    </ConfirmDialog>
  )
}

function PartCreateForm({ id, initial, onSubmit }: CreateFormProps) {
  const [kind, setKind] = useState(initial?.partKindId ?? 0)
  /** 새로 추가할지 확인 중인 부품종류 이름 */
  const [newKind, setNewKind] = useState<string | null>(null)
  /** 부품종류를 고르기 전에 표준코드 앞 칸에서 고른 부품군 이름 */
  const [pickedGroup, setPickedGroup] = useState('')
  const [addingGroup, setAddingGroup] = useState(false)
  /** 쓰는 차나 적용범위를 직접 정했는지. 부품종류도 고르지 않았으면 가운데 칸을 비워 둠 */
  const [usePicked, setUsePicked] = useState(false)
  const [name, setName] = useState(initial?.name ?? '')
  const [unit, setUnit] = useState('EA')
  const [packaging, setPackaging] = useState(() => toPackagingDraft())
  const [application, setApplication] = useState(() => toApplicationDraft())
  const [safety, setSafety] = useState('0')
  const [price, setPrice] = useState('')
  const [numbers, setNumbers] = useState<PartNumberDraft[]>([])
  /** 쓰는 차를 고르지 않아 모든 차량용으로 저장해도 되는지 확인 중인 부품 */
  const [confirming, setConfirming] = useState<MasterCreate | null>(null)
  /** 열려 있는 품번 입력 창 */
  const [numberForm, setNumberForm] = useState<{ target?: PartNumberDraft } | null>(null)

  const kindGroup = (usePartKindsQuery().data ?? []).find((k) => k.id === kind)?.partGroup ?? ''
  // 코드는 저장한 뒤 바꿀 수 없으므로, 부품종류를 고르면 앞 칸은 항상 그 종류의 부품군
  const group = kind ? kindGroup : pickedGroup
  const groupCode = (usePartGroupsQuery().data ?? []).find((g) => g.name === group)?.code
  const types = useVehicleTypesQuery().data ?? []
  // 가운데 칸은 따로 저장하지 않고 적용 조건에서 정하므로, 코드와 적용 조건이 어긋나지 않음
  const useCode = usePicked || kind ? codeUseOf(application, types) : ''
  const next = useNextPartCodeQuery(groupCode && useCode ? `${groupCode}-${useCode}` : null)
  const code = next.isFetching ? undefined : next.data
  const changeApplication = (value: ApplicationDraft) => {
    setApplication(value)
    setUsePicked(true)
  }

  const build = (): MasterCreate | string => {
    if (!name.trim()) return '표준품명을 입력해 주세요.'
    if (!kind) return '부품종류를 골라 주세요.'
    if (!groupCode) return `부품군 ‘${group}’이(가) 등록되어 있지 않습니다. 앞 칸의 ‘목록에 없는 부품군 추가’에서 먼저 추가해 주세요.`
    if (!stockUnitOf(packaging, unit)) return '단위를 입력해 주세요.'
    const packed = buildPackaging(packaging)
    if (typeof packed === 'string') return packed
    const applied = buildApplication(application)
    if (typeof applied === 'string') return applied
    if (next.isError) return errorMessage(next.error)
    if (!code) return '다음 번호를 불러오는 중입니다. 잠시 뒤 다시 눌러 주세요.'
    const safetyStock = toNumber(safety)
    const lastPrice = toOptional(price)
    if (!(safetyStock >= 0)) return '안전재고는 0 이상 숫자로 입력해 주세요.'
    if (lastPrice != null && !(lastPrice >= 0)) return '기준단가는 0 이상 숫자로 입력해 주세요.'
    return {
      type: 'parts',
      code,
      name: name.trim(),
      partKindId: kind,
      ...applied,
      unit: stockUnitOf(packaging, unit),
      safetyStock,
      lastPrice,
      packaging: packed,
      partNumbers: numbers.map(({ partNo, vendorId }) => ({ partNo, vendorId })),
    }
  }

  const submit = () => {
    const body = build()
    if (typeof body === 'string' || usePicked) onSubmit(body)
    else setConfirming(body)
  }

  return (
    <>
      <Form id={id} onSubmit={prevent(submit)}>
        <div role="group" aria-label="표준코드">
          <Label as="div">표준코드</Label>
          <Grid3>
            <PartGroupDropdown codeOnly locked={!!groupCode && !!kind} value={group} onChange={setPickedGroup} onAdd={() => setAddingGroup(true)} />
            <Dropdown
              block
              // 저절로 채운 ALL은 아직 고른 값이 아니므로, ALL을 직접 고르는 것도 고른 것으로 받음
              value={usePicked ? useCode : ''}
              aria-label="쓰는 차"
              placeholder="쓰는 차 선택"
              renderValue={useCode || undefined}
              options={[
                ...COMMON_USES,
                ...types
                  .filter((t) => t.active || t.code === useCode)
                  .sort(byTypeCode)
                  .map((t) => ({ code: t.code, label: t.name })),
              ].map((u) => ({ value: u.code, label: `${u.code} ${u.label}` }))}
              onChange={(value) => changeApplication(applyCodeUse(application, value, types))}
            />
            <FixedInput className="code" readOnly aria-label="번호" value={code?.split('-')[2] ?? ''} placeholder="번호 자동" />
          </Grid3>
        </div>
        <Hint>
          {code ? (
            <>
              저장할 표준코드: <b className="code">{code}</b>
            </>
          ) : next.isError ? (
            errorMessage(next.error)
          ) : (
            '부품종류를 고르면 저절로 채워집니다. 특정 차에만 쓰면 가운데 칸을 바꿔 주세요.'
          )}
          <br />
          여러 차종에 쓰면 아래 적용 차종에서 더 고르세요. 코드에는 맨 앞 차종이 들어갑니다.
        </Hint>
        <Field label="표준품명">
          <Input value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Grid3>
          <Field label="부품종류">
            <PartKindSelect value={kind} onChange={(k) => setKind(k?.id ?? 0)} onCreate={setNewKind} />
          </Field>
          <PartUnitField value={unit} packaging={packaging} onChange={setUnit} />
          <Field label="안전재고">
            <Input type="number" min={0} inputMode="numeric" value={safety} onChange={(e) => setSafety(e.target.value)} />
          </Field>
        </Grid3>
        <PartPackagingFields value={packaging} onChange={setPackaging} />
        <PartNumberDraftTable value={numbers} onChange={setNumbers} onOpen={(target) => setNumberForm({ target })} />
        <PartApplicationFields value={application} onChange={changeApplication} />
        <Field label="기준단가 (선택)">
          <Input type="number" min={0} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
      </Form>
      {numberForm && (
        <PartNumberDraftDialog
          value={numbers}
          target={numberForm.target}
          onChange={setNumbers}
          onClose={() => setNumberForm(null)}
        />
      )}
      {newKind != null && (
        <PartKindCreateDialog name={newKind} onCreated={setKind} onClose={() => setNewKind(null)} />
      )}
      {addingGroup && <PartGroupCreateDialog onCreated={setPickedGroup} onClose={() => setAddingGroup(false)} />}
      {confirming && (
        <ConfirmDialog
          open
          title="모든 차량에 쓰는 부품인가요?"
          confirmLabel="모든 차량용으로 추가"
          onConfirm={() => {
            setUsePicked(true)
            setConfirming(null)
            onSubmit(confirming)
          }}
          onClose={() => setConfirming(null)}
        >
          쓰는 차를 고르지 않아 <b className="code">{code}</b>(으)로 저장합니다. 표준코드는 저장한 뒤 바꿀 수 없습니다. 특정 차에만 쓰면 닫고 표준코드의 가운데 칸을 바꿔 주세요.
        </ConfirmDialog>
      )}
    </>
  )
}

function VehicleCreateForm({ id, initial, onSubmit }: CreateFormProps) {
  const [plate, setPlate] = useState(initial?.plateNo ?? '')
  const [typeId, setTypeId] = useState(initial?.vehicleTypeId ?? 0)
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
