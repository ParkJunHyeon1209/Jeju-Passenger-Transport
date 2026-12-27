import { expect, it } from 'vitest'
import { parseCsv, readTable, toCsv } from './tableFile'

/** [값, 자리] 목록으로 zip의 머리 부분을 만듦 */
function header(size: number, u32: [number, number][], u16: [number, number][]) {
  const view = new DataView(new ArrayBuffer(size))
  for (const [value, at] of u32) view.setUint32(at, value, true)
  for (const [value, at] of u16) view.setUint16(at, value, true)
  return new Uint8Array(view.buffer)
}

/** 시험용 .xlsx: 파일 몇 개를 압축해 묶음 */
async function zip(files: Record<string, string>) {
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

it('CSV를 읽고 다시 만들면 값이 그대로다', () => {
  const rows = [['가,나', '줄\n바꿈', '"따옴표"'], ['=1+1', '-3', '']]
  expect(parseCsv(toCsv(['a', 'b', 'c'], rows))).toEqual([['a', 'b', 'c'], ...rows])
})

it('한국어 엑셀이 저장한 CSV(MS949)도 읽고 빈 줄은 뺀다', async () => {
  const 차량 = [0xc2, 0xf7, 0xb7, 0xae]
  const file = new File([new Uint8Array([...차량, 0x0a, 0x0a, 0x41, 0x0a])], 'a.csv')
  expect(await readTable(file)).toEqual({ columns: ['차량'], rows: [['A']] })
})

it('엑셀 첫 시트의 글자·숫자·빈칸을 읽는다', async () => {
  const file = new File(
    await zip({
        'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet name="차량" sheetId="1" r:id="rId7"/></sheets></workbook>',
        'xl/_rels/workbook.xml.rels':
          '<Relationships><Relationship Id="rId7" Type="x/worksheet" Target="worksheets/s.xml"/><Relationship Id="rId8" Type="x/sharedStrings" Target="/xl/strings.xml"/></Relationships>',
        'xl/strings.xml': '<sst><si><t>차량번호</t></si><si><r><t>연</t></r><r><t>식</t></r><rPh><t>x</t></rPh></si></sst>',
        'xl/worksheets/s.xml':
          '<worksheet><sheetData><row><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"/><row><c r="A3" t="inlineStr"><is><t>79아1</t></is></c><c r="C3"><v>2024</v></c></row></sheetData></worksheet>',
    }),
    'a.xlsx',
  )
  expect(await readTable(file)).toEqual({ columns: ['차량번호', '', '연식'], rows: [['79아1', '', '2024']] })
})

it('날짜나 앞자리 0처럼 서식으로 모양이 바뀐 숫자 열을 알린다', async () => {
  const file = new File(
    await zip({
      'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet r:id="a"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels':
        '<Relationships><Relationship Id="a" Type="x/worksheet" Target="s.xml"/><Relationship Id="b" Type="x/styles" Target="styles.xml"/></Relationships>',
      'xl/styles.xml':
        '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="0000"/><numFmt numFmtId="171" formatCode="#,##0.##"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="170"/><xf numFmtId="171"/></cellXfs></styleSheet>',
      'xl/s.xml':
        '<worksheet><sheetData><row><c t="str"><v>일자</v></c><c t="str"><v>품번</v></c><c t="str"><v>수량</v></c></row><row><c s="1"><v>45292</v></c><c s="2"><v>12</v></c><c s="3"><v>5</v></c></row></sheetData></worksheet>',
    }),
    'a.xlsx',
  )
  expect(await readTable(file)).toMatchObject({ rows: [['45292', '12', '5']], formatted: [0, 1] })
})

it('예전 엑셀(.xls)은 읽지 않고, 깨진 .xlsx는 오류를 낸다', async () => {
  expect(await readTable(new File(['x'], 'a.xls'))).toBeNull()
  await expect(readTable(new File(['x'], 'a.xlsx'))).rejects.toThrow()
})
