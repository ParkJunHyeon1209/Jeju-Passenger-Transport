import styled from '@emotion/styled'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { usePartKindsQuery, useVehicleTypesQuery } from '@/api/queries'
import { Button } from '@/components/ui/Button'
import { Dropdown } from '@/components/ui/Dropdown'
import { CheckInput, Input, Label } from '@/components/ui/Field'
import { Table, TableWrap } from '@/components/ui/Table'
import { formatNumber } from '@/lib/format'
import { errorColumns, type ColumnMatch, type FixRow } from '@/lib/importFix'
import type { TableFile } from '@/lib/tableFile'
import { PART_SCOPE_LABEL, POWERTRAIN_LABEL } from '@/types/domain'

/* 파일로 가져오기·불러오기에서 오류를 기본 양식에 맞춰 고치는 부분 */

/** 고치기 창. 목록 위에 한 줄만 엶 */
const Editor = styled.form`
  margin: 0 0 16px;
  padding: 14px 16px 16px;
  border: 1px solid ${({ theme }) => theme.colors.primary};
  border-radius: 8px;

  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: none;
  }

  p {
    margin: 4px 0 0;
  }
`

export const ErrorText = styled.span`
  color: ${({ theme }) => theme.status.danger.fg};
`

const Cells = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
  gap: 12px;
  margin: 12px 0 16px;
`

const Actions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`

const Bar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 0 8px;

  > span {
    margin-right: auto;
  }
