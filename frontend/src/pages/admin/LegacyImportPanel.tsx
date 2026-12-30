import styled from '@emotion/styled'
import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { CandidateCreateResult, CandidateGroup, CandidateStatus, FilePreview } from '@/api/dto'
import {
  useCandidateActionMutation,
  useCandidatesQuery,
  useCreateCandidatesMutation,
  useImportPreviewMutation,
  usePartKindsQuery,
  useSuggestCandidatesMutation,
} from '@/api/queries'
import { EditButton, ErrorText, FixEditor } from '@/components/domain/ImportFix'
import { PartKindSelect } from '@/components/domain/PartKindSelect'
import { SHEET_HINT, SheetNote, useSheetPick } from '@/components/domain/SheetPick'
import { SynonymsDialog } from '@/components/domain/SynonymsDialog'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { Dropdown } from '@/components/ui/Dropdown'
import { CheckInput, Input, Label, Textarea, Toolbar } from '@/components/ui/Field'
import { ItemName } from '@/components/ui/ItemName'
import { Paginated, PaginatedView } from '@/components/ui/Pagination'
import { EmptyState, errorMessage, Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { CountBadge } from '@/components/ui/CountBadge'
import { usePagination } from '@/hooks/usePagination'
import { toast } from '@/components/ui/Toast'
import { Icon } from '@/components/ui/Icon'
import { formatNumber } from '@/lib/format'
import { LEDGER_COLUMNS, ledgerError, sameLedger, toLedgerFile, type FixRow } from '@/lib/importFix'
import { includesKeyword } from '@/lib/search'
import { readTable, type TableFile } from '@/lib/tableFile'
import type { StatusTone } from '@/styles/theme'

const STATUSES: CandidateStatus[] = ['PENDING', 'REGISTERED', 'EXCLUDED']
const STATUS_LABEL: Record<CandidateStatus, string> = { PENDING: '처리 전', REGISTERED: '등록함', EXCLUDED: '제외함' }

const NAME_COLUMNS = ['품명', '품목', '부품명', '자재명', '내역']

/** 열 이름으로 품명·품번 열을 짐작 */
const guess = (columns: string[], words: string[]) => columns.find((c) => words.some((w) => c.includes(w))) ?? ''

/** 건너뛸 줄이 어떤 기록인지 알아보게, 품명·품번 말고 적힌 값을 몇 개 보여 줌 */
const otherCells = (table: TableFile, row: string[], used: number[]) =>
  row.filter((v, i) => v && !used.includes(i) && !table.formatted?.includes(i)).slice(0, 4).join(' · ')

/** 후보 상태 고르기. 화면 안의 큰 탭처럼 보이지 않게 작은 단추 모양으로 */
const Segments = styled.div`
  display: inline-flex;
  gap: 2px;
  margin-bottom: 16px;
  padding: 3px;
  border-radius: 8px;
  background: ${({ theme }) => theme.colors.background};
  border: 1px solid ${({ theme }) => theme.colors.border};

  button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 12px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    font: inherit;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
    cursor: pointer;
  }

  button[aria-selected='true'] {
    background: #fff;
    color: ${({ theme }) => theme.colors.text};
    font-weight: 600;
    box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
  }

  button:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 1px;
  }

`

const Steps = styled.ol`
  display: flex;
  flex-wrap: wrap;
  gap: 6px 20px;
  margin: 0 0 16px;
  padding: 0;
  list-style: none;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textBody};

  b {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    margin-right: 6px;
    border-radius: 50%;
    background: ${({ theme }) => theme.colors.primarySoft};
    color: ${({ theme }) => theme.colors.primary};
    ${({ theme }) => theme.typography.caption}
  }
`

const Picker = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};
`

const Columns = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 260px));
  gap: 12px;
  margin: 16px 0 12px;
`

