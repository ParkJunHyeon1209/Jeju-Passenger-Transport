/**
 * 올린 CSV·엑셀(.xlsx)을 화면에서 읽기. 오류 줄을 화면에서 고쳐 다시 보내는 데 씀.
 * 실제 판정은 서버가 하므로, 줄 세는 방법과 CSV 읽는 규칙을 백엔드 TableFiles와 똑같이 맞춤.
 */

export interface TableFile {
  columns: string[]
  /** 빈 줄은 빠져 있음 */
  rows: string[][]
  /** 날짜·앞자리 0처럼 엑셀 서식 때문에 서버가 읽은 글자와 다를 수 있는 열(0부터). 화면에서 고치지 않음 */
  formatted?: number[]
}

/** 읽을 수 없는 형식(.xls 등)이면 null */
export async function readTable(file: File): Promise<TableFile | null> {
  const name = file.name.toLowerCase()
  const bytes = new Uint8Array(await file.arrayBuffer())
  let lines: string[][]
  let formatted: number[] = []
  if (name.endsWith('.csv')) lines = parseCsv(decode(bytes))
  else if (name.endsWith('.xlsx')) ({ lines, formatted } = await readXlsx(bytes))
  else return null
  const [columns, ...rows] = lines.filter((line) => line.some((cell) => cell !== ''))
  if (!columns || !rows.length) return null
  return { columns, rows, ...(formatted.length ? { formatted } : {}) }
}

/* ---------- CSV ---------- */

/** UTF-8로 읽히면 UTF-8, 아니면 한국어 엑셀 형식(MS949) */
function decode(bytes: Uint8Array) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('euc-kr').decode(bytes)
  }
}

/** 내보낼 때 수식으로 실행되지 않게 붙인 '를 뗌 */
const unguard = (text: string) => (/^'[=+\-@]/.test(text) ? text.slice(1) : text)

export function parseCsv(text: string): string[][] {
  const lines: string[][] = []
  let line: string[] = []
  let cell = ''
  let quoted = false
  const endCell = () => {
    line.push(unguard(cell.trim()))
    cell = ''
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell === '') quoted = true
    else if (c === ',') endCell()
    else if (c === '\n') {
      endCell()
      lines.push(line)
      line = []
    } else if (c !== '\r') cell += c
  }
  if (cell || line.length) {
    endCell()
    lines.push(line)
  }
  return lines
}

const quote = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text)

/** 서버로 다시 보낼 CSV. 서버가 앞의 '를 떼므로 내보낼 때처럼 붙임 */
export function toCsv(columns: string[], rows: string[][]) {
  const guard = (text: string) => (/^[=+\-@]/.test(text) && !/^[+-]?\d+(\.\d+)?$/.test(text) ? `'${text}` : text)
  return [columns, ...rows].map((row) => row.map((cell) => quote(guard(cell))).join(',')).join('\r\n') + '\r\n'
}

/* ---------- 엑셀(.xlsx) ---------- */

