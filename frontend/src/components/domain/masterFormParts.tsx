import styled from '@emotion/styled'
import type { ReactNode } from 'react'
import { useVehicleTypesQuery } from '@/api/queries'
import { Dropdown } from '@/components/ui/Dropdown'
import { Checkbox, CheckInput, Input, Label } from '@/components/ui/Field'
import { formatNumber } from '@/lib/format'
import { maxYear, selectableTypes, type ApplicationDraft } from '@/lib/partApplication'
import { buildPackaging, PACKAGING_UNITS, packagingName, stockUnitOf, type CapacityUnit, type PackagingDraft } from '@/lib/partPackaging'
import { PART_SCOPE_LABEL, POWERTRAIN_LABEL, type PartScope, type Powertrain } from '@/types/domain'

/* 기준 정보 추가·수정 창이 함께 쓰는 칸 */

export const Form = styled.form`
  display: grid;
  /* 긴 품목명이 칸을 밀어내 창에 가로 스크롤이 생기지 않게 함(드롭다운에서 말줄임) */
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  padding-bottom: 8px;
  color: ${({ theme }) => theme.colors.text};
`

export const Grid2 = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
`

export const Grid3 = styled(Grid2)`
  grid-template-columns: repeat(3, minmax(0, 1fr));
`

/** 바꿀 수 없는 칸은 회색으로 둠 */
export const FixedInput = styled(Input)`
  background: ${({ theme }) => theme.colors.surface};
  color: ${({ theme }) => theme.colors.textMuted};
`

export const ReadOnly = styled.div`
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};

  b {
    margin-left: 6px;
    color: ${({ theme }) => theme.colors.text};
  }
`

export const Hint = styled.p`
  margin: 0;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textBody};
`

const TypeChecks = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding-top: 4px;
`

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Label>
      {label}
      {children}
    </Label>
  )
}

const SCOPES: PartScope[] = ['ALL', 'POWERTRAIN', 'TYPE', 'TYPE_YEAR']
const POWERTRAINS: Powertrain[] = ['ELECTRIC', 'DIESEL']

/** 부품 적용 조건(적용범위와 그에 따른 동력원·차종·연식). 부품 추가·수정이 함께 씀 */
export function PartApplicationFields({
  value,
  onChange,
}: {
  value: ApplicationDraft
  onChange: (value: ApplicationDraft) => void
}) {
  const types = useVehicleTypesQuery()
  const set = (patch: Partial<ApplicationDraft>) => onChange({ ...value, ...patch })

  return (
    <>
      <Field label="적용범위">
        <Dropdown
          block
          value={value.scope}
          aria-label="적용범위"
          options={SCOPES.map((s) => ({ value: s, label: PART_SCOPE_LABEL[s] }))}
          onChange={(scope) => set({ scope })}
        />
      </Field>
      {value.scope === 'POWERTRAIN' && (
        <Field label="적용 동력원">
          <Dropdown
            block
            value={value.powertrain}
            aria-label="적용 동력원"
            placeholder="동력원 선택"
            options={POWERTRAINS.map((p) => ({ value: p, label: POWERTRAIN_LABEL[p] }))}
            onChange={(powertrain) => set({ powertrain })}
          />
        </Field>
      )}
      {(value.scope === 'TYPE' || value.scope === 'TYPE_YEAR') && (
        <div>
          <Label as="div">적용 차종</Label>
          <TypeChecks>
            {selectableTypes(types.data, value.typeIds).map((t) => (
              <Checkbox key={t.id}>
                <CheckInput
                  type="checkbox"
                  checked={value.typeIds.includes(t.id)}
                  onChange={(e) =>
                    set({ typeIds: e.target.checked ? [...value.typeIds, t.id] : value.typeIds.filter((i) => i !== t.id) })
                  }
                />
                {t.name}
                {!t.active && ' (중지)'}
              </Checkbox>
            ))}
          </TypeChecks>
        </div>
      )}
      {value.scope === 'TYPE_YEAR' && (
        <Grid2>
          <Field label="연식 시작">
            <Input
              type="number"
              min={1990}
              max={maxYear}
              value={value.yearFrom}
              onChange={(e) => set({ yearFrom: e.target.value })}
            />
          </Field>
          <Field label="연식 끝 (비우면 이후 전부)">
            <Input
              type="number"
              min={1990}
              max={maxYear}
              value={value.yearTo}
              onChange={(e) => set({ yearTo: e.target.value })}
            />
          </Field>
        </Grid2>
      )}
    </>
  )
}

