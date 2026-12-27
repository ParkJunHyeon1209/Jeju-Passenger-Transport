import styled from '@emotion/styled'
import { useRef, useState } from 'react'
import { ApiError } from '@/api/client'
import type { ImportAction, ImportResult, MasterCsvType } from '@/api/dto'
import { downloadMasterCsv, MASTER_CSV_COLUMNS, useMasterImportMutation } from '@/api/queries'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { ItemName } from '@/components/ui/ItemName'
import { Paginated } from '@/components/ui/Pagination'
import { errorMessage } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { toast } from '@/components/ui/Toast'
import {
  guessColumns,
  restoreLineNos,
  sameRows,
  toFixedFile,
  toFixRows,
  type ColumnMatch,
  type FixRow,
} from '@/lib/importFix'
import { readTable, type TableFile } from '@/lib/tableFile'
import type { StatusTone } from '@/styles/theme'
import { Columns, Notice, Picker, Section, Summary, TemplateRow } from './importParts'
import { FixRows, MatchColumns } from './MasterImportFix'

const MASTER_LABEL: Record<MasterCsvType, string> = {
  aliases: '별칭',
  parts: '부품',
  vehicles: '차량',
  vendors: '거래처',
}

/** 첫 열(이 값이 같으면 기존 항목을 고침) 설명 */
const KEY_HINT: Record<MasterCsvType, string> = {
  aliases: '별칭(+고정거래처)',
  parts: '표준코드',
  vehicles: '차량번호',
  vendors: '거래처명',
}

const ACTION: Record<ImportAction, { label: string; tone: StatusTone }> = {
  CREATE: { label: '추가', tone: 'success' },
  UPDATE: { label: '변경', tone: 'info' },
  SAME: { label: '그대로', tone: 'neutral' },
  ERROR: { label: '오류', tone: 'danger' },
}

const Changes = styled.ul`
  margin: 0;
  padding-left: 16px;
  ${({ theme }) => theme.typography.bodySub}
`

interface Props {
  type: MasterCsvType
  onClose: () => void
}

/**
 * 기준 정보 파일 가져오기(A-16). 파일을 고르면 먼저 미리보기(DB는 그대로)를 보여 주고,
 * 오류 줄이 없을 때만 ‘반영’할 수 있음. 첫 열이 같은 항목은 고치고, 없으면 추가함.
 * 오류 줄은 창 안에서 기본 양식의 칸으로 고쳐 다시 확인하고, 열 이름이 양식과 다르면 먼저 열을 맞춤.
 */
