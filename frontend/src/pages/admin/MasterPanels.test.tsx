import { ADMIN, click, dialog, go, openPage, seedDoc, SERVER_ADMIN } from '@/test/app'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { aliases, partApplications, partGroups, partKinds, partNumbers, parts, synonyms, vehicles, vehicleTypes } from '@/mocks/data/db'

const pick = async (form: Pick<ReturnType<typeof within>, 'getByRole'>, combo: string, option: string | RegExp) => {
  await userEvent.click(form.getByRole('combobox', { name: combo }))
  await userEvent.click(await screen.findByRole('option', { name: option }))
}

/** 부품종류의 부품군(표준코드 앞 칸)을 정해 둠. 창을 열기 전에 부름 */
const setKindGroup = (partGroup: string) =>
  Object.assign(partKinds.find((k) => k.name === parts[0].partKind)!, { partGroup })

/** 부품 추가 창의 표준코드를 '모든 차량'으로 고르고 번호가 채워지길 기다림 */
const pickCode = async (add: Awaited<ReturnType<typeof dialog>>) => {
  await pick(add, '쓰는 차', 'ALL 모든 차량')
  await waitFor(() => expect(add.getByLabelText('번호')).not.toHaveValue(''))
}

describe('부품 적용 조건(A-13)', () => {
  const openPart = async () => {
    await openPage('/admin/db?tab=parts', ADMIN)
    const row = await screen.findByRole('row', { name: new RegExp(parts[0].partCode) })
    await userEvent.click(within(row).getByRole('button', { name: '수정' }))
    const form = await dialog('부품 수정')
    await form.findByRole('combobox', { name: '적용범위' })
    return form
  }

  it('차종·연식을 정하면 저장되고 변경 이력에 남는다', async () => {
    const form = await openPart()
    await pick(form, '적용범위', '차종+연식')
    await userEvent.click(form.getByRole('checkbox', { name: '일반A' }))
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    expect(await screen.findByText(/적용 연식\(시작 또는 끝\)을 입력해 주세요/)).toBeInTheDocument()
    await userEvent.type(form.getByLabelText('연식 시작'), '2018')
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(partApplications).toEqual([
      {
        partId: parts[0].partId,
        application: { scope: 'TYPE_YEAR', powertrain: null, yearFrom: 2018, yearTo: null, vehicleTypeIds: [1] },
      },
    ])
    await go('/admin/db?tab=history&target=PART')
    expect(await screen.findByText('적용 조건: 공통 → 차종+연식 2018~ 일반A')).toBeInTheDocument()
  })

  it('적용 조건을 건드리지 않으면 보내지 않는다', async () => {
    const form = await openPart()
    await userEvent.clear(form.getByLabelText('안전재고'))
    await userEvent.type(form.getByLabelText('안전재고'), '9')
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(parts[0].safetyStock).toBe(9))
    expect(partApplications).toEqual([])
  })
})

it('차종을 고치고 사용 중지하면 차량 추가에서 고를 수 없고, 복구할 수 있다', async () => {
  await openPage('/admin/db?tab=vehicles', ADMIN)
  const rowOf = (name: string) => screen.findByRole('row', { name: new RegExp(name) })
  await userEvent.click(within(await rowOf('전기C')).getByRole('button', { name: '수정' }))
  const form = await dialog('차종 수정')
  await userEvent.clear(form.getByLabelText('차종 이름'))
  await userEvent.type(form.getByLabelText('차종 이름'), '새이름버스')
  await userEvent.type(form.getByLabelText('제조사 (선택)'), '현대')
  await userEvent.click(form.getByRole('button', { name: '저장' }))
  await userEvent.click(within(await rowOf('새이름버스')).getByRole('button', { name: '사용 중지' }))
  await userEvent.click((await dialog('차종 사용 중지')).getByRole('button', { name: '사용 중지' }))
  expect(await within(await rowOf('새이름버스')).findByRole('button', { name: '복구' })).toBeInTheDocument()
  expect(vehicleTypes.find((t) => t.name === '새이름버스')).toMatchObject({ maker: '현대', active: false })

  await go('/admin/db?tab=vehicles')
  await click('차량 추가')
  await userEvent.click((await dialog('차량 추가')).getByRole('combobox', { name: '차종' }))
  expect(await screen.findByRole('option', { name: '전기B' })).toBeInTheDocument()
  expect(screen.queryByRole('option', { name: /새이름버스/ })).not.toBeInTheDocument()
})

