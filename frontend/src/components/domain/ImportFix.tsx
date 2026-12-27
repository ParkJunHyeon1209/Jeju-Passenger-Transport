import styled from '@emotion/styled'
import type { MasterCsvType } from '@/api/dto'
import { MASTER_CSV_COLUMNS, usePartKindsQuery, useVehicleTypesQuery } from '@/api/queries'
import { Button } from '@/components/ui/Button'
import { Dropdown } from '@/components/ui/Dropdown'
import { Input } from '@/components/ui/Field'
import { Paginated } from '@/components/ui/Pagination'
import { Table, TableWrap } from '@/components/ui/Table'
import { errorColumns, type ColumnMatch, type FixRow } from '@/lib/importFix'
import type { TableFile } from '@/lib/tableFile'
import { PART_SCOPE_LABEL, POWERTRAIN_LABEL } from '@/types/domain'

/* 파일로 가져오기 창에서 오류를 기본 양식에 맞춰 고치는 부분 */

/** 열이 많은 부품은 표 안에서만 옆으로 밀림 */
const FixTable = styled(Table)`
  td {
    min-width: 100px;
    max-width: 170px;
    padding: 4px 6px 10px;
  }

  th {
    padding: 10px 6px;
  }

  th:first-of-type,
  td:first-of-type {
    min-width: 0;
    padding-left: 12px;
  }

  /* 오류 문구와 그 줄의 칸은 한 덩어리로 보이게 사이 선을 뺌 */
  .message td {
    max-width: none;
    padding: 10px 12px 2px;
    border-bottom: none;
    color: ${({ theme }) => theme.colors.textMuted};
  }

  .message span {
    position: sticky;
    left: 12px;
  }

  .message .error {
    color: ${({ theme }) => theme.status.danger.fg};
  }

  input:disabled {
    background: ${({ theme }) => theme.colors.surface};
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

/** 글이 길어 넓게 보여 줄 열 */
const WIDE = ['표준코드', '품명', '별칭', '거래처명', '표기']

type Cells = FixRow['cells']

interface CellProps {
  column: string
  cells: Cells
  label: string
  invalid: boolean
  disabled: boolean
  onChange: (changed: Cells) => void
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
  const { column, cells, label, invalid, disabled, onChange } = props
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
          disabled={disabled}
          onChange={(e) => onChange({ [column]: e.target.value })}
        />
      )
  }
}

interface FixRowsProps {
  type: MasterCsvType
  rows: FixRow[]
  /** 줄 번호 → 오류 문구. 오류 없이 다시 고치려고 연 줄은 없음 */
  errors: Map<number, string>
  /** 빼기로 한 줄 번호 */
  removed: Set<number>
  resetKey: string
  onChange: (lineNo: number, changed: Cells) => void
  onToggle: (lineNo: number) => void
}

/** 오류 줄(과 다시 고치려고 연 줄)을 기본 양식의 열 그대로 보여 주고 바로 고치게 함 */
export function FixRows({ type, rows, errors, removed, resetKey, onChange, onToggle }: FixRowsProps) {
  const columns = MASTER_CSV_COLUMNS[type]
  return (
    <Paginated items={rows} resetKey={resetKey}>
      {(shown) => (
        <TableWrap style={{ maxHeight: 420, overflow: 'auto' }}>
          <FixTable>
            <caption className="sr-only">줄 고치기</caption>
            <thead>
              <tr>
                <th scope="col" className="num">
                  줄
                </th>
                {columns.map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
                <th scope="col">
                  <span className="sr-only">빼기</span>
                </th>
              </tr>
            </thead>
            {shown.map((row) => {
              const error = errors.get(row.lineNo)
              const off = removed.has(row.lineNo)
              const bad = off || !error ? [] : errorColumns(columns, error)
              return (
                <tbody key={row.lineNo}>
                  <tr className="message">
                    <td colSpan={columns.length + 2}>
                      <span className={error && !off ? 'error' : undefined}>
                        {row.lineNo}번 줄 · {off ? '이 줄은 빼고 가져옵니다.' : (error ?? '다시 고치는 중입니다.')}
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <td className="num muted">{row.lineNo}</td>
                    {columns.map((c) => (
                      <td key={c} style={WIDE.includes(c) ? { minWidth: 160 } : undefined}>
                        <FixCell
                          column={c}
                          cells={row.cells}
                          label={`${row.lineNo}번 줄 ${c}`}
                          invalid={bad.includes(c)}
                          disabled={off}
                          onChange={(changed) => onChange(row.lineNo, changed)}
                        />
                      </td>
                    ))}
                    <td>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`${row.lineNo}번 줄 ${off ? '되돌리기' : '빼기'}`}
                        onClick={() => onToggle(row.lineNo)}
                      >
                        {off ? '되돌리기' : '빼기'}
                      </Button>
                    </td>
                  </tr>
                </tbody>
              )
            })}
          </FixTable>
        </TableWrap>
      )}
    </Paginated>
  )
}

interface MatchColumnsProps {
  type: MasterCsvType
  table: TableFile
  match: ColumnMatch
  onChange: (match: ColumnMatch) => void
}

/** 파일의 열 이름이 양식과 다를 때, 양식의 열마다 파일의 어느 열을 넣을지 고름 */
export function MatchColumns({ type, table, match, onChange }: MatchColumnsProps) {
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
          {MASTER_CSV_COLUMNS[type].map((column) => (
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