const CAPACITY_UNITS: CapacityUnit[] = ['L', 'KG']

/** 서류의 묶음 수량이 재고에 얼마로 들어가는지 보여 주는 글 */
function packagingHint(value: PackagingDraft) {
  if (!value.unit) return 'SET·통·드럼으로 들어오는 부품이면 고르세요. 서류의 수량을 재고 단위로 바꿔 넣습니다.'
  const built = buildPackaging(value)
  const stockUnit = value.unit === 'SET' ? '개' : value.capacityUnit
  const example =
    typeof built === 'string' || !PACKAGING_UNITS.includes(value.unit)
      ? ''
      : `입고 서류의 2${value.unit}은 재고에 ${formatNumber(Math.round(built.size! * 200) / 100)}${stockUnit}로 들어갑니다. `
  return `${example}재고·안전재고·기준단가는 모두 ${stockUnit} 기준입니다.`
}

/** 묶음 단위(SET당 개수, 통·드럼에 든 양). 부품 추가·수정이 함께 씀 */
export function PartPackagingFields({ value, onChange }: { value: PackagingDraft; onChange: (value: PackagingDraft) => void }) {
  const set = (patch: Partial<PackagingDraft>) => onChange({ ...value, ...patch })
  // 요소수처럼 L로 사 오는 부품은 지금 값도 목록에 보여 줌
  const units = value.unit && !PACKAGING_UNITS.includes(value.unit) ? [...PACKAGING_UNITS, value.unit] : PACKAGING_UNITS

  return (
    <div>
      <Grid3>
        <Field label="묶음 단위">
          <Dropdown
            block
            value={value.unit}
            aria-label="묶음 단위"
            options={[{ value: '', label: '없음' }, ...units.map((u) => ({ value: u, label: PACKAGING_UNITS.includes(u) ? u : `${u}로 사 옴` }))]}
            onChange={(unit) => set({ unit })}
          />
        </Field>
        {value.unit && (
          <Field label={value.unit === 'SET' ? '1SET에 든 개수' : `1${packagingName(value.unit)}에 든 양`}>
            <Input
              type="number"
              min={value.unit === 'SET' ? 2 : 0}
              step={value.unit === 'SET' ? 1 : 'any'}
              inputMode="decimal"
              value={value.size}
              onChange={(e) => set({ size: e.target.value })}
              placeholder={value.unit === 'SET' ? '예: 10' : value.unit === '드럼' ? '예: 200' : '예: 20'}
              required
            />
          </Field>
        )}
        {value.unit && value.unit !== 'SET' && (
          <Field label="양의 단위">
            <Dropdown
              block
              value={value.capacityUnit}
              aria-label="양의 단위"
              options={CAPACITY_UNITS.map((u) => ({ value: u, label: u }))}
              onChange={(capacityUnit) => set({ capacityUnit })}
            />
          </Field>
        )}
      </Grid3>
      <Hint style={{ marginTop: 8 }}>{packagingHint(value)}</Hint>
    </div>
  )
}

/** 부품의 단위. 묶음 단위를 고르면 재고를 세는 단위가 정해져 바꿀 수 없음 */
export function PartUnitField({ value, packaging, onChange }: { value: string; packaging: PackagingDraft; onChange: (value: string) => void }) {
  return (
    <Field label="단위">
      {packaging.unit ? (
        <FixedInput value={stockUnitOf(packaging, value)} disabled />
      ) : (
        <Input value={value} onChange={(e) => onChange(e.target.value)} required />
      )}
    </Field>
  )
}
