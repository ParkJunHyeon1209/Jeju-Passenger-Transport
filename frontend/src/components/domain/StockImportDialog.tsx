import styled from '@emotion/styled'
import { useRef, useState } from 'react'
import { ApiError } from '@/api/client'
import type { StockImportPreview, StockImportRow } from '@/api/dto'
import { useAdjustStocksMutation, useStockImportPreviewMutation } from '@/api/queries'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { CheckInput, Input } from '@/components/ui/Field'
import { ItemName } from '@/components/ui/ItemName'
import { Paginated, PaginatedView } from '@/components/ui/Pagination'
import { EmptyState, errorMessage } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { Tabs } from '@/components/ui/Tabs'
import { toast } from '@/components/ui/Toast'
import { useImportFix, type CheckRows } from '@/hooks/useImportFix'
import { usePagination } from '@/hooks/usePagination'
import { formatNumber, toYmd } from '@/lib/format'
import {
  guessStockColumns,
  restoreLineNos,
  sameStockRows,
  STOCK_COLUMNS,
  STOCK_REQUIRED,
  toFixedFile,
  toFixRows,
  usesFormatted,
} from '@/lib/importFix'
import { PAGE_SIZE } from '@/lib/pagination'
import { saveCsv, stockImportTemplate } from '@/lib/stock'
import { readTable } from '@/lib/tableFile'
import type { StockItem } from '@/types/domain'
import { AdjustQty } from './Move'
import { EditButton, ErrorText, FixEditor, MatchColumns, RemoveBar, SelectAll } from './ImportFix'
import { SHEET_HINT, SheetNote, useSheetPick } from './SheetPick'
import { ColumnList, Notice, Picker, Section, TemplateRow } from './importParts'

const ReasonError = styled.div`
  margin-top: 4px;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.status.danger.fg};
`

const Code = styled.div`
  color: ${({ theme }) => theme.colors.textMuted};
`

type View = StockImportRow['status']

const diffOf = (r: StockImportRow) => Math.round((r.after! - r.before!) * 100) / 100

/**
 * 재고 불러오기(서버 관리자만). 파일의 수량과 지금 현재고가 다른 품목을 따로 보여 주고, 그중 고른 품목만
 * 사유와 함께 재고 조정으로 쌓음. 오류 줄이 있으면 반영하지 않고, 창 안에서 고쳐 다시 확인하게 함
 */
