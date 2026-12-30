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

const BOOK = 'xl/workbook.xml'

const all = (node: Document | Element, tag: string) => [...node.getElementsByTagNameNS('*', tag)]

/** .xlsx는 XML 파일을 묶은 zip. 시트 목록과, 시트 하나의 글자를 꺼내는 함수를 돌려줌 */
async function openXlsx(bytes: Uint8Array) {
  const entry = zipReader(bytes)
  const xml = async (path: string) => {
    const text = await entry(path)
    return text == null ? null : new DOMParser().parseFromString(text, 'application/xml')
  }

  const book = await xml(BOOK)
  const rels = await xml('xl/_rels/workbook.xml.rels')
  if (!book || !rels) throw new Error('엑셀 파일이 아닙니다.')
  const links = all(rels, 'Relationship')
  const pathOf = (link: Element | undefined) => {
    const target = link?.getAttribute('Target') ?? ''
    return target.startsWith('/') ? target.slice(1) : `xl/${target}`
  }
  const sheets = all(book, 'sheet').map((node) => {
    const id = [...node.attributes].find((a) => a.localName === 'id' && a.prefix)?.value
    return { node, link: links.find((l) => l.getAttribute('Id') === id) }
  })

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

  /** 숫자 서식은 적용하지 않고 어느 열에 있는지만 알림 */
  const read = async (link: Element | undefined) => {
    const sheet = await xml(pathOf(link))
    if (!sheet) throw new Error('시트가 없습니다.')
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
  return { book, sheets, read }
}

/** 서버처럼 첫 번째 시트를 읽음 */
async function readXlsx(bytes: Uint8Array) {
  const { sheets, read } = await openXlsx(bytes)
  return read(sheets[0]?.link)
}

export interface SheetInfo {
  /** 엑셀 안에서의 순서(0부터, 숨긴 시트도 셈) */
  index: number
  name: string
  columns: string[]
  /** 열 이름을 뺀 줄 수 */
  rowCount: number
}

/** 엑셀에 있는 시트. 숨긴 시트와 빈 시트, 차트만 있는 시트는 뺌. 엑셀(.xlsx)이 아니면 빈 목록 */
export async function listSheets(file: File): Promise<SheetInfo[]> {
  if (!file.name.toLowerCase().endsWith('.xlsx')) return []
  const { sheets, read } = await openXlsx(new Uint8Array(await file.arrayBuffer()))
  const found: SheetInfo[] = []
  for (const [index, { node, link }] of sheets.entries()) {
    if (/hidden$/i.test(node.getAttribute('state') ?? '') || !link?.getAttribute('Type')?.endsWith('/worksheet')) continue
    const [columns, ...rows] = (await read(link)).lines.filter((line) => line.some((cell) => cell !== ''))
    if (columns) found.push({ index, name: node.getAttribute('name') ?? '', columns, rowCount: rows.length })
  }
  return found
}

/**
 * 고른 시트만 있는 엑셀을 만듦. 서버는 늘 첫 시트를 읽으므로 목차에서 다른 시트를 지움.
 * 날짜 같은 서식을 서버가 그대로 읽게 시트의 내용은 건드리지 않음
 */
export async function keepSheet(file: File, index: number): Promise<File> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const { book, sheets } = await openXlsx(bytes)
  sheets.forEach(({ node }, i) => i !== index && node.remove())
  // 지운 시트를 가리키는 이름과 '열어 둔 시트' 번호도 지움
  for (const tag of ['definedNames', 'bookViews']) all(book, tag).forEach((node) => node.remove())
  const parts = replaceEntry(bytes, BOOK, new TextEncoder().encode(new XMLSerializer().serializeToString(book)))
  return new File(parts, file.name, { type: file.type })
}

/** 일반, 0, 0.00, #,##0, #,##0.00, 글자. 직접 만든 서식은 쉼표와 소수 자리만 있는 것까지 */
const isPlainFormat = (id: string, custom: Map<string | null, string>) => {
  const code = custom.get(id)
  return code == null ? ['0', '1', '2', '3', '4', '49'].includes(id) : /^(General|[#,]*0?(\.[0#]+)?)$/.test(code)
}

/** B12 → 1 */
const columnIndex = (ref: string) =>
  [...ref.replace(/\d+$/, '')].reduce((sum, ch) => sum * 26 + ch.charCodeAt(0) - 64, 0) - 1

/** zip 끝의 목차. from~to는 목차에서 그 파일의 자리 */
function zipIndex(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = bytes.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error('zip 파일이 아닙니다.')
  const entries = new Map<string, { at: number; size: number; deflated: boolean; from: number; to: number }>()
  const start = view.getUint32(end + 16, true)
  let at = start
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const nameLength = view.getUint16(at + 28, true)
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength))
    const to = at + 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
    entries.set(name, {
      from: at,
      to,
      at: view.getUint32(at + 42, true),
      size: view.getUint32(at + 20, true),
      deflated: view.getUint16(at + 10, true) === 8,
    })
    at = to
  }
  return { view, entries, start }
}

/** 이름으로 zip 안의 파일을 꺼내는 함수 */
function zipReader(bytes: Uint8Array) {
  const { view, entries } = zipIndex(bytes)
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

function crc32(data: Uint8Array) {
  let crc = ~0
  for (const byte of data) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return ~crc >>> 0
}

/** 머리 부분: [자리, 바이트 수, 값] */
function head(size: number, fields: [number, 2 | 4, number][]) {
  const view = new DataView(new ArrayBuffer(size))
  for (const [at, width, value] of fields) {
    if (width === 2) view.setUint16(at, value, true)
    else view.setUint32(at, value, true)
  }
  return new Uint8Array(view.buffer)
}

/** zip 안의 파일 하나를 바꿈. 나머지는 압축된 그대로 옮기고 목차의 자리만 고침 */
function replaceEntry(bytes: Uint8Array<ArrayBuffer>, path: string, data: Uint8Array<ArrayBuffer>) {
  const { entries, start } = zipIndex(bytes)
  const files = [...entries].map(([name, e]) => ({ name, ...e })).sort((a, b) => a.at - b.at)
  const body: Uint8Array<ArrayBuffer>[] = []
  const index: Uint8Array<ArrayBuffer>[] = []
  let at = 0
  files.forEach(({ name, at: from, from: indexFrom, to: indexTo }, i) => {
    let record = bytes.slice(indexFrom, indexTo)
    let content = [bytes.slice(from, files[i + 1]?.at ?? start)]
    if (name === path) {
      const title = new TextEncoder().encode(name)
      const [crc, size] = [crc32(data), data.length]
      // 압축하지 않고 넣음
      content = [head(30, [[0, 4, 0x04034b50], [4, 2, 20], [14, 4, crc], [18, 4, size], [22, 4, size], [26, 2, title.length]]), title, data]
      record = new Uint8Array(46 + title.length)
      record.set(head(46, [[0, 4, 0x02014b50], [4, 2, 20], [6, 2, 20], [16, 4, crc], [20, 4, size], [24, 4, size], [28, 2, title.length]]))
      record.set(title, 46)
    }
    new DataView(record.buffer).setUint32(42, at, true)
    body.push(...content)
    index.push(record)
    at += content.reduce((sum, part) => sum + part.length, 0)
  })
  const indexSize = index.reduce((sum, part) => sum + part.length, 0)
  return [...body, ...index, head(22, [[0, 4, 0x06054b50], [8, 2, files.length], [10, 2, files.length], [12, 4, indexSize], [16, 4, at]])]
}
