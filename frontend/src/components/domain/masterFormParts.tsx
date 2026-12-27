import styled from '@emotion/styled'
import type { ReactNode } from 'react'
import { useVehicleTypesQuery } from '@/api/queries'
import { Dropdown } from '@/components/ui/Dropdown'
import { Checkbox, CheckInput, Input, Label } from '@/components/ui/Field'
import { maxYear, selectableTypes, type ApplicationDraft } from '@/lib/partApplication'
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
