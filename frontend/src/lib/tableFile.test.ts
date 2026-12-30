import { expect, it } from 'vitest'
import { workbook, zip } from '@/test/xlsx'
import { keepSheet, listSheets, parseCsv, readTable, toCsv } from './tableFile'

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

it('내용이 있는 시트를 알리고, 고른 시트만 남긴 파일을 만든다', async () => {
  const file = await workbook('a.xlsx', [
    ['안내', [['순서'], ['1']]],
    ['빈 시트', [['']]],
    ['숨김', [['비밀'], ['1']], 'hidden'],
    ['차종', [['차종코드', '차종'], ['D1', '가'], ['D2', '나']]],
  ])
  expect(await listSheets(file)).toEqual([
    { index: 0, name: '안내', columns: ['순서'], rowCount: 1 },
    { index: 3, name: '차종', columns: ['차종코드', '차종'], rowCount: 2 },
  ])

  const only = await keepSheet(file, 3)
  expect(only.name).toBe('a.xlsx')
  expect(await readTable(only)).toEqual({ columns: ['차종코드', '차종'], rows: [['D1', '가'], ['D2', '나']] })
  expect(await listSheets(only)).toHaveLength(1)
  expect(await listSheets(new File(['a'], 'a.csv'))).toEqual([])
})