const Sample = styled(Table)`
  th[data-picked='name'],
  td[data-picked='name'] {
    background: ${({ theme }) => theme.colors.primarySoft};
  }

  th[data-picked='partNo'],
  td[data-picked='partNo'] {
    background: ${({ theme }) => theme.status.neutral.bg};
  }
`

/** 처리 전 목록. 부품종류 고르는 칸은 고정 폭 */
const PendingTable = styled(Table)`
  th.kind {
    width: 240px;

    ${({ theme }) => theme.breakpoints.tablet} {
      width: 180px;
    }
  }
`

const Notice = styled.p<{ $tone: StatusTone }>`
  margin: 16px 0 0;
  padding: 10px 12px;
  border-radius: 8px;
  ${({ theme }) => theme.typography.body}
  background: ${({ theme, $tone }) => theme.status[$tone].bg};
  color: ${({ theme, $tone }) => theme.status[$tone].fg};
`

const Texts = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px 6px;
`

const TextChip = styled.span`
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  background: #fff;
  ${({ theme }) => theme.typography.bodySub}
  white-space: nowrap;

  small {
    ${({ theme }) => theme.typography.micro}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

const ChipRemove = styled.button`
  display: inline-flex;
  align-self: center;
  margin: 0 -4px 0 0;
  padding: 1px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: ${({ theme }) => theme.colors.textMuted};
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.status.danger.bg};
    color: ${({ theme }) => theme.colors.danger};
  }
  &:disabled {
    cursor: default;
    opacity: 0.4;
  }
`

const Selection = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: ${({ theme }) => theme.colors.primarySoft};
  ${({ theme }) => theme.typography.body}

  span {
    margin-right: auto;
  }
`

const RowActions = styled.div`
  display: flex;
  gap: 6px;
  justify-content: flex-end;
  white-space: nowrap;
`

const Grow = styled.div`
  flex: 1;
  min-width: 220px;
`

/** 등록된 부품종류: 체크 아이콘 + 이름 */
const Registered = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;

  svg {
    color: ${({ theme }) => theme.status.success.fg};
  }
`

const Muted = styled.span`
  color: ${({ theme }) => theme.colors.textMuted};
`

/**
 * A-09 기존 기록 정리(DB 관리 › 기존 기록 정리 탭): 회사가 쓰던 엑셀 대장의 품명 표기를 부품종류에 연결해 별칭으로 등록.
 * 후보 상태는 주소의 ?status= 로 기억함(DB 관리의 ?tab= 과 따로).
 */
export function LegacyImportPanel() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('status') as CandidateStatus
  const status = STATUSES.includes(raw) ? raw : 'PENDING'
  const queries = {
    PENDING: useCandidatesQuery('PENDING'),
    REGISTERED: useCandidatesQuery('REGISTERED'),
    EXCLUDED: useCandidatesQuery('EXCLUDED'),
  }
  const current = queries[status]
  const [rulesOpen, setRulesOpen] = useState(false)

  return (
    <>
      <UploadCard />
      <Card>
        <CardHeader title="정리할 표기" actions={<Button onClick={() => setRulesOpen(true)}>표기 묶기 규칙</Button>} />
        <CardBody>
          <Segments role="tablist" aria-label="후보 상태">
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={s === status}
                onClick={() =>
                  setParams((p) => {
                    const next = new URLSearchParams(p)
                    if (s === 'PENDING') next.delete('status')
                    else next.set('status', s)
                    return next
                  })
                }
              >
                {STATUS_LABEL[s]}
                {queries[s].data && <CountBadge count={queries[s].data.length} active={s === status} />}
              </button>
            ))}
          </Segments>
          {current.isPending ? (
            <Loading />
          ) : status === 'PENDING' ? (
            <PendingList groups={current.data ?? []} />
          ) : (
            <DoneList status={status} groups={current.data ?? []} />
          )}
        </CardBody>
      </Card>
      {rulesOpen && <SynonymsDialog onClose={() => setRulesOpen(false)} />}
    </>
  )
}