it('차종을 누르면 그 차종의 차량만 나오고, 거기서 추가하면 차종이 채워져 있다', async () => {
  await openPage('/admin/db?tab=vehicles', ADMIN)
  const type = vehicles[0].vehicleType
  const other = vehicles.find((v) => v.vehicleType !== type)!
  await userEvent.click(await screen.findByRole('link', { name: type }))
  expect(await screen.findByRole('row', { name: new RegExp(vehicles[0].plateNo) })).toBeInTheDocument()
  expect(screen.queryByRole('row', { name: new RegExp(other.plateNo) })).not.toBeInTheDocument()
  await click('차량 추가')
  const form = await dialog('차량 추가')
  expect(form.getByRole('combobox', { name: '차종' })).toHaveTextContent(type)
  await userEvent.click(form.getByRole('button', { name: '닫기' }))
  await userEvent.click(screen.getByRole('link', { name: '차종 목록' }))
  expect(await screen.findByRole('link', { name: other.vehicleType })).toBeInTheDocument()
})

it('부품 수정 창에서 품번을 등록·수정·삭제하고, 부품목록에서 품번으로 찾을 수 있다', async () => {
  await openPage('/admin/db?tab=parts', ADMIN)
  const part = parts[0]
  await userEvent.type(await screen.findByRole('searchbox', { name: '검색' }), '59130')
  const row = await screen.findByRole('row', { name: new RegExp(part.partCode) })
  expect(row).toHaveTextContent('59130-8A700')
  expect(screen.queryByRole('row', { name: new RegExp(parts[1].partCode) })).not.toBeInTheDocument()

  await userEvent.click(within(row).getByRole('button', { name: '수정' }))
  const edit = await dialog('부품 수정')
  await userEvent.type(await edit.findByLabelText('표준품명'), ' 고치는 중')
  await click('품번 등록')
  const form = await dialog('품번 등록')
  await userEvent.type(form.getByLabelText('품번'), '59130-8A700')
  await userEvent.click(form.getByRole('button', { name: '등록' }))
  expect(await screen.findByText(/에 있는 품번입니다/)).toBeInTheDocument()
  await userEvent.type(form.getByLabelText('품번'), '-X')
  await userEvent.click(form.getByRole('button', { name: '등록' }))
  expect(await edit.findByRole('heading', { name: '품번 2개' })).toBeInTheDocument()
  expect(row).toHaveTextContent('59130-8A700 외 1개')

  await click('59130-8A700-X 수정')
  const change = await dialog('품번 수정')
  await userEvent.type(change.getByLabelText('품번'), 'Y')
  await userEvent.click(change.getByRole('button', { name: '저장' }))
  await waitFor(() => expect(partNumbers.at(-1)).toMatchObject({ partId: part.partId, partNo: '59130-8A700-XY' }))
  await click('59130-8A700-XY 삭제')
  await userEvent.click((await dialog('품번 삭제')).getByRole('button', { name: '삭제' }))
  expect(await edit.findByRole('heading', { name: '품번 1개' })).toBeInTheDocument()
  // 품번을 바로 저장해도 부품 창에서 고치던 값은 남고, 부품은 아직 저장되지 않음
  expect(edit.getByLabelText('표준품명')).toHaveValue(`${part.partName} 고치는 중`)
})

