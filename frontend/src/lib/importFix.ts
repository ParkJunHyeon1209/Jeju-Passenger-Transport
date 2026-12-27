import type { ImportResult } from '@/api/dto'
import { toCsv, type TableFile } from './tableFile'

/** 기본 양식의 열에 맞춘 한 줄. lineNo는 처음 올린 파일의 줄 번호(고치는 동안 바뀌지 않음) */
export interface FixRow {
  lineNo: number
  cells: Record<string, string>
}

const squash = (text: string) => text.replace(/\s+/g, '')

/** 양식의 열마다 파일의 몇 번째 열을 쓸지. 없으면 -1 */
export type ColumnMatch = Record<string, number>

/** 이름이 같은 열을 짝지음. ‘차량 번호’, ‘차종명’처럼 띄어쓰기나 끝의 ‘명·이름’만 다른 것도 같은 열로 봄 */
export function guessColumns(template: string[], columns: string[]): ColumnMatch {
  const names = columns.map(squash)
  return Object.fromEntries(
    template.map((column) => {
      const same = names.lastIndexOf(column)
      return [column, same >= 0 ? same : names.findIndex((n) => n === `${column}명` || n === `${column}이름`)]
    }),
  )
}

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
export function restoreLineNos(result: ImportResult, sent: FixRow[], fileName: string): ImportResult {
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