/* ---------- 1·2단계: 파일 올리기 → 열 고르기 → 후보 만들기 ---------- */

function UploadCard() {
  const input = useRef<HTMLInputElement>(null)
  const previewing = useImportPreviewMutation()
  const create = useCreateCandidatesMutation()
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<FilePreview | null>(null)
  const [nameColumn, setNameColumn] = useState('')
  const [partNoColumn, setPartNoColumn] = useState('')
  const [result, setResult] = useState<(CandidateCreateResult & { fileName: string }) | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** 화면에서 읽은 대장 전체. 화면에서 고칠 수 없는 파일이면 null */
  const [table, setTable] = useState<TableFile | null>(null)
  /** 고친 줄(줄 번호 → 품명·품번) */
  const [edits, setEdits] = useState<ReadonlyMap<number, FixRow['cells']>>(new Map())
  /** 고치기 창에 열어 둔 줄 */
  const [editing, setEditing] = useState<FixRow | null>(null)

  const nameAt = table?.columns.indexOf(nameColumn) ?? -1
  const partNoAt = partNoColumn ? (table?.columns.indexOf(partNoColumn) ?? -1) : -1
  const editable = table != null && nameAt >= 0 && ![nameAt, partNoAt].some((at) => table.formatted?.includes(at))
  /** 품명이 비었거나 너무 길어 서버가 건너뛸 줄. 고친 줄도 목록에 남게 처음 값으로 고름 */
  const skippedRows = useMemo(
    () =>
      editable && table
        ? table.rows.flatMap((row, i) => {
            const reason = ledgerError(row[nameAt] ?? '')
            if (!reason) return []
            const cells = { 품명: row[nameAt] ?? '', 품번: row[partNoAt] ?? '' }
            return [{ lineNo: i + 2, cells, about: otherCells(table, row, [nameAt, partNoAt]) }]
          })
        : [],
    [editable, table, nameAt, partNoAt],
  )
  const fixRows = skippedRows
    .map((r) => {
      const cells = edits.get(r.lineNo) ?? r.cells
      return { ...r, cells, error: ledgerError(cells.품명) }
    })
    // 아직 못 고친 줄을 위에 모음
    .sort((a, b) => Number(!a.error) - Number(!b.error))
  const left = fixRows.filter((r) => r.error).length

  /** 아직 건너뛸 줄이면 고치기 창을 열어 둠 */
  const saveRow = (cells: FixRow['cells']) => {
    if (!editing) return
    const { lineNo } = editing
    setEdits((all) => new Map(all).set(lineNo, cells))
    setEditing(ledgerError(cells.품명) ? { lineNo, cells } : null)
  }

  /** 품명·품번 열을 바꾸면 건너뛸 줄도 달라지므로 고치던 것을 비움 */
  const pickColumn = (set: (name: string) => void) => (name: string) => {
    set(name)
    setEdits(new Map())
    setEditing(null)
  }

  const sheet = useSheetPick((columns) => guess(columns, NAME_COLUMNS) !== '')

  const pick = async (picked: File | undefined) => {
    if (input.current) input.current.value = ''
    const next = picked && (await sheet.pick(picked))
    if (next) await read(next)
  }

  const read = async (picked: File) => {
    setResult(null)
    setError(null)
    setPreview(null)
    setTable(null)
    setEdits(new Map())
    setEditing(null)
    setFile(picked)
    const lines = await readTable(picked).catch(() => null)
    try {
      const p = await previewing.mutateAsync(picked)
      setTable(lines && sameLedger(lines, p) ? lines : null)
      setPreview(p)
      setNameColumn(guess(p.columns, NAME_COLUMNS) || p.columns[0] || '')
      setPartNoColumn(guess(p.columns, ['품번', '부품번호', '자재번호', '규격']))
    } catch (e) {
      setFile(null)
      setError(errorMessage(e))
    }
  }

  const submit = async () => {
    if (!file || !nameColumn) return
    try {
      const r =
        table && edits.size > 0
          ? await create.mutateAsync({
              file: toLedgerFile(
                table.rows.map((row, i) => ({
                  lineNo: i + 2,
                  cells: edits.get(i + 2) ?? { 품명: row[nameAt] ?? '', 품번: row[partNoAt] ?? '' },
                })),
                file.name,
              ),
              nameColumn: '품명',
              // 품번 열을 고르지 않았어도 고치면서 적은 품번은 보냄
              partNoColumn: '품번',
            })
          : await create.mutateAsync({ file, nameColumn, partNoColumn: partNoColumn || null })
      setResult({ ...r, fileName: file.name })
      setFile(null)
      setPreview(null)
      toast(`새 후보 ${r.created}개를 만들었습니다.`, r.created ? 'success' : 'info')
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  return (
    <Card style={{ marginBottom: 16 }}>
      <CardHeader title="대장 파일 올리기" />
      <CardBody>
        <Steps>
          <li>
            <b>1</b>파일 고르기
          </li>
          <li>
            <b>2</b>품명·품번 열 고르기
          </li>
          <li>
            <b>3</b>후보 만들기
          </li>
          <li>
            <b>4</b>아래 목록에서 부품종류를 골라 등록
          </li>
        </Steps>
        <input
          ref={input}
          type="file"
          accept=".xlsx,.xls,.csv"
          hidden
          aria-label="대장 파일"
          onChange={(e) => pick(e.target.files?.[0])}
        />
        <Picker>
          <Button icon="file" loading={previewing.isPending || sheet.reading} onClick={() => input.current?.click()}>
            {file ? '다른 파일 고르기' : '파일 고르기'}
          </Button>
          {file && preview ? (
            <span>
              <b>{preview.fileName}</b> · {formatNumber(preview.rowCount)}줄 · 열 {preview.columns.length}개{sheet.name != null && ' · '}
              <SheetNote sheet={sheet} disabled={previewing.isPending || create.isPending} onPick={read} />
            </span>
          ) : (
            <span>이미 연결되는 표기(별칭·부품종류 이름·표준품명)와 전에 올린 표기는 빼고 후보를 만듭니다. {SHEET_HINT}</span>
          )}
        </Picker>

        {sheet.dialog}
        {error && <Notice $tone="danger">{error}</Notice>}

        {preview && (
          <>
            <Columns>
              <Label>
                품명 열 (필수)
                <Dropdown
                  value={nameColumn}
                  onChange={pickColumn(setNameColumn)}
                  aria-label="품명 열"
                  block
                  options={preview.columns.map((c) => ({ value: c, label: c || '(이름 없는 열)' }))}
                />
              </Label>
              <Label>
                품번 열 (있으면)
                <Dropdown
                  value={partNoColumn}
                  onChange={pickColumn(setPartNoColumn)}
                  aria-label="품번 열"
                  block
                  options={[
                    { value: '', label: '없음' },
                    ...preview.columns.filter((c) => c !== nameColumn).map((c) => ({ value: c, label: c })),
                  ]}
                />
              </Label>
            </Columns>
            {fixRows.length > 0 && (
              <div style={{ margin: '0 0 16px' }}>
                <Notice $tone={left ? 'danger' : 'success'} style={{ margin: '0 0 12px' }}>
                  {left
                    ? `품명이 비었거나 너무 긴 줄이 ${formatNumber(left)}개 있습니다. 고치지 않은 줄은 빼고 후보를 만듭니다.`
                    : '빠질 줄을 모두 고쳤습니다.'}
                </Notice>
                {editing && (
                  <FixEditor
                    key={editing.lineNo}
                    columns={LEDGER_COLUMNS}
                    required={['품명']}
                    row={editing}
                    error={ledgerError(editing.cells.품명) ?? undefined}
                    busy={create.isPending}
                    onSave={saveRow}
                    onCancel={() => setEditing(null)}
                  />
                )}
                <Paginated items={fixRows} resetKey={`${preview.fileName}|${nameColumn}`}>
                  {(shown) => (
                    <TableWrap style={{ maxHeight: 300, overflow: 'auto' }}>
                      <Table>
                        <caption className="sr-only">빠질 줄</caption>
                        <thead>
                          <tr>
                            <th scope="col" className="num">
                              줄
                            </th>
                            <th scope="col">품명</th>
                            <th scope="col">품번</th>
                            <th scope="col">그 줄의 다른 값</th>
                            <th scope="col">
                              <span className="sr-only">고치기</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {shown.map((r) => (
                            <tr key={r.lineNo}>
                              <td className="num muted">{r.lineNo}</td>
                              <td>{r.error ? <ErrorText>{r.error}</ErrorText> : r.cells.품명}</td>
                              <td>{r.cells.품번 || '-'}</td>
                              <td className="muted">{r.about || '-'}</td>
                              <td>
                                <EditButton
                                  lineNo={r.lineNo}
                                  disabled={editing != null || create.isPending}
                                  onClick={() => setEditing({ lineNo: r.lineNo, cells: r.cells })}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    </TableWrap>
                  )}
                </Paginated>
              </div>
            )}
            <TableWrap>
              <Sample>
                <caption className="sr-only">파일 앞 {preview.sample.length}줄</caption>
                <thead>
                  <tr>
                    {preview.columns.map((c, i) => (
                      <th
                        key={`${c}-${i}`}
                        scope="col"
                        data-picked={c === nameColumn ? 'name' : c === partNoColumn ? 'partNo' : undefined}
                      >
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.sample.map((row, r) => (
                    <tr key={r}>
                      {preview.columns.map((c, i) => (
                        <td
                          key={`${c}-${i}`}
                          data-picked={c === nameColumn ? 'name' : c === partNoColumn ? 'partNo' : undefined}
                        >
                          {c === nameColumn ? <ItemName name={row[i] ?? ''} /> : (row[i] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </Sample>
            </TableWrap>
            <Picker style={{ marginTop: 12, justifyContent: 'flex-end' }}>
              <span>앞 {preview.sample.length}줄만 보여 줍니다. 파란 열이 품명입니다.</span>
              <Button variant="primary" icon="list" loading={create.isPending} disabled={!nameColumn || editing != null} onClick={submit}>
                후보 만들기
              </Button>
            </Picker>
          </>
        )}

        {result && (
          <Notice $tone={result.created ? 'success' : 'info'} role="status">
            <b>{result.fileName}</b> {formatNumber(result.rowCount)}줄에서 표기 {formatNumber(result.distinctNames)}개를 찾았습니다. 새 후보{' '}
            <b>{formatNumber(result.created)}</b>개 · 이미 연결됨 {formatNumber(result.alreadyLinked)}개 · 이미 목록에 있음{' '}
            {formatNumber(result.alreadyListed)}개
            {result.skipped > 0 && ` · 품명이 비었거나 너무 긴 줄 ${formatNumber(result.skipped)}개 건너뜀`}
          </Notice>
        )}
      </CardBody>
    </Card>
  )
}

/* ---------- 처리 전 후보: 부품종류 고르기 → 등록 / 제외 ---------- */

const ids = (groups: CandidateGroup[]) => groups.flatMap((g) => g.items.map((i) => i.id))
const matches = (g: CandidateGroup, keyword: string) => {
  const texts = [...g.items.map((i) => `${i.rawText}${i.rawPartNo ?? ''}`), g.suggestedKind ?? '']
  return includesKeyword(keyword.replace(/\s/g, ''), ...texts.map((t) => t.replace(/\s/g, '')))
}

function PendingList({ groups }: { groups: CandidateGroup[] }) {
  const { data: kinds } = usePartKindsQuery()
  const action = useCandidateActionMutation()
  const suggest = useSuggestCandidatesMutation()
  const [keyword, setKeyword] = useState('')
  const [picked, setPicked] = useState<Record<string, number>>({})
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [excluding, setExcluding] = useState<CandidateGroup[] | null>(null)
  const [reason, setReason] = useState('')
  const [suggesting, setSuggesting] = useState<number | null>(null)

  const kindIdByName = useMemo(() => new Map((kinds ?? []).map((k) => [k.name, k.id])), [kinds])
  /** 고른 부품종류. 아직 안 골랐으면 제안을 씀 */
  const kindOf = (g: CandidateGroup) => picked[g.groupKey] ?? (g.suggestedKind ? kindIdByName.get(g.suggestedKind) : undefined)

  const rows = groups.filter((g) => matches(g, keyword))
  const chosen = groups.filter((g) => selected.has(g.groupKey))
  const noKind = chosen.filter((g) => !kindOf(g)).length
  const unasked = groups.filter((g) => g.suggestedKind == null).length
  const paging = usePagination(rows, keyword)
  const allChecked = rows.length > 0 && paging.items.every((g) => selected.has(g.groupKey))

  const toggle = (key: string) =>
    setSelected((s) => {
      const next = new Set(s)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const clear = (done: CandidateGroup[]) =>
    setSelected((s) => new Set([...s].filter((k) => !done.some((g) => g.groupKey === k))))

  /** 부품종류가 같은 묶음끼리 한 번에 등록 */
  const register = async (targets: CandidateGroup[]) => {
    const byKind = new Map<number, CandidateGroup[]>()
    targets.forEach((g) => {
      const id = kindOf(g)
      if (id) byKind.set(id, [...(byKind.get(id) ?? []), g])
    })
    let count = 0
    try {
      for (const [partKindId, list] of byKind) {
        count += (await action.mutateAsync({ type: 'register', ids: ids(list), partKindId })).count
      }
      toast(`표기 ${count}개를 별칭으로 등록했습니다. 다음 판독부터 바로 연결됩니다.`, 'success')
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
    // 부품종류를 안 고른 묶음은 등록되지 않았으니 선택을 남겨 둠
    clear(targets.filter((g) => kindOf(g)))
  }

  const exclude = async () => {
    if (!excluding) return
    try {
      const { count } = await action.mutateAsync({ type: 'exclude', ids: ids(excluding), reason: reason.trim() || null })
      toast(`표기 ${count}개를 제외했습니다. ‘제외함’에서 되돌릴 수 있습니다.`, 'warning')
      clear(excluding)
      setExcluding(null)
      setReason('')
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  /** 묶음 안의 표기 하나만 제외(‘제외함’에서 되돌릴 수 있음) */
  const excludeOne = async (item: CandidateGroup['items'][number]) => {
    try {
      await action.mutateAsync({ type: 'exclude', ids: [item.id], reason: null })
      toast(`‘${item.rawText}’ 표기를 제외했습니다. ‘제외함’에서 되돌릴 수 있습니다.`, 'warning')
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  /** 서버가 한 번에 몇 묶음씩만 하므로 남은 수가 0이 될 때까지 이어서 부름 */
  const runSuggest = async () => {
    let total = 0
    setSuggesting(unasked)
    try {
      for (let i = 0; i < 200; i++) {
        const r = await suggest.mutateAsync()
        total += r.suggested
        setSuggesting(r.remaining)
        if (r.remaining === 0) break
      }
      toast(total ? `${total}묶음에 부품종류를 제안했습니다.` : '제안할 부품종류를 찾지 못했습니다. 직접 골라 주세요.', total ? 'success' : 'info')
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
    setSuggesting(null)
  }

  if (groups.length === 0)
    return <EmptyState>처리할 후보가 없습니다. 위에서 대장 파일을 올리면 연결되지 않은 표기가 여기에 나옵니다.</EmptyState>

  return (
    <>
      <Toolbar>
        <Grow>
          <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="표기·품번·제안으로 찾기" aria-label="후보 검색" />
        </Grow>
        <Button icon="refresh" loading={suggesting != null} disabled={unasked === 0} onClick={runSuggest}>
          {suggesting != null ? `AI 제안 받는 중 (남은 ${suggesting}묶음)` : `AI 제안 받기${unasked ? ` (${unasked}묶음)` : ''}`}
        </Button>
      </Toolbar>

      {chosen.length > 0 && (
        <Selection role="region" aria-label="선택한 묶음">
          <span>
            <b>{chosen.length}묶음</b> 선택
            {noKind > 0 && ` · 부품종류를 안 고른 ${noKind}묶음은 등록되지 않습니다`}
          </span>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            선택 해제
          </Button>
          <Button size="sm" variant="danger" onClick={() => setExcluding(chosen)}>
            제외
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon="check"
            loading={action.isPending}
            disabled={noKind === chosen.length}
            onClick={() => register(chosen)}
          >
            고른 부품종류로 등록
          </Button>
        </Selection>
      )}

      <PaginatedView paging={paging}>
        <TableWrap>
          <PendingTable>
            <thead>
              <tr>
                <th scope="col" style={{ width: 36 }}>
                  <CheckInput
                    type="checkbox"
                    aria-label="이 페이지의 묶음 모두 선택"
                    checked={allChecked}
                    onChange={() =>
                      setSelected((s) => {
                        const next = new Set(s)
                        paging.items.forEach((g) => (allChecked ? next.delete(g.groupKey) : next.add(g.groupKey)))
                        return next
                      })
                    }
                  />
                </th>
                <th scope="col">대장 표기</th>
                <th scope="col" style={{ textAlign: 'right' }}>
                  나온 횟수
                </th>
                <th scope="col" className="col-wide">AI 제안</th>
                <th scope="col" className="kind">
                  연결할 부품종류
                </th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {paging.items.map((g) => {
                const kind = kindOf(g)
                return (
                  <tr key={g.groupKey}>
                    <td>
                      <CheckInput
                        type="checkbox"
                        aria-label={`${g.items[0].rawText} 묶음 선택`}
                        checked={selected.has(g.groupKey)}
                        onChange={() => toggle(g.groupKey)}
                      />
                    </td>
                    <td>
                      <Texts>
                        {g.items.map((i) => (
                          <TextChip key={i.id}>
                            <ItemName name={i.rawText} />
                            {g.items.length > 1 && <small>×{i.count}</small>}
                            {i.rawPartNo && <small>{i.rawPartNo}</small>}
                            {g.items.length > 1 && (
                              <ChipRemove
                                type="button"
                                aria-label={`‘${i.rawText}’ 표기만 제외`}
                                title="이 표기만 제외"
                                disabled={action.isPending}
                                onClick={() => excludeOne(i)}
                              >
                                <Icon name="x" size={12} />
                              </ChipRemove>
                            )}
                          </TextChip>
                        ))}
                      </Texts>
                    </td>
                    <td style={{ textAlign: 'right' }}>{formatNumber(g.count)}</td>
                    <td className="col-wide">
                      {g.suggestedKind ? (
                        <span>{g.suggestedKind}</span>
                      ) : g.suggestedKind === '' ? (
                        <Muted>제안 없음</Muted>
                      ) : (
                        <Muted>-</Muted>
                      )}
                    </td>
                    <td>
                      <PartKindSelect
                        value={kind ?? 0}
                        // 비우면 0(안 고름)으로 남겨 AI 제안으로 되돌아가지 않게 함
                        onChange={(k) => setPicked((p) => ({ ...p, [g.groupKey]: k?.id ?? 0 }))}
                        aria-label={`${g.items[0].rawText} 부품종류`}
                      />
                      {g.suggestedKind && <span className="narrow-sub">AI 제안: {g.suggestedKind}</span>}
                    </td>
                    <td>
                      <RowActions>
                        <Button size="sm" variant="ghost" onClick={() => setExcluding([g])}>
                          제외
                        </Button>
                        <Button size="sm" variant="primary" disabled={!kind || action.isPending} onClick={() => register([g])}>
                          등록
                        </Button>
                      </RowActions>
                    </td>
                  </tr>
                )
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 24 }}>
                    찾는 표기가 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </PendingTable>
        </TableWrap>
      </PaginatedView>

      <ConfirmDialog
        open={excluding != null}
        title={excluding?.length === 1 ? `‘${excluding[0].items[0].rawText}’ 묶음을 제외할까요?` : `${excluding?.length}묶음을 제외할까요?`}
        confirmLabel="제외"
        confirmVariant="danger"
        loading={action.isPending}
        onConfirm={exclude}
        onClose={() => {
          setExcluding(null)
          setReason('')
        }}
      >
        부품이 아니거나(장갑, 세척제 등) 쓰지 않을 표기를 목록에서 뺍니다. 지우지 않으므로 ‘제외함’에서 되돌릴 수 있습니다.
        <Label style={{ marginTop: 12 }}>
          사유 (선택)
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 소모품, 부품 아님" />
        </Label>
      </ConfirmDialog>
    </>
  )
}

/* ---------- 등록함 / 제외함 ---------- */

function DoneList({ status, groups }: { status: Exclude<CandidateStatus, 'PENDING'>; groups: CandidateGroup[] }) {
  const action = useCandidateActionMutation()
  const [keyword, setKeyword] = useState('')
  const rows = groups.filter((g) => matches(g, keyword))
  const isRegistered = status === 'REGISTERED'

  const restore = async (g: CandidateGroup) => {
    try {
      const { count } = await action.mutateAsync({ type: 'restore', ids: ids([g]) })
      toast(`표기 ${count}개를 ‘처리 전’으로 되돌렸습니다.`, 'success')
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  if (groups.length === 0)
    return <EmptyState>{isRegistered ? '아직 등록한 표기가 없습니다.' : '제외한 표기가 없습니다.'}</EmptyState>

  return (
    <>
      <Toolbar>
        <Grow>
          <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="표기·품번으로 찾기" aria-label="후보 검색" />
        </Grow>
        {isRegistered && (
          <Muted>
            등록한 표기는 <Link to="/admin/db">별칭 관리</Link>에 있습니다. 풀려면 거기서 사용 중지하세요.
          </Muted>
        )}
      </Toolbar>
      <Paginated items={rows} resetKey={`${status}|${keyword}`}>
        {(pageRows) => (
          <TableWrap>
            <Table>
              <thead>
                <tr>
                  <th scope="col">대장 표기</th>
                  <th scope="col" style={{ textAlign: 'right' }}>
                    나온 횟수
                  </th>
                  <th scope="col">{isRegistered ? '연결한 부품종류' : '제외 사유'}</th>
                  {!isRegistered && <th scope="col" />}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((g) => (
                  <tr key={g.groupKey}>
                    <td>
                      <Texts>
                        {g.items.map((i) => (
                          <TextChip key={i.id}>
                            <ItemName name={i.rawText} />
                            {g.items.length > 1 && <small>×{i.count}</small>}
                          </TextChip>
                        ))}
                      </Texts>
                    </td>
                    <td style={{ textAlign: 'right' }}>{formatNumber(g.count)}</td>
                    <td>
                      {isRegistered ? (
                        <Registered>
                          <Icon name="check" size={14} />
                          {g.partKindName}
                        </Registered>
                      ) : (
                        (g.excludeReason ?? <Muted>-</Muted>)
                      )}
                    </td>
                    {!isRegistered && (
                      <td>
                        <RowActions>
                          <Button size="sm" variant="ghost" icon="refresh" disabled={action.isPending} onClick={() => restore(g)}>
                            되돌리기
                          </Button>
                        </RowActions>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        )}
      </Paginated>
    </>
  )
}
