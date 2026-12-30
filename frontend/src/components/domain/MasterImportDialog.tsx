import styled from '@emotion/styled'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '@/api/client'
import type { ImportAction, ImportResult } from '@/api/dto'
import {
  downloadImportTemplate,
  isCodeImport,
  MASTER_CSV_COLUMNS,
  useMasterImportMutation,
  useVehicleTypesQuery,
  type MasterImportType,
} from '@/api/queries'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { CheckInput } from '@/components/ui/Field'
import { ItemName } from '@/components/ui/ItemName'
import { Paginated } from '@/components/ui/Pagination'
import { Segmented } from '@/components/ui/Segmented'
import { errorMessage } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { toast } from '@/components/ui/Toast'
import { useImportFix, type CheckRows } from '@/hooks/useImportFix'
import { CODE_COLUMNS, CODE_REQUIRED, type CodeImportType } from '@/lib/codeImport'
import {
  guessColumns,
  restoreLineNos,
  sameRows,
  toFixedFile,
  toFixRows,
  usesFormatted,
} from '@/lib/importFix'
import { findMissing, type Missing } from '@/lib/importMissing'
import { readTable } from '@/lib/tableFile'
import type { StatusTone } from '@/styles/theme'
import { SHEET_HINT, SheetNote, useSheetPick } from './SheetPick'
import { ColumnList, Notice, Picker, Section, Summary, TemplateRow } from './importParts'
import { EditButton, ErrorText, FixEditor, MatchColumns, RemoveBar, SelectAll } from './ImportFix'

const MASTER_LABEL: Record<MasterImportType, string> = {
  aliases: '별칭',
  parts: '부품',
  'part-kinds': '부품종류',
  vehicles: '차량',
  'vehicle-types': '차종',
  vendors: '거래처',
}

/** 첫 열(이 값이 같으면 기존 항목을 고침) 설명 */
const KEY_HINT: Record<MasterImportType, string> = {
  aliases: '별칭(+고정거래처)',
  parts: '표준코드',
  'part-kinds': '부품종류',
  vehicles: '차량번호',
  'vehicle-types': '차종코드',
  vendors: '거래처명',
}

/**
 * 한 창에서 함께 고르는 것. 부품 파일에는 부품종류가, 차량 파일에는 차종이 먼저 등록되어 있어야 해서
 * 같은 창에서 바로 넣을 수 있게 함
 */
const CHOICES: Partial<Record<MasterImportType, MasterImportType[]>> = {
  parts: ['parts', 'part-kinds'],
  vehicles: ['vehicles', 'vehicle-types'],
}
const FIRST_HINT: Partial<Record<MasterImportType, string>> = {
  parts: '부품종류가 먼저 등록되어 있어야 합니다. 처음 넣을 때는 위에서 ‘부품종류’를 골라 그 파일부터 올려 주세요. 특정 차종에만 쓰는 부품은 차종도 먼저 있어야 합니다.',
  vehicles: '차종이 먼저 등록되어 있어야 합니다. 처음 넣을 때는 위에서 ‘차종’을 골라 그 파일부터 올려 주세요.',
}