it('표기 묶기 규칙을 추가·수정·삭제할 수 있다', async () => {
  await openPage('/admin/db?tab=import', SERVER_ADMIN)
  await click('표기 묶기 규칙')
  await dialog('표기 묶기 규칙')
  await click('규칙 추가')
  const form = await dialog('규칙 추가')
  await userEvent.type(form.getByLabelText('찾을 글자'), '밧데리')
  await userEvent.type(form.getByLabelText('바꿀 글자'), '배터리')
  await userEvent.click(form.getByRole('button', { name: '추가' }))
  await click('밧데리 수정')
  const edit = await dialog('규칙 수정')
  expect(edit.getByLabelText('순서')).toHaveValue(3)
  await userEvent.clear(edit.getByLabelText('바꿀 글자'))
  await userEvent.click(edit.getByRole('button', { name: '저장' }))
  await waitFor(() => expect(synonyms.at(-1)).toMatchObject({ fromText: '밧데리', toText: '', sortOrder: 3 }))
  await click('밧데리 삭제')
  await userEvent.click((await dialog('규칙 삭제')).getByRole('button', { name: '삭제' }))
  await waitFor(() => expect(synonyms).toHaveLength(2))
})

it('변경 이력을 대상으로 거를 수 있다', async () => {
  await openPage('/admin/db?tab=history', ADMIN)
  expect(await screen.findByRole('row', { name: /김태훈/ })).toHaveTextContent('상태: 중지 → 사용')
  await pick(screen, '대상', '별칭')
  expect(await screen.findByText('최근에 바꾼 기록이 없습니다.')).toBeInTheDocument()
  await pick(screen, '대상', '사용자')
  expect(await screen.findByRole('row', { name: /김태훈/ })).toBeInTheDocument()
})

it('서버 상태는 문제가 있는 항목을 알려 준다', async () => {
  await openPage('/admin/settings?tab=health', SERVER_ADMIN)
  expect(await screen.findByRole('row', { name: /데이터베이스/ })).toHaveTextContent('정상')
  expect(screen.getByRole('row', { name: /판독 모드/ })).toHaveTextContent('시뮬레이션')
  expect(screen.getByRole('row', { name: /AI API 키/ })).toHaveTextContent('비어 있음')
})

it('별칭에 고정 코드를 정한 뒤 코드 다시 정하기로 검토 대기 문서에 반영한다', async () => {
  const doc = seedDoc('D261210-004')
  const item = doc.items.find((i) => !i.partCode && !i.notPart)!
  const part = parts.find((p) => p.partKind === item.partKind) ?? parts[0]
  aliases.push({
    id: 9_999,
    alias: item.rawName,
    partKind: part.partKind,
    fixedCode: part.partCode,
    fixedVendor: null,
    source: 'OPERATION',
    active: true,
  })
  await openPage(`/admin/review/${doc.id}`, ADMIN)
  await click('코드 다시 정하기')
  await userEvent.click((await dialog('품목의 코드를 다시 정할까요?')).getByRole('button', { name: '다시 정하기' }))
  expect(await screen.findByText('품목 1줄의 연결이 바뀌었습니다.')).toBeInTheDocument()
  expect(item.partCode).toBe(part.partCode)
})

it('부품 추가에서 부품종류를 검색해 고른다', async () => {
  await openPage('/admin/db?tab=parts', ADMIN)
  await click('부품 추가')
  const form = await dialog('부품 추가')
  const kind = form.getByRole('combobox', { name: '부품종류' })
  await waitFor(() => expect(kind).toBeEnabled())
  await userEvent.click(kind)
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  await userEvent.type(kind, '없는종류')
  expect(screen.getByText(/관련 항목이 없습니다/)).toBeInTheDocument()
  await userEvent.clear(kind)
  const { partKind } = parts[0]
  await userEvent.type(kind, partKind.slice(0, 3))
  await userEvent.click(await screen.findByRole('option', { name: new RegExp(`^${partKind.replace(/[()]/g, '\\$&')}`) }))
  expect(kind).toHaveValue(partKind)
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  // 고르지 않고 떠나면 고른 이름으로 돌아감
  await userEvent.type(kind, '아무말')
  await userEvent.tab()
  expect(kind).toHaveValue(partKind)
})

