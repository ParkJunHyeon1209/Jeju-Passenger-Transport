/** [값, 자리] 목록으로 zip의 머리 부분을 만듦 */
function header(size: number, u32: [number, number][], u16: [number, number][]) {
  const view = new DataView(new ArrayBuffer(size))
  for (const [value, at] of u32) view.setUint32(at, value, true)
  for (const [value, at] of u16) view.setUint16(at, value, true)
  return new Uint8Array(view.buffer)
}

/** 시험용 .xlsx: 파일 몇 개를 압축해 묶음 */
export async function zip(files: Record<string, string>) {
  const parts: Uint8Array<ArrayBuffer>[] = []
  const index: Uint8Array<ArrayBuffer>[] = []
  let at = 0
  for (const [path, text] of Object.entries(files)) {
    const name = new TextEncoder().encode(path)
    const deflate = new CompressionStream('deflate-raw')
    const writer = deflate.writable.getWriter()
    void writer.write(new TextEncoder().encode(text))
    void writer.close()
    const data = new Uint8Array(await new Response(deflate.readable).arrayBuffer())
    parts.push(header(30, [[0x04034b50, 0]], [[8, 8], [name.length, 26]]), name, data)
    index.push(header(46, [[0x02014b50, 0], [data.length, 20], [at, 42]], [[8, 10], [name.length, 28]]), name)
    at += 30 + name.length + data.length
  }
  return [...parts, ...index, header(22, [[0x06054b50, 0], [at, 16]], [[Object.keys(files).length, 10]])]
}

/** 시트마다 [이름, 줄들, 상태]로 만든 .xlsx. 모든 칸은 글자 */
export async function workbook(name: string, sheets: [string, string[][], string?][]) {
  const cells = (row: string[]) => row.map((v) => (v ? `<c t="str"><v>${v}</v></c>` : '<c/>')).join('')
  return new File(
    await zip({
      'xl/workbook.xml': `<workbook xmlns:r="r"><bookViews><workbookView activeTab="1"/></bookViews><sheets>${sheets
        .map(([title, , state], i) => `<sheet name="${title}" ${state ? `state="${state}"` : ''} r:id="s${i}"/>`)
        .join('')}</sheets><definedNames><definedName name="x" localSheetId="1">A1</definedName></definedNames></workbook>`,
      'xl/_rels/workbook.xml.rels': `<Relationships>${sheets
        .map((_, i) => `<Relationship Id="s${i}" Type="x/worksheet" Target="s${i}.xml"/>`)
        .join('')}</Relationships>`,
      ...Object.fromEntries(
        sheets.map(([, rows], i) => [
          `xl/s${i}.xml`,
          `<worksheet><sheetData>${rows.map((r) => `<row>${cells(r)}</row>`).join('')}</sheetData></worksheet>`,
        ]),
      ),
    }),
    name,
  )
}