`

type CellValues = FixRow['cells']

interface CellProps {
  column: string
  cells: CellValues
  label: string
  invalid: boolean
  disabled: boolean
  /** 적을 때 보여 줄 제안(datalist id) */
  list?: string
  onChange: (changed: CellValues) => void
}

interface ChoiceCellProps extends CellProps {
  options: { value: string; label: string }[]
  /** 비어 있을 때 보이는 글 */
  empty?: string
}

function ChoiceCell({ column, cells, label, invalid, disabled, onChange, options, empty = '선택' }: ChoiceCellProps) {
  return (
    <Dropdown
      block
      value={cells[column]}
      aria-label={label}
      placeholder={cells[column] || empty}
      options={options}
      invalid={invalid}
      disabled={disabled}
      onChange={(value) => onChange({ [column]: value })}
    />
  )
}

/** 차종코드와 차종은 늘 짝이 맞아야 하므로, 어느 칸에서 고르든 둘 다 채움 */
function VehicleTypeCell({ onChange, ...props }: CellProps) {
  const types = (useVehicleTypesQuery().data ?? []).filter((t) => t.active)
  const byCode = props.column === '차종코드'
  return (
    <ChoiceCell
      {...props}
      options={types.map((t) => ({ value: byCode ? t.code : t.name, label: byCode ? `${t.code} · ${t.name}` : t.name }))}
      onChange={(picked) => {
        const type = types.find((t) => (byCode ? t.code : t.name) === picked[props.column])
        if (type) onChange({ 차종코드: type.code, 차종: type.name })
      }}
    />
  )
}

function PartKindCell(props: CellProps) {
  const kinds = usePartKindsQuery().data ?? []
  return <ChoiceCell {...props} options={kinds.map((k) => ({ value: k.name, label: k.name }))} />
}

const same = (values: string[]) => values.map((value) => ({ value, label: value }))
const ACTIVE = same(['사용', '중지'])
const SCOPES = same(Object.values(PART_SCOPE_LABEL))
const POWERTRAINS = [{ value: '', label: '비움' }, ...same(Object.values(POWERTRAIN_LABEL))]

/** 정해진 값만 받는 칸은 고르게 하고, 나머지는 직접 적음 */
function FixCell(props: CellProps) {
  const { column, cells, label, invalid, disabled, list, onChange } = props
  switch (column) {
    case '차종코드':
    case '차종':
      return <VehicleTypeCell {...props} />
    case '부품종류':
      return <PartKindCell {...props} />
    case '적용범위':
      return <ChoiceCell {...props} options={SCOPES} />
    case '동력원':
      return <ChoiceCell {...props} options={POWERTRAINS} />
    case '사용':
      // 비워 두면 서버가 ‘사용’으로 봄
      return <ChoiceCell {...props} empty="사용" options={ACTIVE} />
    default:
      return (
        <Input
          value={cells[column]}
          aria-label={label}
          aria-invalid={invalid}
          list={list}
          disabled={disabled}
          onChange={(e) => onChange({ [column]: e.target.value })}
        />
      )
  }
}

interface FixEditorProps {
  /** 기본 양식의 열 */
  columns: string[]
  row: FixRow
  error?: string
  /** 확인하는 동안 칸을 잠금 */
  busy?: boolean
  /** 직접 적는 열에 보여 줄 제안 */
  suggestions?: Record<string, { value: string; label: string }[]>
  onSave: (cells: CellValues) => void
  onCancel: () => void
}

/** 한 줄을 기본 양식의 칸으로 고치는 창. 줄마다 key를 다르게 줘야 함 */
export function FixEditor({ columns, row, error, busy = false, suggestions = {}, onSave, onCancel }: FixEditorProps) {
  const id = useId()
  const form = useRef<HTMLFormElement>(null)
  const [cells, setCells] = useState(row.cells)
  const bad = error ? errorColumns(columns, error) : []

  useEffect(() => {
    const find = (selector: string) => form.current?.querySelector<HTMLElement>(selector)
    ;(find('[data-bad] :is(input, button)') ?? find('input, button'))?.focus()
  }, [])

  return (
    <Editor
      ref={form}
      aria-label={`${row.lineNo}번 줄 고치기`}
      onSubmit={(e) => {
        e.preventDefault()
        onSave(cells)
      }}
    >
      <fieldset disabled={busy}>
        <b>{row.lineNo}번 줄 고치기</b>
        {error && (
          <p role="alert">
            <ErrorText>{error}</ErrorText>
          </p>
        )}
        <Cells>
          {columns.map((c) => (
            <Label key={c} as="div" data-bad={bad.includes(c) || undefined}>
              {c}
              <FixCell
                column={c}
                cells={cells}
                label={`${row.lineNo}번 줄 ${c}`}
                invalid={bad.includes(c)}
                disabled={busy}
                list={suggestions[c] && `${id}-${c}`}
                onChange={(changed) => setCells((all) => ({ ...all, ...changed }))}
              />
            </Label>
          ))}
        </Cells>
        {Object.entries(suggestions).map(([column, options]) => (
          <datalist key={column} id={`${id}-${column}`}>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </datalist>
        ))}
        <Actions>
          <Button size="sm" variant="ghost" onClick={onCancel}>
            취소
          </Button>
          <Button size="sm" variant="primary" type="submit" loading={busy}>
            고친 내용 저장
          </Button>
        </Actions>
      </fieldset>
    </Editor>
  )
}

/** 목록의 ‘고치기’. 한 줄을 고치는 동안에는 다른 줄을 열지 않아 적던 것이 사라지지 않음 */
export function EditButton({ lineNo, disabled, onClick }: { lineNo: number; disabled: boolean; onClick: () => void }) {
  return (
    <Button size="sm" variant="ghost" aria-label={`${lineNo}번 줄 고치기`} disabled={disabled} onClick={onClick}>
      고치기
    </Button>
  )
}

interface RemoveBarProps {
  /** 고른 줄 수 */
  count: number
  /** 뺀 줄 수 */
  removed: number
  busy: boolean
  /** 없으면 고르는 목록이 없는 화면이라 되돌리기만 보임 */
  onRemove?: () => void
  onRestore: () => void
  children?: ReactNode
}

/** 고른 줄 빼기와 뺀 줄 되돌리기 */
export function RemoveBar({ count, removed, busy, onRemove, onRestore, children }: RemoveBarProps) {
  if (!onRemove && removed === 0) return null
  return (
    <Bar>
      <span aria-live="polite">
        {onRemove && `${formatNumber(count)}줄 선택`}
        {onRemove && removed > 0 && ' · '}
        {removed > 0 && `${formatNumber(removed)}줄을 뺐습니다.`}
      </span>
      {removed > 0 && (
        <Button size="sm" variant="ghost" disabled={busy} onClick={onRestore}>
          뺀 줄 되돌리기
        </Button>
      )}
      {children}
      {onRemove && (
        <Button size="sm" disabled={busy || count === 0} onClick={onRemove}>
          선택한 줄 빼기
        </Button>
      )}
    </Bar>
  )
}

/** 목록 머리의 모두 선택 */
export function SelectAll({ label, lineNos, selected, disabled, onChange }: {
  label: string
  lineNos: number[]
  selected: ReadonlySet<number>
  disabled: boolean
  onChange: (lineNos: number[], on: boolean) => void
}) {
  const count = lineNos.filter((n) => selected.has(n)).length
  return (
    <CheckInput
      type="checkbox"
      aria-label={label}
      disabled={disabled}
      checked={count > 0 && count === lineNos.length}
      ref={(el) => {
        if (el) el.indeterminate = count > 0 && count < lineNos.length
      }}
      onChange={(e) => onChange(lineNos, e.target.checked)}
    />
  )
}

interface MatchColumnsProps {
  /** 기본 양식의 열 */
  columns: string[]
  table: TableFile
  match: ColumnMatch
  onChange: (match: ColumnMatch) => void
}

/** 파일의 열 이름이 양식과 다를 때, 양식의 열마다 파일의 어느 열을 넣을지 고름 */
export function MatchColumns({ columns, table, match, onChange }: MatchColumnsProps) {
  const options = [
    { value: -1, label: '비워 두기' },
    ...table.columns.map((name, value) => ({ value, label: name || `${value + 1}번째 열` })),
  ]
  return (
    <TableWrap>
      <Table>
        <caption className="sr-only">열 맞추기</caption>
        <thead>
          <tr>
            <th scope="col">기본 양식의 열</th>
            <th scope="col">파일의 열</th>
            <th scope="col">첫 줄의 값</th>
          </tr>
        </thead>
        <tbody>
          {columns.map((column) => (
            <tr key={column}>
              <td>{column}</td>
              <td>
                <Dropdown
                  minWidth={200}
                  value={match[column]}
                  aria-label={`${column}에 넣을 열`}
                  options={options}
                  onChange={(at) => onChange({ ...match, [column]: at })}
                />
              </td>
              <td className="muted">{table.rows[0][match[column]] || '-'}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </TableWrap>
  )
}