export function MasterImportDialog({ type, onClose }: Props) {
  const label = MASTER_LABEL[type]
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ImportResult | null>(null)
  const [downloading, setDownloading] = useState(false)
  const importer = useMasterImportMutation(type)

  /** 화면에서 고칠 수 있는 줄(기본 양식의 열). 화면에서 읽을 수 없는 파일이면 null */
  const [rows, setRows] = useState<FixRow[] | null>(null)
  const [removed, setRemoved] = useState<Set<number>>(new Set())
  /** 오류는 없지만 다시 고치려고 연 줄 */
  const [opened, setOpened] = useState<Set<number>>(new Set())
  /** 미리보기 뒤에 고친 것이 있음 */
  const [dirty, setDirty] = useState(false)
  /** 열 이름이 양식과 다른 파일. 열을 맞춘 뒤 확인함 */
  const [unmatched, setUnmatched] = useState<{ table: TableFile; match: ColumnMatch } | null>(null)

  const template = MASTER_CSV_COLUMNS[type]

  const choose = async (next: File | undefined) => {
    if (!next) return
    reset()
    setFile(next)
    const table = await readTable(next).catch(() => null)
    const match = table && guessColumns(template, table.columns)
    try {
      const result = await importer.mutateAsync({ file: next, apply: false })
      const read = table && match && toFixRows(table, match)
      setRows(read && sameRows(read, result, template[0]) ? read : null)
      setPreview(result)
    } catch (e) {
      if (table && match && e instanceof ApiError && e.code === 'COLUMNS_MISSING') return setUnmatched({ table, match })
      toast(errorMessage(e), 'danger')
      reset()
    }
  }

  /** 고친 줄을 기본 양식의 파일로 만들어 다시 확인. 실패하면 고친 내용을 그대로 둠 */
  const check = async (sent: FixRow[]) => {
    if (!file) return
    const fixed = toFixedFile(template, sent, file.name)
    try {
      const result = await importer.mutateAsync({ file: fixed, apply: false })
      setPreview(restoreLineNos(result, sent, preview?.fileName ?? file.name))
      setFile(fixed)
      setRows(sent)
      setRemoved(new Set())
      setOpened(new Set())
      setDirty(false)
      setUnmatched(null)
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  const apply = async () => {
    if (!file || !preview) return
    try {
      const result = await importer.mutateAsync({ file, apply: true })
      if (!result.applied) {
        setPreview(rows ? restoreLineNos(result, rows, preview.fileName) : result)
        toast('오류 줄이 있어 반영하지 않았습니다. 고친 뒤 다시 확인해 주세요.', 'danger')
        return
      }
      toast(`${label} ${result.created}건 추가, ${result.updated}건 변경했습니다.`, 'success')
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  const change = (lineNo: number, changed: FixRow['cells']) => {
    setRows((all) => all && all.map((r) => (r.lineNo === lineNo ? { ...r, cells: { ...r.cells, ...changed } } : r)))
    setDirty(true)
  }

  const toggleRemoved = (lineNo: number) => {
    setRemoved((all) => {
      const next = new Set(all)
      if (!next.delete(lineNo)) next.add(lineNo)
      return next
    })
    setDirty(true)
  }

  const downloadTemplate = async () => {
    setDownloading(true)
    try {
      await downloadMasterCsv(type, label)
    } catch (e) {
      toast(errorMessage(e), 'danger')
    } finally {
      setDownloading(false)
    }
  }

  function reset() {
    setFile(null)
    setPreview(null)
    setRows(null)
    setRemoved(new Set())
    setOpened(new Set())
    setDirty(false)
    setUnmatched(null)
    if (input.current) input.current.value = ''
  }

  const changed = preview ? preview.created + preview.updated : 0
  const errors = new Map(preview?.rows.flatMap((r) => (r.error ? [[r.lineNo, r.error] as const] : [])))
  const fixRows = preview && rows ? rows.filter((r) => errors.has(r.lineNo) || opened.has(r.lineNo)) : []
  // 고치기 표에 있는 줄은 아래 미리보기 표에서 뺌
  const inFix = new Set(fixRows.map((r) => r.lineNo))
  const shownRows = preview?.rows.filter((r) => r.action !== 'SAME' && !inFix.has(r.lineNo)) ?? []

  return (
    <Dialog
      open
      wide
      title={`${label} 파일로 가져오기`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          {(preview || unmatched) && (
            <Button variant="secondary" onClick={reset}>
              다른 파일 고르기
            </Button>
          )}
          {unmatched ? (
            <Button
              variant="primary"
              disabled={unmatched.match[template[0]] < 0}
              loading={importer.isPending}
              onClick={() => check(toFixRows(unmatched.table, unmatched.match))}
            >
              이 양식으로 확인
            </Button>
          ) : rows && (dirty || errors.size > 0) ? (
            <Button
              variant="primary"
              disabled={!dirty}
              loading={importer.isPending}
              onClick={() => check(rows.filter((r) => !removed.has(r.lineNo)))}
            >
              고친 내용 확인
            </Button>
          ) : (
            <Button
              variant="primary"
              icon="check"
              disabled={!preview || preview.errors > 0 || changed === 0}
              loading={importer.isPending && preview != null}
              onClick={apply}
            >
              {preview && changed > 0 ? `${changed}건 반영` : '반영'}
            </Button>
          )}
        </>
      }
    >
      <Section>
        <p>
          엑셀(.xlsx, .xls)이나 CSV 파일의 첫 줄에 아래 열 이름이 있어야 합니다. <b>{KEY_HINT[type]}</b>이(가) 이미 있으면
          그 항목을 고치고, 없으면 새로 추가합니다. 지우지는 않습니다(‘사용’ 열에 ‘중지’로 적으면 사용 중지).
          {type === 'vehicles' && ' 차종코드와 차종은 둘 중 하나만 적어도 됩니다.'}
        </p>
        <Columns>
          {template.map((c) => (
            <code key={c}>{c}</code>
          ))}
        </Columns>
        <TemplateRow>
          <p>지금 목록을 내려받아 줄을 더하거나 고친 뒤 올리면 편합니다.</p>
          <Button size="sm" variant="ghost" icon="download" loading={downloading} onClick={downloadTemplate}>
            양식 내려받기(지금 목록)
          </Button>
        </TemplateRow>
      </Section>

      {!preview && !unmatched && (
        <Picker>
          <input
            ref={input}
            type="file"
            accept=".csv,.xlsx,.xls"
            hidden
            onChange={(e) => choose(e.target.files?.[0])}
            aria-label={`${label} 파일 고르기`}
          />
          <Button icon="file" loading={importer.isPending} onClick={() => input.current?.click()}>
            파일 고르기
          </Button>
          <span>{importer.isPending ? `${file?.name} 확인 중…` : '고르면 반영 전에 바뀔 내용을 먼저 보여 줍니다.'}</span>
        </Picker>
      )}

      {unmatched && (
        <Section>
          <Notice $tone="danger">
            {file?.name}의 열 이름이 기본 양식과 다릅니다. 양식의 각 열에 파일의 어느 열을 넣을지 골라 주세요.
          </Notice>
          <MatchColumns
            type={type}
            table={unmatched.table}
            match={unmatched.match}
            onChange={(match) => setUnmatched({ ...unmatched, match })}
          />
        </Section>
      )}

      {preview && (
        <Section>
          <p>
            <b>{preview.fileName}</b> 미리보기 · 아직 반영하지 않았습니다.
          </p>
          <Summary aria-label="미리보기 요약" aria-live="polite">
            추가 <b>{preview.created}</b>
            <span aria-hidden="true">·</span>
            변경 <b>{preview.updated}</b>
            <span aria-hidden="true">·</span>
            그대로 <b>{preview.same}</b>
            <span aria-hidden="true">·</span>
            오류 <b className={preview.errors ? 'bad' : undefined}>{preview.errors}</b>
          </Summary>
          {preview.errors > 0 ? (
            <Notice $tone="danger">
              오류 줄이 {preview.errors}개 있어 반영할 수 없습니다.{' '}
              {rows
                ? '아래 칸에서 고치거나 뺀 뒤 ‘고친 내용 확인’을 눌러 주세요. 올린 파일은 바뀌지 않습니다.'
                : `파일을 고친 뒤 ‘다른 파일 고르기’로 다시 올려 주세요.${
                    /\.xls$/i.test(preview.fileName) ? ' 엑셀에서 .xlsx로 저장해 올리면 이 창에서 바로 고칠 수 있습니다.' : ''
                  }`}
            </Notice>
          ) : changed === 0 ? (
            <Notice $tone="info">바뀌는 내용이 없습니다. 모든 줄이 지금 등록된 것과 같습니다.</Notice>
          ) : null}
          {fixRows.length > 0 && (
            // 확인하는 동안 고친 것이 사라지지 않게 칸을 잠금
            <fieldset disabled={importer.isPending} style={{ minWidth: 0, margin: '0 0 16px', padding: 0, border: 'none' }}>
              <FixRows
                type={type}
                rows={fixRows}
                errors={errors}
                removed={removed}
                resetKey={preview.fileName}
                onChange={change}
                onToggle={toggleRemoved}
              />
            </fieldset>
          )}
          {shownRows.length > 0 && (
            <Paginated items={shownRows} resetKey={preview.fileName}>
              {(shown) => (
                <TableWrap style={{ maxHeight: 360, overflow: 'auto' }}>
                  <Table>
                    <caption className="sr-only">가져오기 미리보기</caption>
                    <thead>
                      <tr>
                        <th scope="col" className="num">
                          줄
                        </th>
                        <th scope="col">{template[0]}</th>
                        <th scope="col">결과</th>
                        <th scope="col">내용</th>
                        {rows && (
                          <th scope="col">
                            <span className="sr-only">고치기</span>
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((r) => (
                        <tr key={r.lineNo}>
                          <td className="num muted">{r.lineNo}</td>
                          <td>{type === 'aliases' && r.name ? <ItemName name={r.name} /> : (r.name ?? '-')}</td>
                          <td>
                            <Badge tone={ACTION[r.action].tone}>{ACTION[r.action].label}</Badge>
                          </td>
                          <td>
                            {r.error ? (
                              r.error
                            ) : (
                              <Changes>
                                {r.changes.map((c) => (
                                  <li key={c}>{c}</li>
                                ))}
                              </Changes>
                            )}
                          </td>
                          {rows && (
                            <td>
                              <Button
                                size="sm"
                                variant="ghost"
                                aria-label={`${r.lineNo}번 줄 고치기`}
                                onClick={() => setOpened((all) => new Set(all).add(r.lineNo))}
                              >
                                고치기
                              </Button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </TableWrap>
              )}
            </Paginated>
          )}
          {preview.same > 0 && <p style={{ marginTop: 8 }}>바뀌지 않는 {preview.same}줄은 목록에서 뺐습니다.</p>}
        </Section>
      )}
    </Dialog>
  )
}