/** 비우면 오류가 나는 열. 백엔드 MasterCsvService·화면의 codeImport와 맞춤 */
const REQUIRED: Record<MasterImportType, string[]> = {
  aliases: ['별칭', '부품종류'],
  parts: ['표준코드', '품명', '부품종류', '적용범위', '단위'],
  'part-kinds': CODE_REQUIRED['part-kinds'],
  vehicles: ['차량번호', '차종코드', '차종', '연식'],
  'vehicle-types': CODE_REQUIRED['vehicle-types'],
  vendors: ['거래처명'],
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

/** 안내에 이름을 보여 줄 개수 */
const NAMES_SHOWN = 5

const MissingList = styled.ul`
  margin: 4px 0;
  padding-left: 18px;
`

const MissingActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
`

interface MissingNoticeProps {
  missing: Missing[]
  /** 이 창에서 줄을 고칠 수 있는 파일인지 */
  fixable: boolean
  disabled: boolean
  onAdd: (type: CodeImportType) => void
}

/** 파일은 맞는데 부품종류·차종이 아직 없어서 난 오류. 무엇을 먼저 넣을지 알리고 바로 넣으러 가게 함 */
function MissingNotice({ missing, fixable, disabled, onAdd }: MissingNoticeProps) {
  const subject = missing.length > 1 ? '부품종류와 차종이' : missing[0].type === 'part-kinds' ? '부품종류가' : '차종이'
  return (
    <Notice as="div" $tone="info">
      <b>아직 등록되지 않은 {subject} 있습니다. 오류 줄을 빼지 말고 먼저 등록해 주세요.</b>
      <MissingList>
        {missing.map(({ type, names }) => (
          <li key={type}>
            {MASTER_LABEL[type]} {names.length}개: {names.slice(0, NAMES_SHOWN).join(', ')}
            {names.length > NAMES_SHOWN && ` 외 ${names.length - NAMES_SHOWN}개`}
          </li>
        ))}
      </MissingList>
      등록하고 나면 이 파일을 저절로 다시 확인합니다. 이름을 잘못 적은 줄이면 {fixable ? '‘고치기’로 고쳐 주세요.' : '파일에서 고쳐 다시 올려 주세요.'}
      <MissingActions>
        {missing.map(({ type }, i) => (
          <Button key={type} size="sm" variant={i === 0 ? 'primary' : 'secondary'} disabled={disabled} onClick={() => onAdd(type)}>
            {MASTER_LABEL[type]} 먼저 넣기
          </Button>
        ))}
      </MissingActions>
    </Notice>
  )
}

interface Props {
  type: MasterImportType
  onClose: () => void
}

/** 가져올 것을 바꾸면 고르던 파일을 비우고 새로 시작함 */
export function MasterImportDialog({ type, onClose }: Props) {
  const [picked, setPicked] = useState(type)
  /** 부품종류·차종을 먼저 넣으러 가면서 두고 온 파일. 다 넣으면 돌아가 다시 확인함 */
  const [waiting, setWaiting] = useState<{ type: MasterImportType; file: File } | null>(null)
  const back = waiting && picked !== waiting.type ? waiting : null
  return (
    <ImportDialog
      key={picked}
      type={picked}
      choices={back ? undefined : CHOICES[type]}
      initialFile={waiting?.type === picked ? waiting.file : undefined}
      back={back && { label: back.file.name, go: () => setPicked(back.type) }}
      onPick={(next) => {
        setWaiting(null)
        setPicked(next)
      }}
      onAddFirst={(next, file) => {
        setWaiting({ type: picked, file })
        setPicked(next)
      }}
      onClose={onClose}
    />
  )
}

interface DialogProps extends Props {
  choices?: MasterImportType[]
  onPick: (type: MasterImportType) => void
  /** 열자마자 확인할 파일 */
  initialFile?: File
  /** 먼저 넣으러 온 창이면 돌아갈 파일 */
  back: { label: string; go: () => void } | null
  onAddFirst: (type: CodeImportType, file: File) => void
}

/**
 * 기준 정보 파일 가져오기(A-16). 파일을 고르면 먼저 미리보기(DB는 그대로)를 보여 주고,
 * 오류 줄이 없을 때만 ‘반영’할 수 있음. 첫 열이 같은 항목은 고치고, 없으면 추가함.
 * 오류 줄은 목록 맨 위에 모으고, 골라서 빼거나 하나씩 고치면 바로 다시 확인함.
 * 열 이름이 양식과 다르면 먼저 열을 맞춤.
 * 부품종류·차종은 없는 것만 추가하고, 이미 있는 것은 그대로 둠.
 */
function ImportDialog({ type, choices, onPick, initialFile, back, onAddFirst, onClose }: DialogProps) {
  const label = MASTER_LABEL[type]
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ImportResult | null>(null)
  const [downloading, setDownloading] = useState(false)
  /** 부품종류·차종을 한 줄씩 넣는 동안 넣은 수 */
  const [done, setDone] = useState<number | null>(null)
  const importer = useMasterImportMutation(type)

  const createOnly = isCodeImport(type)
  const template = createOnly ? CODE_COLUMNS[type] : MASTER_CSV_COLUMNS[type]

  /** 고친 줄을 기본 양식의 파일로 만들어 다시 확인. 실패하면 그대로 둠 */
  const checkRows: CheckRows = async (sent) => {
    if (!file) return null
    const fixed = toFixedFile(template, sent, file.name)
    try {
      const result = restoreLineNos(
        await importer.mutateAsync({ file: fixed, apply: false }),
        sent,
        preview?.fileName ?? file.name,
      )
      setPreview(result)
      setFile(fixed)
      return result
    } catch (e) {
      toast(errorMessage(e), 'danger')
      return null
    }
  }

  const fix = useImportFix(checkRows)
  const { rows, unmatched, editing } = fix

  // 차량은 차종코드와 차종 중 하나만 있어도 됨
  const needed = REQUIRED[type].filter((c) => type !== 'vehicles' || c !== '차종')
  const sheet = useSheetPick((columns) => {
    const match = guessColumns(template, columns)
    return needed.every((c) => match[c] >= 0 || (type === 'vehicles' && c === '차종코드' && match.차종 >= 0))
  })

  const choose = async (picked: File | undefined) => {
    // 같은 파일을 다시 골라도 change가 일어나게 비움
    if (input.current) input.current.value = ''
    const next = picked && (await sheet.pick(picked))
    if (next) await read(next)
  }

  const read = async (next: File) => {
    reset()
    setFile(next)
    const table = await readTable(next).catch(() => null)
    const match = table && guessColumns(template, table.columns)
    try {
      const result = await importer.mutateAsync({ file: next, apply: false })
      const lines = table && match && !usesFormatted(table, match) && toFixRows(table, match)
      fix.load(lines && sameRows(lines, result, template[0]) ? lines : null)
      setPreview(result)
    } catch (e) {
      if (table && match && e instanceof ApiError && e.code === 'COLUMNS_MISSING') return fix.setUnmatched({ table, match })
      toast(errorMessage(e), 'danger')
      reset()
    }
  }

  const resumed = useRef(false)
  useEffect(() => {
    if (resumed.current || !initialFile) return
    resumed.current = true
    void choose(initialFile)
  })

  const apply = async () => {
    if (!file || !preview) return
    try {
      const result = await importer.mutateAsync({ file, apply: true, onProgress: setDone })
      if (!result.applied) {
        setPreview(rows ? restoreLineNos(result, rows, preview.fileName) : result)
        toast('오류 줄이 있어 반영하지 않았습니다. 고친 뒤 다시 확인해 주세요.', 'danger')
        return
      }
      toast(
        createOnly ? `${label} ${result.created}건을 추가했습니다.` : `${label} ${result.created}건 추가, ${result.updated}건 변경했습니다.`,
        'success',
      )
      if (back) back.go()
      else onClose()
    } catch (e) {
      toast(errorMessage(e), 'danger')
      // 넣다가 멈췄으면 남은 것만 보이게 다시 확인함
      if (createOnly) {
        const left = await importer.mutateAsync({ file, apply: false }).catch(() => null)
        if (left) setPreview(rows ? restoreLineNos(left, rows, preview.fileName) : left)
      }
    } finally {
      setDone(null)
    }
  }

  const downloadTemplate = async () => {
    setDownloading(true)
    try {
      await downloadImportTemplate(type, label)
    } catch (e) {
      toast(errorMessage(e), 'danger')
    } finally {
      setDownloading(false)
    }
  }

  function reset() {
    setFile(null)
    setPreview(null)
    fix.load(null)
    if (input.current) input.current.value = ''
  }

  const vehicleTypes = useVehicleTypesQuery().data
  const { missing, others } = findMissing(preview?.rows ?? [], rows, vehicleTypes)
  const onlyMissing = missing.length > 0 && others === 0

  const changed = preview ? preview.created + preview.updated : 0
  const errorRows = preview?.rows.filter((r) => r.error) ?? []
  // 오류 줄은 줄 번호와 상관없이 맨 위에 모음
  const shownRows = [...errorRows, ...(preview?.rows.filter((r) => !r.error && r.action !== 'SAME') ?? [])]
  const picked = shownRows.filter((r) => fix.selected.has(r.lineNo)).map((r) => r.lineNo)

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
          {back && (
            <Button variant="secondary" disabled={importer.isPending} onClick={back.go}>
              원래 파일로 돌아가기
            </Button>
          )}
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
              onClick={() => fix.check(toFixRows(unmatched.table, unmatched.match))}
            >
              이 양식으로 확인
            </Button>
          ) : done != null ? (
            <Button variant="primary" disabled aria-busy>
              {`${changed}건 중 ${done}건 반영`}
            </Button>
          ) : (
            <Button
              variant="primary"
              icon="check"
              disabled={!preview || preview.errors > 0 || changed === 0 || editing != null}
              loading={importer.isPending && preview != null}
              onClick={apply}
            >
              {preview && changed > 0 ? `${changed}건 반영` : '반영'}
            </Button>
          )}
        </>
      }
    >
      {choices && !preview && !unmatched && (
        <Segmented role="group" aria-label="가져올 것" style={{ marginBottom: 12 }}>
          {choices.map((c) => (
            <button key={c} type="button" aria-pressed={c === type} disabled={importer.isPending} onClick={() => onPick(c)}>
              {MASTER_LABEL[c]}
            </button>
          ))}
        </Segmented>
      )}
      <Section>
        {back && (
          <Notice $tone="info">
            <b>{back.label}</b>에 필요한 {label} 파일을 골라 주세요. 반영하면 원래 파일로 돌아가 다시 확인합니다.
          </Notice>
        )}
        {FIRST_HINT[type] && !preview && !unmatched && <Notice $tone="info">{FIRST_HINT[type]}</Notice>}
        {createOnly ? (
          <p>
            엑셀(.xlsx)이나 CSV 파일의 첫 줄에 아래 열 이름이 있어야 합니다. 없는 <b>{KEY_HINT[type]}</b>만 새로 추가하고, 이미
            있는 것은 고치지 않습니다.
            {type === 'part-kinds'
              ? ' 추가한 부품종류는 화면에서 지울 수 없으니 미리보기를 꼭 확인해 주세요.'
              : ' 제조사와 차급은 비워 두어도 됩니다. 차종코드와 동력원은 추가한 뒤 바꿀 수 없습니다.'}
          </p>
        ) : (
          <p>
            엑셀(.xlsx, .xls)이나 CSV 파일의 첫 줄에 아래 열 이름이 있어야 합니다. <b>{KEY_HINT[type]}</b>이(가) 이미 있으면
            그 항목을 고치고, 없으면 새로 추가합니다. 지우지는 않습니다(‘사용’ 열에 ‘중지’로 적으면 사용 중지).
          </p>
        )}
        <ColumnList
          columns={template}
          required={REQUIRED[type]}
          note={type === 'vehicles' ? '차종코드와 차종은 하나만 적어도 됨' : undefined}
        />
        {type === 'parts' && (
          <p style={{ margin: '8px 0 0' }}>
            적용범위가 ‘동력원’이면 동력원, ‘차종’이면 적용차종, ‘차종+연식’이면 적용차종과 연식(시작·끝 중 하나)도 꼭 적어야 합니다.
          </p>
        )}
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
            accept={createOnly ? '.csv,.xlsx' : '.csv,.xlsx,.xls'}
            hidden
            onChange={(e) => choose(e.target.files?.[0])}
            aria-label={`${label} 파일 고르기`}
          />
          <Button icon="file" loading={importer.isPending || sheet.reading} onClick={() => input.current?.click()}>
            파일 고르기
          </Button>
          <span>{importer.isPending ? `${file?.name} 확인 중…` : `고르면 반영 전에 바뀔 내용을 먼저 보여 줍니다. ${SHEET_HINT}`}</span>
        </Picker>
      )}

      {unmatched && (
        <Section>
          <Notice $tone="danger">
            {file?.name}의 열 이름이 기본 양식과 다릅니다. 양식의 각 열에 파일의 어느 열을 넣을지 골라 주세요.
          </Notice>
          <SheetNote sheet={sheet} disabled={importer.isPending} onPick={read} />
          <MatchColumns
            columns={template}
            table={unmatched.table}
            match={unmatched.match}
            required={REQUIRED[type]}
            onChange={(match) => fix.setUnmatched({ ...unmatched, match })}
          />
        </Section>
      )}

      {preview && (
        <Section>
          <p>
            <b>{preview.fileName}</b> 미리보기 · 아직 반영하지 않았습니다. <SheetNote sheet={sheet} disabled={importer.isPending} onPick={read} />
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
          {missing.length > 0 && file && (
            <MissingNotice
              missing={missing}
              fixable={rows != null}
              disabled={importer.isPending || editing != null}
              onAdd={(next) => onAddFirst(next, file)}
            />
          )}
          {onlyMissing ? null : preview.errors > 0 ? (
            <Notice $tone="danger">
              {missing.length > 0 ? `그 밖의 오류 줄이 ${others}개 있습니다.` : `오류 줄이 ${preview.errors}개 있어 반영할 수 없습니다.`}{' '}
              {rows
                ? '맨 위에 모은 오류 줄을 선택해 빼거나 ‘고치기’로 하나씩 고쳐 주세요. 올린 파일은 바뀌지 않습니다.'
                : `파일을 고친 뒤 ‘다른 파일 고르기’로 다시 올려 주세요.${
                    /\.xls$/i.test(preview.fileName) ? ' 엑셀에서 .xlsx로 저장해 올리면 이 창에서 바로 고칠 수 있습니다.' : ''
                  }`}
            </Notice>
          ) : changed === 0 ? (
            <Notice $tone="info">바뀌는 내용이 없습니다. 모든 줄이 지금 등록된 것과 같습니다.</Notice>
          ) : null}
          {editing && (
            <FixEditor
              key={editing.lineNo}
              columns={template}
              row={editing}
              error={errorRows.find((r) => r.lineNo === editing.lineNo)?.error ?? undefined}
              busy={importer.isPending}
              required={REQUIRED[type]}
              typed={createOnly ? template.filter((c) => c !== '부품군' && c !== '동력원') : undefined}
              onSave={fix.save}
              onCancel={fix.cancel}
            />
          )}
          {rows && (
            <RemoveBar
              count={picked.length}
              removed={fix.removed.length}
              busy={importer.isPending}
              onRemove={shownRows.length > 0 ? () => fix.remove(picked) : undefined}
              onRestore={fix.restore}
            >
              {/* 등록만 하면 풀리는 오류뿐이면 줄을 빼 버리지 않게 숨김 */}
              {errorRows.length > 0 && !onlyMissing && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={importer.isPending}
                  onClick={() => fix.select(errorRows.map((r) => r.lineNo), true)}
                >
                  오류 줄 모두 선택
                </Button>
              )}
            </RemoveBar>
          )}
          {shownRows.length > 0 && (
            <Paginated items={shownRows} resetKey={preview.fileName}>
              {(shown) => (
                <TableWrap style={{ maxHeight: 360, overflow: 'auto' }}>
                  <Table>
                    <caption className="sr-only">가져오기 미리보기</caption>
                    <thead>
                      <tr>
                        {rows && (
                          <th scope="col">
                            <SelectAll
                              label="목록의 줄 모두 선택"
                              lineNos={shownRows.map((r) => r.lineNo)}
                              selected={fix.selected}
                              disabled={importer.isPending}
                              onChange={fix.select}
                            />
                          </th>
                        )}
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
                          {rows && (
                            <td>
                              <CheckInput
                                type="checkbox"
                                aria-label={`${r.lineNo}번 줄 선택`}
                                checked={fix.selected.has(r.lineNo)}
                                disabled={importer.isPending}
                                onChange={(e) => fix.select([r.lineNo], e.target.checked)}
                              />
                            </td>
                          )}
                          <td className="num muted">{r.lineNo}</td>
                          <td>{type === 'aliases' && r.name ? <ItemName name={r.name} /> : (r.name ?? '-')}</td>
                          <td>
                            <Badge tone={ACTION[r.action].tone}>{ACTION[r.action].label}</Badge>
                          </td>
                          <td>
                            {r.error ? (
                              <ErrorText>{r.error}</ErrorText>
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
                              <EditButton
                                lineNo={r.lineNo}
                                disabled={editing != null || importer.isPending}
                                onClick={() => fix.edit(r.lineNo)}
                              />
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
      {sheet.dialog}
    </Dialog>
  )
}