it('별칭 추가에서도 부품종류를 검색해 고르고, 칸을 비우면 저장되지 않는다', async () => {
  await openPage('/admin/db?tab=aliases', ADMIN)
  await click('별칭 추가')
  const form = await dialog('별칭 추가')
  const kind = form.getByRole('combobox', { name: '부품종류' })
  await waitFor(() => expect(kind).toBeEnabled())
  await userEvent.type(form.getByLabelText('서류 표기(별칭)'), '시험 표기')
  const { partKind } = parts[0]
  await userEvent.type(kind, partKind)
  await userEvent.click((await screen.findAllByRole('option'))[0])
  expect(kind).toHaveValue(partKind)
  expect(form.getByRole('combobox', { name: '고정 코드' })).toBeEnabled()

  await userEvent.clear(kind)
  expect(form.getByRole('combobox', { name: '고정 코드' })).toBeDisabled()
  await userEvent.click(form.getByRole('button', { name: '추가' }))
  expect(await screen.findByText('부품종류를 골라 주세요.')).toBeInTheDocument()
})

it('없는 부품종류는 확인 창에서 부품군을 고른 뒤에만 추가되고 바로 골라진다', async () => {
  await openPage('/admin/db?tab=parts', ADMIN)
  await click('부품 추가')
  const kind = (await dialog('부품 추가')).getByRole('combobox', { name: '부품종류' })
  await waitFor(() => expect(kind).toBeEnabled())

  // 이미 있는 종류는 띄어쓰기가 달라도 추가 항목이 없음
  await userEvent.type(kind, ` ${parts[0].partKind.split('').join(' ')}`)
  expect(screen.queryByRole('option', { name: /새 부품종류로 추가/ })).not.toBeInTheDocument()
  await userEvent.clear(kind)

  const open = async () => {
    await userEvent.type(kind, '새종류')
    await userEvent.click(await screen.findByRole('option', { name: '‘새종류’ 새 부품종류로 추가' }))
    return dialog(/‘새종류’을\(를\) 새로 추가할까요/)
  }
  const count = partKinds.length
  await userEvent.click((await open()).getByRole('button', { name: '닫기' }))
  expect(partKinds).toHaveLength(count)
  expect(kind).toHaveValue('')

  const ask = await open()
  expect(ask.getByRole('button', { name: '추가' })).toBeDisabled()
  await pick(ask, '부품군', 'BDY 차체·기타')
  await userEvent.click(ask.getByRole('button', { name: '추가' }))
  await waitFor(() => expect(kind).toHaveValue('새종류'))
  expect(partKinds.at(-1)).toMatchObject({ name: '새종류', partGroup: '차체·기타' })
})