/** .xlsx는 XML 파일을 묶은 zip. 첫 번째 시트의 글자만 꺼냄. 숫자 서식은 적용하지 않고 어느 열에 있는지만 알림 */
async function readXlsx(bytes: Uint8Array) {
  const entry = zipReader(bytes)
  const xml = async (path: string) => {
    const text = await entry(path)
    return text == null ? null : new DOMParser().parseFromString(text, 'application/xml')
  }
  const all = (node: Document | Element, tag: string) => [...node.getElementsByTagNameNS('*', tag)]

  const book = await xml('xl/workbook.xml')
  const rels = await xml('xl/_rels/workbook.xml.rels')
  if (!book || !rels) throw new Error('엑셀 파일이 아닙니다.')
  const links = all(rels, 'Relationship')
  const pathOf = (link: Element | undefined) => {
    const target = link?.getAttribute('Target') ?? ''
    return target.startsWith('/') ? target.slice(1) : `xl/${target}`
  }
  const sheetId = [...(all(book, 'sheet')[0]?.attributes ?? [])].find((a) => a.localName === 'id' && a.prefix)?.value
  const sheet = await xml(pathOf(links.find((l) => l.getAttribute('Id') === sheetId)))
  if (!sheet) throw new Error('시트가 없습니다.')

  // 한 칸의 글자가 서식별로 나뉘어 있으면 잇고, 한자 읽는 법(rPh)은 뺌
  const textOf = (node: Element) =>
    all(node, 't')
      .filter((t) => (t.parentNode as Element).localName !== 'rPh')
      .map((t) => t.textContent)
      .join('')
  const strings = await xml(pathOf(links.find((l) => l.getAttribute('Type')?.endsWith('/sharedStrings'))))
  const shared = strings ? all(strings, 'si').map(textOf) : []

  const styles = await xml(pathOf(links.find((l) => l.getAttribute('Type')?.endsWith('/styles'))))
  const custom = new Map(styles ? all(styles, 'numFmt').map((f) => [f.getAttribute('numFmtId'), f.getAttribute('formatCode') ?? '']) : [])
  const cellXfs = styles && all(styles, 'cellXfs')[0]
  // 칸의 서식 번호 → 숫자를 그대로 보여 주는 서식인지
  const plain = cellXfs ? all(cellXfs, 'xf').map((xf) => isPlainFormat(xf.getAttribute('numFmtId') ?? '0', custom)) : []
  const formatted = new Set<number>()

  const lines = all(sheet, 'row').map((row) => {
    const cells: string[] = []
    for (const c of all(row, 'c')) {
      const ref = c.getAttribute('r')
      const index = ref ? columnIndex(ref) : cells.length
      while (cells.length < index) cells.push('')
      const value = all(c, 'v')[0]?.textContent ?? ''
      const type = c.getAttribute('t')
      if (value !== '' && (!type || type === 'n') && plain[Number(c.getAttribute('s') ?? 0)] === false) formatted.add(index)
      cells[index] = (
        type === 's' ? (shared[Number(value)] ?? '')
        : type === 'inlineStr' ? textOf(c)
        : type === 'b' ? (value === '1' ? 'TRUE' : 'FALSE')
        : (type && type !== 'n') || value === '' ? value
        : String(Number(value))
      ).trim()
    }
    return cells
  })
  return { lines, formatted: [...formatted] }
}

/** 일반, 0, 0.00, #,##0, #,##0.00, 글자. 직접 만든 서식은 쉼표와 소수 자리만 있는 것까지 */
const isPlainFormat = (id: string, custom: Map<string | null, string>) => {
  const code = custom.get(id)
  return code == null ? ['0', '1', '2', '3', '4', '49'].includes(id) : /^(General|[#,]*0?(\.[0#]+)?)$/.test(code)
}

/** B12 → 1 */
const columnIndex = (ref: string) =>
  [...ref.replace(/\d+$/, '')].reduce((sum, ch) => sum * 26 + ch.charCodeAt(0) - 64, 0) - 1

/** zip 끝의 목차를 읽어, 이름으로 안의 파일을 꺼내는 함수를 돌려줌 */
function zipReader(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = bytes.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error('zip 파일이 아닙니다.')
  const entries = new Map<string, { at: number; size: number; deflated: boolean }>()
  let at = view.getUint32(end + 16, true)
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const nameLength = view.getUint16(at + 28, true)
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength))
    entries.set(name, {
      at: view.getUint32(at + 42, true),
      size: view.getUint32(at + 20, true),
      deflated: view.getUint16(at + 10, true) === 8,
    })
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  return async (path: string): Promise<string | null> => {
    const found = entries.get(path)
    if (!found) return null
    const start = found.at + 30 + view.getUint16(found.at + 26, true) + view.getUint16(found.at + 28, true)
    const data = bytes.slice(start, start + found.size)
    if (!found.deflated) return new TextDecoder().decode(data)
    const inflate = new DecompressionStream('deflate-raw')
    const writer = inflate.writable.getWriter()
    // 깨진 파일의 오류는 아래 읽는 쪽에서 받음
    writer.write(data).catch(() => {})
    writer.close().catch(() => {})
    return new Response(inflate.readable).text()
  }
}
