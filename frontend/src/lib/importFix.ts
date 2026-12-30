import type { FilePreview, ImportResult, StockImportPreview } from '@/api/dto'
import { toCsv, type TableFile } from './tableFile'

/** 기본 양식의 열에 맞춘 한 줄. lineNo는 처음 올린 파일의 줄 번호(고치는 동안 바뀌지 않음) */
export interface FixRow {
  lineNo: number
  cells: Record<string, string>
}

const squash = (text: string) => text.replace(/\s+/g, '')

/** 양식의 열마다 파일의 몇 번째 열을 쓸지. 없으면 -1 */
export type ColumnMatch = Record<string, number>

/** 이름은 달라도 같은 뜻으로 보는 열 */
const COLUMN_ALIASES: Record<string, string[]> = { 차급: ['구분', '구분(참고)'] }

/** 이름이 같은 열을 짝지음. ‘차량 번호’, ‘차종명’처럼 띄어쓰기나 끝의 ‘명·이름’만 다른 것도 같은 열로 봄 */
export function guessColumns(template: string[], columns: string[]): ColumnMatch {
  const names = columns.map(squash)
  return Object.fromEntries(
    template.map((column) => {
      const same = names.lastIndexOf(column)
      return [column, same >= 0 ? same : names.findIndex((n) => [`${column}명`, `${column}이름`, ...(COLUMN_ALIASES[column] ?? [])].includes(n))]
    }),
  )
}

/** 서식 때문에 서버와 다르게 읽을 수 있는 열을 쓰는지. 그런 파일은 화면에서 고치지 않음 */
export const usesFormatted = (table: TableFile, match: ColumnMatch) =>
  Object.values(match).some((at) => table.formatted?.includes(at))

export const toFixRows = (table: TableFile, match: ColumnMatch): FixRow[] =>
  table.rows.map((values, i) => ({
    lineNo: i + 2,
    cells: Object.fromEntries(Object.entries(match).map(([column, at]) => [column, values[at] ?? ''])),
  }))

/** 화면에서 읽은 줄이 서버가 읽은 줄과 같은지. 다르면 엉뚱한 줄을 고치게 되므로 화면에서 고치지 않음 */
export const sameRows = (rows: FixRow[], result: ImportResult, keyColumn: string) =>
  rows.length === result.rows.length && rows.every((r, i) => r.cells[keyColumn] === (result.rows[i].name ?? ''))

/** 고친 줄을 기본 양식의 CSV로 만듦 */
export const toFixedFile = (template: string[], rows: FixRow[], fileName: string) =>
  new File(['\uFEFF', toCsv(template, rows.map((r) => template.map((c) => r.cells[c] ?? '')))], fileName.replace(/\.\w+$/, '') + '.csv', {
    type: 'text/csv',
  })

/** 줄을 빼고 보내면 서버의 줄 번호가 당겨지므로, 처음 파일의 줄 번호로 되돌림 */
export function restoreLineNos<R extends { fileName: string; rows: { lineNo: number; error: string | null }[] }>(
  result: R,
  sent: FixRow[],
  fileName: string,
): R {
  const original = (lineNo: number) => sent[lineNo - 2]?.lineNo ?? lineNo
  return {
    ...result,
    fileName,
    rows: result.rows.map((r) => ({
      ...r,
      lineNo: original(r.lineNo),
      error: r.error?.replace(/^(\d+)번 줄/, (_, n) => `${original(Number(n))}번 줄`) ?? null,
    })),
  }
}

/** 오류 문구에 나온 열(빨간 테두리로 표시). 콜론 뒤는 적은 값이라 보지 않고, 열 이름이 없으면 첫 열로 봄 */
export function errorColumns(template: string[], error: string): string[] {
  let text = error.split(':')[0]
  const found = [...template]
    .sort((a, b) => b.length - a.length)
    .filter((column) => {
      if (!text.includes(column)) return false
      // ‘차종코드’에서 ‘차종’을 또 찾지 않게 지움
      text = text.replaceAll(column, ' ')
      return true
    })
  return found.length ? found : [template[0]]
}

/* ---------- 재고 불러오기 ---------- */

/** 서버로 보내는 재고 양식. ‘현재고’ 열로 올려도 ‘수량’으로 읽음 */
export const STOCK_COLUMNS = ['표준코드', '수량', '사유']
export const STOCK_REQUIRED = ['표준코드', '수량']

/** 서버처럼 ‘수량’을 먼저, 없으면 ‘현재고’를 씀. 같은 이름이 둘이면 앞의 열 */
export function guessStockColumns(columns: string[]): ColumnMatch {
  const find = (...names: string[]) => {
    for (const read of [(c: string) => c, squash])
      for (const name of names) {
        const at = columns.findIndex((c) => read(c) === name)
        if (at >= 0) return at
      }
    return -1
  }
  return { 표준코드: find('표준코드'), 수량: find('수량', '현재고'), 사유: find('사유') }
}

const normalize = (text: string | null) => squash(text ?? '').toUpperCase()

/** 서버는 찾은 품목의 표준코드로 바꿔 돌려주므로 대소문자·공백은 빼고 견줌. 수량도 같은 값으로 읽었는지 봄 */
export const sameStockRows = (rows: FixRow[], result: StockImportPreview) =>
  rows.length === result.rows.length &&
  rows.every(({ cells }, i) => {
    const { code, after } = result.rows[i]
    return normalize(cells.표준코드) === normalize(code) && (after == null || Number(cells.수량.replaceAll(',', '')) === after)
  })

/* ---------- 기존 기록 정리 ---------- */

export const LEDGER_COLUMNS = ['품명', '품번']
const NAME_MAX = 200

/** 서버가 건너뛰는 줄이면 그 까닭 */
export function ledgerError(name: string): string | null {
  if (!squash(name)) return '품명이 비어 있습니다'
  return name.length > NAME_MAX ? `품명이 너무 깁니다(${name.length}자, ${NAME_MAX}자까지)` : null
}

/** 화면에서 읽은 대장이 서버가 읽은 것과 같은지. 서버는 앞 몇 줄만 돌려줌 */
export const sameLedger = (table: TableFile, preview: FilePreview) =>
  table.rows.length === preview.rowCount &&
  table.columns.join('\n') === preview.columns.join('\n') &&
  preview.sample.every((row, i) =>
    table.columns.every((_, at) => table.formatted?.includes(at) || (table.rows[i][at] ?? '') === (row[at] ?? '').trim()),
  )

/** 고친 대장. 비워 둔 줄도 서버가 센 줄 수에 들어가게 줄 번호를 함께 보냄 */
export const toLedgerFile = (rows: FixRow[], fileName: string) =>
  toFixedFile(['줄', ...LEDGER_COLUMNS], rows.map((r) => ({ ...r, cells: { ...r.cells, 줄: String(r.lineNo) } })), fileName)