describe('표준코드 고르기', () => {
  const openPart = async () => {
    await openPage('/admin/db?tab=parts', ADMIN)
    await click('부품 추가')
    const add = await dialog('부품 추가')
    await waitFor(() => expect(add.getByRole('combobox', { name: '부품군' })).toBeEnabled())
    return add
  }
  const use = (add: Awaited<ReturnType<typeof dialog>>) => add.getByRole('combobox', { name: '쓰는 차' })

  it('부품군과 쓰는 차를 고르면 다음 번호와 적용범위가 저절로 정해진다', async () => {
    const add = await openPart()
    expect(use(add)).toHaveTextContent('쓰는 차 선택')
    await pick(add, '부품군', 'BRK 브레이크')
    expect(add.getByLabelText('번호')).toHaveValue('')
    await pick(add, '쓰는 차', 'ALL 모든 차량')
    const last = Math.max(0, ...parts.filter((p) => p.partCode.startsWith('BRK-ALL-')).map((p) => Number(p.partCode.slice(-3))))
    await waitFor(() => expect(add.getByLabelText('번호')).toHaveValue(String(last + 1).padStart(3, '0')))
    await pick(add, '쓰는 차', 'IC 디젤버스 전체')
    expect(add.getByRole('combobox', { name: '적용범위' })).toHaveTextContent('동력원')
    expect(add.getByRole('combobox', { name: '적용 동력원' })).toHaveTextContent('디젤')
  })

  it('부품종류를 고르면 표준코드가 저절로 채워지고, 칸에는 영문만 보인다', async () => {
    Object.assign(partKinds[0], { partGroup: '브레이크' })
    Object.assign(partKinds[1], { partGroup: '엔진' })
    const add = await openPart()
    const kind = add.getByRole('combobox', { name: '부품종류' })
    await waitFor(() => expect(kind).toBeEnabled())
    const pickKind = async (name: string) => {
      await userEvent.clear(kind)
      await userEvent.type(kind, name)
      await userEvent.click((await screen.findAllByRole('option'))[0])
    }
    const group = () => add.getByRole('combobox', { name: '부품군' })
    await pickKind(partKinds[0].name)
    expect(group()).toHaveTextContent(/^BRK$/)
    expect(group()).toBeDisabled() // 부품종류와 다른 부품군으로 저장할 수 없음
    expect(use(add)).toHaveTextContent(/^ALL$/)
    await waitFor(() => expect(add.getByLabelText('번호')).not.toHaveValue(''))
    // 쓰는 차를 바꾼 뒤 종류를 바꾸면 앞 칸만 따라 바뀜
    await pick(add, '쓰는 차', 'EV 전기버스 전체')
    await pickKind(partKinds[1].name)
    expect(group()).toHaveTextContent(/^ENG$/)
    expect(use(add)).toHaveTextContent(/^EV$/)
  })

  it('여러 차종에 쓰면 코드에는 맨 앞 차종이 들어가고, 고른 차종을 바꾸면 따라 바뀐다', async () => {
    const add = await openPart()
    const [first, second] = vehicleTypes.filter((t) => t.active).sort((a, b) => a.code.localeCompare(b.code))
    await pick(add, '쓰는 차', `${second.code} ${second.name}`)
    expect(add.getByRole('combobox', { name: '적용범위' })).toHaveTextContent('차종')
    expect(add.getByRole('checkbox', { name: second.name })).toBeChecked()
    await userEvent.click(add.getByRole('checkbox', { name: first.name }))
    expect(use(add)).toHaveTextContent(first.code)
    await userEvent.click(add.getByRole('checkbox', { name: first.name }))
    expect(use(add)).toHaveTextContent(second.code)
  })

  it('쓰는 차를 고르지 않으면 모든 차량용인지 물은 뒤에만 저장한다', async () => {
    setKindGroup('전기버스 전용')
    const add = await openPart()
    await userEvent.type(add.getByLabelText('표준품명'), '시험 부품')
    const kind = add.getByRole('combobox', { name: '부품종류' })
    await waitFor(() => expect(kind).toBeEnabled())
    await userEvent.type(kind, parts[0].partKind)
    await userEvent.click((await screen.findAllByRole('option'))[0])
    await waitFor(() => expect(add.getByLabelText('번호')).toHaveValue('001'))
    const before = parts.length
    await userEvent.click(add.getByRole('button', { name: '추가' }))
    const ask = await dialog('모든 차량에 쓰는 부품인가요?')
    expect(ask.getByText('EVP-ALL-001')).toBeInTheDocument()
    await userEvent.click(ask.getByRole('button', { name: '닫기' }))
    expect(parts).toHaveLength(before)
    await userEvent.click(add.getByRole('button', { name: '추가' }))
    await userEvent.click((await dialog('모든 차량에 쓰는 부품인가요?')).getByRole('button', { name: '모든 차량용으로 추가' }))
    await waitFor(() => expect(parts.at(-1)?.partCode).toBe('EVP-ALL-001'))
  })

  it('그사이 같은 번호가 생기면 저장하지 않고 새 번호를 보여 준다', async () => {
    setKindGroup('전기버스 전용')
    const add = await openPart()
    await userEvent.type(add.getByLabelText('표준품명'), '시험 부품')
    const kind = add.getByRole('combobox', { name: '부품종류' })
    await waitFor(() => expect(kind).toBeEnabled())
    await userEvent.type(kind, parts[0].partKind)
    await userEvent.click((await screen.findAllByRole('option'))[0])
    await pick(add, '쓰는 차', 'ALL 모든 차량')
    await waitFor(() => expect(add.getByLabelText('번호')).toHaveValue('001'))
    parts.push({ ...parts[0], partId: 9100, partCode: 'EVP-ALL-001' })
    await userEvent.click(add.getByRole('button', { name: '추가' }))
    expect(await screen.findByText(/EVP-ALL-001은\(는\) 방금 다른 사람이 추가했습니다/)).toBeInTheDocument()
    await waitFor(() => expect(add.getByLabelText('번호')).toHaveValue('002'))
    await userEvent.click(add.getByRole('button', { name: '추가' }))
    await waitFor(() => expect(parts.some((p) => p.partCode === 'EVP-ALL-002')).toBe(true))
  })

  it('부품군은 이름과 영문 3글자를 함께 적어야 추가되고, 겹치면 안내한다', async () => {
    const add = await openPart()
    await pick(add, '부품군', '목록에 없는 부품군 추가')
    const form = await dialog('부품군 추가')
    const save = () => userEvent.click(form.getByRole('button', { name: '추가' }))
    await userEvent.type(form.getByLabelText('부품군 이름'), '유리')
    await userEvent.type(form.getByLabelText('영문 코드 (3글자)'), 'gl')
    await save()
    expect(await screen.findByText(/대문자 3글자로 입력해 주세요/)).toBeInTheDocument()
    await userEvent.clear(form.getByLabelText('영문 코드 (3글자)'))
    await userEvent.type(form.getByLabelText('영문 코드 (3글자)'), 'brk')
    await save()
    expect(await screen.findByText(/BRK는 이미 '브레이크' 부품군이 쓰는 코드입니다/)).toBeInTheDocument()
    await userEvent.clear(form.getByLabelText('영문 코드 (3글자)'))
    await userEvent.type(form.getByLabelText('영문 코드 (3글자)'), 'gls')
    await save()
    await waitFor(() => expect(add.getByRole('combobox', { name: '부품군' })).toHaveTextContent(/^GLS$/))
    expect(partGroups.at(-1)).toMatchObject({ code: 'GLS', name: '유리' })
  })

  it('부품종류가 하나도 없어도 부품군을 골라 첫 종류를 만든다', async () => {
    // 목업은 부품·별칭에 쓰인 종류를 다시 채우므로 함께 비움
    for (const rows of [parts, aliases, partKinds]) rows.length = 0
    const add = await openPart()
    const kind = add.getByRole('combobox', { name: '부품종류' })
    await waitFor(() => expect(kind).toBeEnabled())
    await userEvent.type(kind, '첫종류')
    await userEvent.click(await screen.findByRole('option', { name: '‘첫종류’ 새 부품종류로 추가' }))
    const ask = await dialog(/새로 추가할까요/)
    await pick(ask, '부품군', 'BRK 브레이크')
    await userEvent.click(ask.getByRole('button', { name: '추가' }))
    await waitFor(() => expect(kind).toHaveValue('첫종류'))
    expect(partKinds).toMatchObject([{ name: '첫종류', partGroup: '브레이크' }])
  })
})