export function StockImportDialog({ stocks, onClose }: { stocks: StockItem[]; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<StockImportPreview | null>(null)
  /** 품목별 사유(부품 id → 사유). 파일의 '사유' 열로 채워 두고, 체크한 품목이 비어 있으면 조정할 수 없음 */
  const [reasons, setReasons] = useState<Record<number, string>>({})
  /** 조정하지 않기로 체크를 푼 부품 id. 처음에는 차이 나는 품목을 모두 고른 상태 */
  const [skipped, setSkipped] = useState<ReadonlySet<number>>(new Set())
  const [view, setView] = useState<View>('CHANGE')
  /** 사유 없이 조정을 누른 뒤에만 빈 칸을 빨갛게 표시 */
  const [checked, setChecked] = useState(false)
  const previewer = useStockImportPreviewMutation()

  /** 고친 줄을 기본 양식의 파일로 만들어 다시 확인. 실패하면 그대로 둠 */
  const checkRows: CheckRows = async (sent, edited) => {
    if (!file) return null
    const fixed = toFixedFile(STOCK_COLUMNS, sent, file.name)
    try {
      const result = restoreLineNos(await previewer.mutateAsync(fixed), sent, preview?.fileName ?? file.name)
      // 방금 고친 줄은 고치기 창의 사유로, 나머지는 '차이 있음'에서 적어 둔 사유를 그대로 둠
      setReasons((cur) =>
        Object.fromEntries(
          result.rows.flatMap((r) => {
            if (r.partId == null) return []
            const reason = r.lineNo === edited ? r.reason : (cur[r.partId] ?? r.reason)
            return reason == null ? [] : [[r.partId, reason]]
          }),
        ),
      )
      // 오류가 남아 있으면 보던 탭을 그대로 두고, 처음 확인했거나 방금 고친 줄에 오류가 있으면 '오류' 탭을 엶
      const show = !preview || result.rows.some((r) => r.lineNo === edited && r.error)
      setView((cur) => (result.errors === 0 ? 'CHANGE' : show ? 'ERROR' : cur))
      setPreview(result)
      setFile(fixed)
      return result
    } catch (e) {
      toast(errorMessage(e), 'danger')
      return null
    }
  }

  const fix = useImportFix(checkRows)
  const { rows: fileRows, unmatched, editing } = fix
  const adjuster = useAdjustStocksMutation()

  const reset = () => {
    setFile(null)
    setPreview(null)
    setReasons({})
    setSkipped(new Set())
    setChecked(false)
    fix.load(null)
  }

  const sheet = useSheetPick((columns) => {
    const match = guessStockColumns(columns)
    return STOCK_REQUIRED.every((c) => match[c] >= 0)
  })

  const choose = async (picked: File | undefined) => {
    // 같은 파일을 고쳐서 다시 골라도 change가 일어나게 비움
    if (input.current) input.current.value = ''
    const next = picked && (await sheet.pick(picked))
    if (next) await read(next)
  }

  const read = async (next: File) => {
    reset()
    setFile(next)
    const table = await readTable(next).catch(() => null)
    const match = table && guessStockColumns(table.columns)
    try {
      const result = await previewer.mutateAsync(next)
      const lines = table && match && !usesFormatted(table, match) && toFixRows(table, match)
      fix.load(lines && sameStockRows(lines, result) ? lines : null)
      setPreview(result)
      setView(result.errors > 0 ? 'ERROR' : 'CHANGE')
      setReasons(
        Object.fromEntries(result.rows.flatMap((r) => (r.partId != null && r.reason ? [[r.partId, r.reason]] : []))),
      )
    } catch (e) {
      if (table && match && e instanceof ApiError && e.code === 'COLUMNS_MISSING') return fix.setUnmatched({ table, match })
      toast(errorMessage(e), 'danger')
      reset()
    }
  }

  const codes = { 표준코드: stocks.map((s) => ({ value: s.partCode, label: s.partName })) }
  const changes = preview?.rows.filter((r) => r.status === 'CHANGE') ?? []
  const same = preview?.rows.filter((r) => r.status === 'SAME') ?? []
  const errors = preview?.rows.filter((r) => r.status === 'ERROR') ?? []
  const selectedErrors = errors.filter((r) => fix.selected.has(r.lineNo)).map((r) => r.lineNo)
  const busy = previewer.isPending || adjuster.isPending
  const paging = usePagination(changes, preview?.fileName)
  const picked = changes.filter((r) => !skipped.has(r.partId!))
  const reasonOf = (r: StockImportRow) => (reasons[r.partId!] ?? '').trim()

  const missing = picked.filter((r) => !reasonOf(r))
  const isMissing = (r: StockImportRow) => checked && missing.includes(r)

  const toggle = (id: number) =>
    setSkipped((cur) => {
      const next = new Set(cur)
      if (!next.delete(id)) next.add(id)
      return next
    })

  const apply = async () => {
    if (!file) return
    if (missing.length > 0) {
      setChecked(true)
      setView('CHANGE')
      toast(`사유를 적지 않은 품목이 ${missing.length}개 있습니다.`, 'danger')
      // 첫 번째 빈 칸이 있는 쪽을 열고, '차이 있음' 탭이 그려진 뒤 그 칸으로 옮김
      paging.setPage(Math.floor(changes.indexOf(missing[0]) / PAGE_SIZE))
      const first = missing[0].partId
      requestAnimationFrame(() => document.getElementById(`stock-import-reason-${first}`)?.focus())
      return
    }
    try {
      const { adjusted } = await adjuster.mutateAsync(
        picked.map((r) => ({ partId: r.partId!, onHand: r.after!, expectedOnHand: r.before!, reason: reasonOf(r) })),
      )
      toast(`${adjusted}개 품목의 재고를 조정했습니다.`, 'success')
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'danger')
      // 미리보기 뒤에 재고가 바뀌었으면 새 현재고로 다시 견줌. 적어 둔 사유는 그대로 둠
      if (e instanceof ApiError && e.code === 'STOCK_CHANGED') {
        try {
          const result = await previewer.mutateAsync(file)
          setPreview(fileRows ? restoreLineNos(result, fileRows, preview!.fileName) : result)
        } catch {
          reset()
        }
      }
    }
  }

  return (
    <Dialog
      open
      wide
      title="재고 불러오기"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          {(preview || unmatched) && (
            <Button variant="secondary" onClick={reset} disabled={adjuster.isPending}>
              다른 파일 고르기
            </Button>
          )}
          {unmatched ? (
            <Button
              variant="primary"
              disabled={unmatched.match.표준코드 < 0 || unmatched.match.수량 < 0}
              loading={previewer.isPending}
              onClick={() => fix.check(toFixRows(unmatched.table, unmatched.match))}
            >
              이 양식으로 확인
            </Button>
          ) : (
            <Button
              variant="primary"
              icon="check"
              disabled={errors.length > 0 || picked.length === 0 || previewer.isPending || editing != null}
              loading={adjuster.isPending}
              onClick={apply}
            >
              {picked.length > 0 ? `${picked.length}건 조정` : '조정'}
            </Button>
          )}
        </>
      }
    >
      {unmatched && (
        <Section>
          <Notice $tone="danger">
            {file?.name}의 열 이름이 기본 양식과 다릅니다. 양식의 각 열에 파일의 어느 열을 넣을지 골라 주세요. 사유는 비워 두고 다음 화면에서 적어도 됩니다.
          </Notice>
          <SheetNote sheet={sheet} disabled={busy} onPick={read} />
          <MatchColumns
            columns={STOCK_COLUMNS}
            table={unmatched.table}
            match={unmatched.match}
            required={STOCK_REQUIRED}
            onChange={(match) => fix.setUnmatched({ ...unmatched, match })}
          />
        </Section>
      )}

      {!preview && !unmatched && (
        <>
          <Section>
            <p>
              엑셀(.xlsx, .xls)이나 CSV 파일의 수량으로 현재고를 맞춥니다. 첫 줄에 아래 열 이름이 있어야 하고, 파일에 없는
              품목은 그대로 둡니다.
            </p>
            <ColumnList
              columns={['표준코드', '수량 또는 현재고', '사유(파일에 없으면 다음 화면에서 입력)']}
              required={['표준코드', '수량 또는 현재고']}
            />
            <TemplateRow>
              <p>지금 재고를 내려받아 ‘현재고’를 실제 수량으로 고친 뒤 올리면 편합니다.</p>
              <Button
                size="sm"
                variant="ghost"
                icon="download"
                onClick={() => saveCsv(`재고불러오기_양식_${toYmd(new Date())}.csv`, stockImportTemplate(stocks))}
              >
                양식 내려받기(지금 재고)
              </Button>
            </TemplateRow>
          </Section>
          <Picker>
            <input
              ref={input}
              type="file"
              accept=".csv,.xlsx,.xls"
              hidden
              onChange={(e) => choose(e.target.files?.[0])}
              aria-label="재고 파일 고르기"
            />
            <Button icon="file" loading={previewer.isPending || sheet.reading} onClick={() => input.current?.click()}>
              파일 고르기
            </Button>
            <span>
              {previewer.isPending ? `${file?.name} 확인 중…` : `고르면 반영 전에 달라질 품목을 먼저 보여 줍니다. ${SHEET_HINT}`}
            </span>
          </Picker>
        </>
      )}

      {preview && (
        <Section>
          <p>
            <b>{preview.fileName}</b> 미리보기 · 아직 반영하지 않았습니다. <SheetNote sheet={sheet} disabled={busy} onPick={read} />
          </p>
          <div style={{ marginBottom: 12 }}>
            <Tabs<View>
              label="미리보기 보기"
              value={view}
              onChange={setView}
              items={[
                { value: 'CHANGE', label: '차이 있음', count: changes.length },
                { value: 'SAME', label: '같음', count: same.length },
                { value: 'ERROR', label: '오류', count: errors.length, alert: true },
              ]}
            />
          </div>
          {errors.length > 0 && (
            <Notice $tone="danger">
              오류 줄이 {errors.length}개 있어 조정할 수 없습니다.{' '}
              {fileRows
                ? '‘오류’ 탭에서 줄을 선택해 빼거나 ‘고치기’로 하나씩 고쳐 주세요. 올린 파일은 바뀌지 않습니다.'
                : `파일을 고친 뒤 ‘다른 파일 고르기’로 다시 올려 주세요.${
                    /\.xls$/i.test(preview.fileName) ? ' 엑셀에서 .xlsx로 저장해 올리면 이 창에서 바로 고칠 수 있습니다.' : ''
                  }`}
            </Notice>
          )}

          {editing && (
            <FixEditor
              key={editing.lineNo}
              columns={STOCK_COLUMNS}
              required={STOCK_REQUIRED}
              row={editing}
              error={errors.find((r) => r.lineNo === editing.lineNo)?.error ?? undefined}
              busy={busy}
              suggestions={codes}
              onSave={fix.save}
              onCancel={fix.cancel}
            />
          )}
          <RemoveBar
            count={selectedErrors.length}
            removed={fix.removed.length}
            busy={busy}
            onRemove={
              fileRows && view === 'ERROR' && errors.length > 0 ? () => fix.remove(selectedErrors) : undefined
            }
            onRestore={fix.restore}
          />

          {view === 'ERROR' ? (
            errors.length === 0 ? (
              <EmptyState>오류 줄이 없습니다.</EmptyState>
            ) : (
              <Paginated items={errors}>
                {(rows) => (
                  <TableWrap style={{ maxHeight: 360, overflow: 'auto' }}>
                    <Table>
                      <caption className="sr-only">오류 줄</caption>
                      <thead>
                        <tr>
                          {fileRows && (
                            <th scope="col">
                              <SelectAll
                                label="오류 줄 모두 선택"
                                lineNos={errors.map((r) => r.lineNo)}
                                selected={fix.selected}
                                disabled={busy}
                                onChange={fix.select}
                              />
                            </th>
                          )}
                          <th scope="col" className="num">
                            줄
                          </th>
                          <th scope="col">표준코드</th>
                          <th scope="col">오류</th>
                          {fileRows && (
                            <th scope="col">
                              <span className="sr-only">고치기</span>
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.lineNo}>
                            {fileRows && (
                              <td>
                                <CheckInput
                                  type="checkbox"
                                  aria-label={`${r.lineNo}번 줄 선택`}
                                  checked={fix.selected.has(r.lineNo)}
                                  disabled={busy}
                                  onChange={(e) => fix.select([r.lineNo], e.target.checked)}
                                />
                              </td>
                            )}
                            <td className="num muted">{r.lineNo}</td>
                            <td className="code">{r.code ?? '-'}</td>
                            <td>
                              <ErrorText>{r.error}</ErrorText>
                            </td>
                            {fileRows && (
                              <td>
                                <EditButton
                                  lineNo={r.lineNo}
                                  disabled={editing != null || busy}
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
            )
          ) : view === 'SAME' ? (
            same.length === 0 ? (
              <EmptyState>현재고와 같은 품목이 없습니다.</EmptyState>
            ) : (
              <Paginated items={same}>
                {(rows) => (
                  <TableWrap style={{ maxHeight: 360, overflow: 'auto' }}>
                    <Table>
                      <caption className="sr-only">현재고와 같은 품목</caption>
                      <thead>
                        <tr>
                          <th scope="col">표준품명</th>
                          <th scope="col" className="num">
                            현재고
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.lineNo}>
                            <td>
                              <ItemName name={r.name} />
                              <Code className="code">{r.code}</Code>
                            </td>
                            <td className="num">
                              <b>{formatNumber(r.before!)}</b> {r.unit}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </TableWrap>
                )}
              </Paginated>
            )
          ) : changes.length === 0 ? (
            <EmptyState>현재고와 수량이 다른 품목이 없습니다.</EmptyState>
          ) : (
            <>
              <PaginatedView paging={paging}>
                <TableWrap style={{ maxHeight: 360, overflow: 'auto' }}>
                  <Table>
                    <caption className="sr-only">달라지는 재고</caption>
                    <thead>
                      <tr>
                        <th scope="col">
                          <CheckInput
                            type="checkbox"
                            aria-label="차이 있는 품목 모두 고르기"
                            checked={picked.length === changes.length}
                            ref={(el) => {
                              if (el) el.indeterminate = picked.length > 0 && picked.length < changes.length
                            }}
                            onChange={(e) =>
                              setSkipped(new Set(e.target.checked ? [] : changes.map((r) => r.partId!)))
                            }
                          />
                        </th>
                        <th scope="col">표준품명</th>
                        <th scope="col" className="num">
                          현재고
                        </th>
                        <th scope="col" className="num">
                          파일 수량
                        </th>
                        <th scope="col" className="num">
                          차이
                        </th>
                        <th scope="col">사유(필수)</th>
                        {fileRows && (
                          <th scope="col">
                            <span className="sr-only">고치기</span>
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {paging.items.map((r) => (
                        <tr key={r.lineNo}>
                          <td>
                            <CheckInput
                              type="checkbox"
                              aria-label={`${r.name} 조정`}
                              checked={!skipped.has(r.partId!)}
                              onChange={() => toggle(r.partId!)}
                            />
                          </td>
                          <td>
                            <ItemName name={r.name} />
                            <Code className="code">{r.code}</Code>
                          </td>
                          <td className="num">{formatNumber(r.before!)}</td>
                          <td className="num">
                            <b>{formatNumber(r.after!)}</b> {r.unit}
                          </td>
                          <td className="num">
                            <AdjustQty value={diffOf(r)} />
                          </td>
                          <td>
                            <Input
                              id={`stock-import-reason-${r.partId}`}
                              value={reasons[r.partId!] ?? ''}
                              placeholder="사유 입력"
                              required
                              aria-label={`${r.name} 사유`}
                              aria-invalid={isMissing(r)}
                              aria-describedby={isMissing(r) ? `stock-import-error-${r.partId}` : undefined}
                              disabled={skipped.has(r.partId!)}
                              onChange={(e) => setReasons((cur) => ({ ...cur, [r.partId!]: e.target.value }))}
                            />
                            {isMissing(r) && (
                              <ReasonError id={`stock-import-error-${r.partId}`}>사유를 입력해 주세요.</ReasonError>
                            )}
                          </td>
                          {fileRows && (
                            <td>
                              <EditButton
                                lineNo={r.lineNo}
                                disabled={editing != null || busy}
                                // 이 표에서 적은 사유를 고치기 창에도 옮겨 둠
                                onClick={() => fix.edit(r.lineNo, { 사유: reasons[r.partId!] ?? '' })}
                              />
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </TableWrap>
              </PaginatedView>
              <p style={{ marginTop: 8 }}>
                체크한 품목만 조정하며, 품목마다 사유를 적어야 합니다. 지금부터의 재고만 바뀌고 지난 재고와 결산은 그대로이며, 수정 이력에 남습니다.
              </p>
            </>
          )}
        </Section>
      )}
      {sheet.dialog}
    </Dialog>
  )
}