describe('부품 추가 창의 품번', () => {
  /** 품번 칸만 빼고 채운 부품 추가 창 */
  const openFilled = async () => {
    setKindGroup('브레이크')
    await openPage('/admin/db?tab=parts', ADMIN)
    await click('부품 추가')
    const add = await dialog('부품 추가')
    const kind = add.getByRole('combobox', { name: '부품종류' })
    await waitFor(() => expect(kind).toBeEnabled())
    await userEvent.type(kind, parts[0].partKind)
    await userEvent.click((await screen.findAllByRole('option'))[0])
    await pickCode(add)
    await userEvent.type(add.getByLabelText('표준품명'), '시험 부품')
    return add
  }
  const addNumber = async (partNo: string) => {
    await click('품번 등록')
    const form = await dialog('품번 등록')
    await userEvent.type(form.getByLabelText('품번'), partNo)
    await userEvent.click(form.getByRole('button', { name: '등록' }))
    return form
  }

  it('적고 고치고 지운 품번을 부품을 추가할 때 함께 등록한다', async () => {
    const before = partNumbers.length
    const add = await openFilled()

    // 이미 다른 부품에 있는 품번은 부품을 저장하기 전에 막음
    const form = await addNumber('59130-8a700')
    expect(await screen.findByText(/에 있는 품번입니다/)).toBeInTheDocument()
    await userEvent.clear(form.getByLabelText('품번'))
    await userEvent.type(form.getByLabelText('품번'), 'NEW-1')
    await userEvent.click(form.getByRole('button', { name: '등록' }))
    await addNumber('NEW-2')
    expect(add.getByRole('heading', { name: '품번 2개' })).toBeInTheDocument()

    await click('NEW-1 수정')
    const change = await dialog('품번 수정')
    await userEvent.type(change.getByLabelText('품번'), 'A')
    await userEvent.click(change.getByRole('button', { name: '저장' }))
    await click('NEW-2 삭제')
    expect(add.getByRole('heading', { name: '품번 1개' })).toBeInTheDocument()
    expect(partNumbers).toHaveLength(before)

    await userEvent.click(add.getByRole('button', { name: '추가' }))
    expect(await screen.findByText('부품을(를) 추가했습니다.')).toBeInTheDocument()
    const part = parts.at(-1)!
    expect(partNumbers).toHaveLength(before + 1)
    expect(partNumbers.at(-1)).toMatchObject({ partId: part.partId, partNo: 'NEW-1A', vendorId: null })
  })

  it('품번 등록이 막히면 부품은 추가하고 못 넣은 품번을 알린다', async () => {
    const add = await openFilled()
    await addNumber('LATE-1')
    await addNumber('LATE-2')
    // 창을 연 사이 다른 사람이 같은 품번을 등록함
    partNumbers.push({ id: 9001, partId: parts[0].partId, partNo: 'LATE-1', vendorId: null })
    await userEvent.click(add.getByRole('button', { name: '추가' }))
    expect(await screen.findByText(/부품은 추가했지만 품번 LATE-1은\(는\) 등록하지 못했습니다/)).toBeInTheDocument()
    const part = parts.at(-1)!
    expect(partNumbers.filter((n) => n.partId === part.partId).map((n) => n.partNo)).toEqual(['LATE-2'])
  })
})

it('부품 추가·수정에서 SET당 개수와 통·드럼에 든 양을 정한다', async () => {
  setKindGroup('오일·윤활')
  await openPage('/admin/db?tab=parts', ADMIN)
  await click('부품 추가')
  const add = await dialog('부품 추가')
  await userEvent.type(add.getByLabelText('표준품명'), '시험 오일')
  const kind = add.getByRole('combobox', { name: '부품종류' })
  await waitFor(() => expect(kind).toBeEnabled())
  await userEvent.type(kind, parts[0].partKind)
  await userEvent.click((await screen.findAllByRole('option'))[0])
  await pickCode(add)

  await pick(add, '묶음 단위', '드럼')
  expect(add.getByLabelText('단위')).toBeDisabled()
  expect(add.getByLabelText('단위')).toHaveValue('L')
  await userEvent.type(add.getByLabelText('1드럼에 든 양'), '200')
  expect(add.getByText(/2드럼은 재고에 400L로/)).toBeInTheDocument()
  await userEvent.click(add.getByRole('button', { name: '추가' }))
  expect(await screen.findByText('부품을(를) 추가했습니다.')).toBeInTheDocument()
  expect(parts.at(-1)).toMatchObject({ partCode: expect.stringMatching(/^OIL-ALL-\d{3}$/), unit: 'L', containerCapacity: 200, containerUnit: '드럼' })

  // 수정 창에서 SET으로 바꿈
  const part = parts[0]
  await userEvent.click(within((await screen.findByText(part.partCode)).closest('tr')!).getByRole('button', { name: /수정/ }))
  const edit = await dialog('부품 수정')
  await waitFor(() => expect(edit.getByRole('combobox', { name: '묶음 단위' })).toHaveTextContent('없음'))
  await pick(edit, '묶음 단위', 'SET')
  await userEvent.type(edit.getByLabelText('1SET에 든 개수'), '10')
  await userEvent.click(edit.getByRole('button', { name: '저장' }))
  await waitFor(() => expect(part).toMatchObject({ unit: '개', unitsPerSet: 10 }))
})
