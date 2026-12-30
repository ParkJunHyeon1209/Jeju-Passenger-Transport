import { ADMIN, button, click, currentUrl, dialog, openPage, server, SERVER_ADMIN } from '@/test/app'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { formatWon, toYmd } from '@/lib/format'
import { NO_PERMISSION_MESSAGE } from '@/lib/noPermission'
import { docs, partByCode, settings, users, vehicles, vehicleTypes, vendors } from '@/mocks/data/db'

/**
 * 본문의 돌아가기 링크. 주소가 먼저 바뀌고 화면은 조금 뒤에 그려지므로, 메뉴·탭의 같은 이름 링크를 거르지 말고
 * 본문에 나올 때까지 기다림(없는 채로 누르면 오류 없이 아무 일도 일어나지 않음)
 */
const backLink = (name: string) => within(screen.getByRole('main')).findByRole('link', { name })

describe('대시보드', () => {
  it('처리할 일의 수가 검토 목록·마감 현황과 맞는다', async () => {
    await openPage('/admin', ADMIN)
    expect(await screen.findByRole('link', { name: /확인이 필요한 문서.*4 ?건/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /바로 승인할 수 있는 문서.*2 ?건/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /마감하지 않은 근무조.*2 ?건/ })).toBeInTheDocument()
  })

  it('오늘 처리할 일 합계에는 마감하지 않은 근무조를 넣지 않는다', async () => {
    await openPage('/admin', ADMIN)
    expect(await screen.findByRole('heading', { name: /오늘 처리할 일 ?6 ?건/ })).toBeInTheDocument()
  })

  it('음수 재고를 부족 재고보다 먼저 보여 준다', async () => {
    await openPage('/admin', ADMIN)
    const table = await screen.findByRole('table', { name: '재고 부족·음수 품목' })
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('음수')
  })

  it('재고 부족·음수 품목에서 오일류는 수량에 단위를 붙인다', async () => {
    const dashboard = (await (await fetch('/api/report/dashboard')).json()) as { stockAlerts: object[] }
    server.use(
      http.get('/api/report/dashboard', () =>
        HttpResponse.json({
          ...dashboard,
          stockAlerts: [{ ...dashboard.stockAlerts[0], unit: 'L', onHand: 590, safetyStock: 600, status: 'SHORTAGE' }],
        }),
      ),
    )
    await openPage('/admin', ADMIN)
    const table = await screen.findByRole('table', { name: '재고 부족·음수 품목' })
    for (const text of ['590 L', '600 L', '10 L']) expect(within(table).getByText(text)).toBeInTheDocument()
  })

  it('재고 부족·음수 품목의 전체 단추는 재고 현황의 부족·음수 필터를 건다', async () => {
    await openPage('/admin', ADMIN)
    await userEvent.click(await screen.findByRole('link', { name: '부족·음수 전체' }))
    await waitFor(() => expect(currentUrl()).toContain('/admin/stock?status=LOW'))
  })

  it('재고 부족·음수 품목의 줄을 누르면 그 품목의 입출고 내역으로 가고, 대시보드로 돌아올 수 있다', async () => {
    await openPage('/admin', ADMIN)
    const table = await screen.findByRole('table', { name: '재고 부족·음수 품목' })
    const row = within(table).getAllByRole('row')[1]
    const part = partByCode(row.querySelector('.code')!.textContent!)!
    await userEvent.click(row)
    await waitFor(() => expect(currentUrl()).toContain(`/admin/stock/${part.partId}`))
    await userEvent.click(await backLink('대시보드'))
    expect(await screen.findByRole('table', { name: '재고 부족·음수 품목' })).toBeInTheDocument()
  })

  it('대시보드에서 연 품목을 재고 현황에서 다시 열면 보던 재고 현황으로 돌아간다', async () => {
    await openPage('/admin', ADMIN)
    const low = await screen.findByRole('table', { name: '재고 부족·음수 품목' })
    const code = within(low).getAllByRole('row')[1].querySelector('.code')!.textContent!
    const part = partByCode(code)!
    await userEvent.click(within(low).getAllByRole('row')[1])
    await waitFor(() => expect(currentUrl()).toContain(`/admin/stock/${part.partId}`))
    await userEvent.click(await backLink('대시보드'))

    await userEvent.click(await screen.findByRole('link', { name: '부족·음수 전체' }))
    const stock = await screen.findByRole('table', { name: '재고 현황' })
    await userEvent.click(within(stock).getByRole('row', { name: `${part.partName} 최근 입출고 펼치기` }))
    await userEvent.click(await screen.findByRole('link', { name: '전체 내역 보기' }))
    await waitFor(() => expect(currentUrl()).toContain(`/admin/stock/${part.partId}`))
    // 기간을 바꿔도 돌아갈 곳은 그대로
    await click('최근 6개월')
    await userEvent.click(await backLink('재고 현황'))
    await waitFor(() => expect(currentUrl()).toContain('/admin/stock?status=LOW'))
  })
})

it('정비원별 현황은 미확인 근무조를 마감률에 반영한다', async () => {
  await openPage('/admin/mechanics', ADMIN)
  const table = within(await screen.findByRole('table', { name: '정비원별 마감 요약' }))
  expect(table.getByRole('row', { name: /김태훈/ })).toHaveTextContent('80%')
  expect(table.getByRole('row', { name: /고동현/ })).toHaveTextContent('100%')
})

it('정비원별 기록은 고른 기간에 등록한 문서만 보여 주고 정비원을 골라도 기간이 유지된다', async () => {
  await openPage('/admin/mechanics?tab=documents', ADMIN)
  await screen.findByRole('table', { name: '정비원 목록' })
  expect(await button('최근 1개월')).toHaveAttribute('aria-pressed', 'true')

  const mechanic = docs.find((d) => d.registeredBy === '김태훈')!
  const day = toYmd(new Date(mechanic.registeredAt))
  fireEvent.change(screen.getByLabelText('시작일'), { target: { value: day } })
  fireEvent.change(screen.getByLabelText('종료일'), { target: { value: day } })
  await waitFor(() => expect(currentUrl()).toContain(`from=${day}&to=${day}`))

  const expected = docs.filter((d) => d.registeredBy === '김태훈' && toYmd(new Date(d.registeredAt)) === day)
  await userEvent.click(await screen.findByText('김태훈'))
  const table = await screen.findByRole('table', { name: '김태훈 정비원이 등록한 문서' })
  expect(within(table).getAllByRole('row')).toHaveLength(expected.length + 1)
  expect(screen.getByLabelText('시작일')).toHaveValue(day)
  expect(screen.getByLabelText('종료일')).toHaveValue(day)
})

it('이름이 같은 정비원이 있어도 정비원별 기록의 건수를 합치지 않는다', async () => {
  const [first, second] = users.filter((u) => u.role === 'MECHANIC')
  const name = second.name
  second.name = first.name
  try {
    await openPage('/admin/mechanics?tab=documents', ADMIN)
    const table = within(await screen.findByRole('table', { name: '정비원 목록' }))
    const from = (screen.getByLabelText('시작일') as HTMLInputElement).value
    const count = (id: number) =>
      docs.filter((d) => d.registeredById === id && toYmd(new Date(d.registeredAt)) >= from).length
    const rows = table.getAllByRole('row', { name: new RegExp(first.name) })
    expect(rows.map((r) => r.querySelector('td.num b')!.textContent)).toEqual([
      `${count(first.id)}건`,
      `${count(second.id)}건`,
    ])
    expect(count(first.id)).not.toBe(count(second.id))
  } finally {
    second.name = name
  }
})

it.each([
  [false, '부가세 별도'],
  [true, '부가세 포함'],
])('품목별 내역의 입고 줄은 적힌 단가와 부가세 구분·총액을 보여 준다(부가세 포함 %s)', async (vatIncluded, label) => {
  const doc = docs.find(
    (d) =>
      d.status === 'CONFIRMED' &&
      d.direction === 'IN' &&
      d.vatIncluded === vatIncluded &&
      d.items.some((i) => !i.notPart && i.partCode && i.quantity && i.unitPrice),
  )!
  const item = doc.items.find((i) => !i.notPart && i.partCode && i.quantity && i.unitPrice)!
  const supply = item.quantity! * item.unitPrice!
  const total = vatIncluded ? supply : supply + Math.floor(supply * 0.1)
  const part = partByCode(item.partCode!)!
  await openPage(`/admin/stock/${part.partId}?from=2000-01-01`, ADMIN)
  const row = await screen.findByRole('row', { name: new RegExp(doc.docNo) })
  expect(row).toHaveTextContent(formatWon(item.unitPrice!))
  expect(row).toHaveTextContent(label)
  expect(row).toHaveTextContent(`총액 ${formatWon(total)}`)
})

describe('DB 관리', () => {
  it('거래처를 추가하면 목록에 나온다', async () => {
    await openPage('/admin/db?tab=vendors', ADMIN)
    await click('거래처 추가')
    const form = await dialog('거래처 추가')
    await userEvent.type(form.getAllByRole('textbox')[0], '새거래처')
    await userEvent.click(form.getByRole('button', { name: /추가|저장/ }))
    expect(await screen.findByRole('row', { name: /새거래처/ })).toBeInTheDocument()
    expect(vendors.at(-1)).toMatchObject({ name: '새거래처' })
  })

  it('거래처를 수정할 때 다른 표기를 고치고 지우고 추가할 수 있다', async () => {
    await openPage('/admin/db?tab=vendors', ADMIN)
    const row = await screen.findByRole('row', { name: /한라부품상사/ })
    await userEvent.click(within(row).getByRole('button', { name: '수정' }))
    const form = await dialog('거래처 수정')
    const first = form.getByLabelText('다른 표기 1')
    expect(first).toHaveValue('(주)한라부품상사')
    await userEvent.clear(first)
    await userEvent.type(first, '한라상사')
    await userEvent.click(form.getByRole('button', { name: '다른 표기 2 삭제' }))
    await userEvent.click(form.getByRole('button', { name: '표기 추가' }))
    expect(form.getByLabelText('다른 표기 2')).toHaveFocus()
    await userEvent.type(form.getByLabelText('다른 표기 2'), '한라상사')
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    expect(await screen.findByText(/같은 표기가 두 번 있습니다/)).toBeInTheDocument()
    await userEvent.type(form.getByLabelText('다른 표기 2'), '2')
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '거래처 수정' })).not.toBeInTheDocument())
    expect(vendors[0]).toMatchObject({ name: '한라부품상사', aliases: '한라상사, 한라상사2' })
  })

  it('다른 거래처의 표기를 넣으면 거래처명은 그대로 두고, 저장된 것과 안 된 것을 칸 옆에 보여 준다', async () => {
    await openPage('/admin/db?tab=vendors', ADMIN)
    const row = await screen.findByRole('row', { name: /제일모터스/ })
    await userEvent.click(within(row).getByRole('button', { name: '수정' }))
    const form = await dialog('거래처 수정')
    const name = form.getByLabelText('거래처명')
    await userEvent.clear(name)
    await userEvent.type(name, '제일부품')
    await userEvent.click(form.getByRole('button', { name: '표기 추가' }))
    await userEvent.type(form.getByLabelText('다른 표기 3'), '제일')
    await userEvent.click(form.getByRole('button', { name: '표기 추가' }))
    await userEvent.type(form.getByLabelText('다른 표기 4'), '탐라 오토')
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    expect(await screen.findByText('확인이 필요합니다.')).toBeInTheDocument()
    const rowOf = (label: string) => form.getByLabelText(label).parentElement!
    const markOf = (label: string) => within(rowOf(label)).queryByRole('img')?.getAttribute('aria-label')
    expect(markOf('다른 표기 1')).toBeUndefined()
    expect(markOf('다른 표기 3')).toBe('저장됨')
    expect(markOf('다른 표기 4')).toBe(
      '저장 안 됨: "탐라 오토" 표기는 이미 탐라오토파츠에 있습니다. 한 거래처에만 적어 주세요.',
    )
    expect(markOf('거래처명')).toBe('저장 안 됨')
    const saved = vendors.find((v) => v.id === 2)!
    expect(saved).toMatchObject({ name: '제일모터스', aliases: '(주)제일모터스, 제일모타스, 제일' })

    // 고친 칸의 표시는 사라지고, 겹친 표기와 방금 저장된 표기를 비우고 다시 저장하면 둘 다 남지 않음
    await userEvent.clear(form.getByLabelText('다른 표기 3'))
    await userEvent.clear(form.getByLabelText('다른 표기 4'))
    expect(markOf('다른 표기 4')).toBeUndefined()
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '거래처 수정' })).not.toBeInTheDocument())
    expect(saved).toMatchObject({ name: '제일부품', aliases: '(주)제일모터스, 제일모타스, 제일모터스' })
  })

  it('거래처의 부가세 구분을 바꾸면 목록에 나온다', async () => {
    await openPage('/admin/db?tab=vendors', ADMIN)
    const row = await screen.findByRole('row', { name: /제일모터스/ })
    expect(row).toHaveTextContent('모름')
    await userEvent.click(within(row).getByRole('button', { name: /수정/ }))
    const form = await dialog('거래처 수정')
    await userEvent.click(form.getByRole('combobox', { name: '서류 단가의 부가세' }))
    await userEvent.click(await screen.findByRole('option', { name: '포함' }))
    expect(form.getByText(/지난 서류와 결산 금액도/)).toBeInTheDocument()
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(screen.getByRole('row', { name: /제일모터스/ })).toHaveTextContent('포함'))
  })

  it('거래처명을 옛 표기로 바꿔도 예전 이름이 다른 표기로 남는다', async () => {
    await openPage('/admin/db?tab=vendors', ADMIN)
    const row = await screen.findByRole('row', { name: /대성유압/ })
    await userEvent.click(within(row).getByRole('button', { name: '수정' }))
    const form = await dialog('거래처 수정')
    await userEvent.type(form.getByLabelText('거래처명'), '상사')
    await userEvent.click(form.getByRole('button', { name: '다른 표기 1 삭제' }))
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '거래처 수정' })).not.toBeInTheDocument())
    expect(vendors.find((v) => v.name === '대성유압상사')).toMatchObject({ aliases: '대성유압' })
  })

  it('차량번호를 고치면 목록에 새 번호로 나온다', async () => {
    await openPage('/admin/db?tab=vehicles', ADMIN)
    // 차종을 거치지 않고 차량번호로 바로 찾음
    await userEvent.type(await screen.findByRole('searchbox', { name: '검색' }), '제주70자')
    const row = await screen.findByRole('row', { name: /제주70자2203/ })
    await userEvent.click(within(row).getByRole('button', { name: '수정' }))
    const form = await dialog('차량 수정')
    const plate = form.getByLabelText('차량번호')
    await userEvent.clear(plate)
    await userEvent.type(plate, '제주70자 9999')
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    expect(await screen.findByRole('row', { name: /제주70자9999/ })).toBeInTheDocument()
    expect(screen.queryByRole('row', { name: /제주70자2203/ })).not.toBeInTheDocument()
  })

  it('목록에 없는 차종을 추가하면 바로 골라져 차량을 추가할 수 있다', async () => {
    await openPage('/admin/db?tab=vehicles', ADMIN)
    await click('차량 추가')
    const form = await dialog('차량 추가')
    await userEvent.type(form.getByLabelText('차량번호'), '제주70자7777')
    await userEvent.click(form.getByRole('combobox', { name: '차종' }))
    const options = await screen.findAllByRole('option')
    expect(options[0]).toHaveTextContent('목록에 없는 차종 추가')
    await userEvent.click(options[0])
    const typeForm = await dialog('차종 추가')
    expect(typeForm.getByLabelText('차종 이름')).toHaveFocus()
    await userEvent.click(typeForm.getByRole('combobox', { name: '동력원' }))
    await userEvent.click(await screen.findByRole('option', { name: '전기' }))
    expect(typeForm.getByLabelText('차종 코드')).toHaveValue('E1')
    await userEvent.type(typeForm.getByLabelText('차종 이름'), '새전기버스')
    await userEvent.click(typeForm.getByRole('button', { name: '추가' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '차종 추가' })).not.toBeInTheDocument())
    expect(form.getByRole('combobox', { name: '차종' })).toHaveTextContent('새전기버스')
    expect(vehicles.some((v) => v.plateNo === '제주70자7777')).toBe(false)
    expect(vehicleTypes.at(-1)).toMatchObject({ code: 'E1', name: '새전기버스', powertrain: 'ELECTRIC' })
    await userEvent.click(form.getByRole('button', { name: '추가' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '차량 추가' })).not.toBeInTheDocument())
    await userEvent.type(screen.getByRole('searchbox', { name: '검색' }), '7777')
    expect(await screen.findByRole('row', { name: /제주70자7777.*새전기버스/ })).toBeInTheDocument()
  })

  it('차종 상세는 별도 탭으로 열리고, 차량 관리는 왼쪽 메뉴에서도 위쪽 탭에서도 차종 목록을 연다', async () => {
    await openPage('/admin/db?tab=vehicles', ADMIN)
    const type = vehicleTypes[0]
    const nav = (name: string) => within(screen.getByRole('navigation', { name }))
    await userEvent.click(await screen.findByRole('link', { name: type.name }))
    expect(await screen.findByRole('heading', { level: 1, name: type.name })).toBeInTheDocument()

    for (const area of ['관리팀 메뉴', '열린 화면']) {
      await userEvent.click(nav(area).getByRole('link', { name: '차량 관리' }))
      await waitFor(() => expect(currentUrl()).toBe('/admin/db?tab=vehicles'))
      expect(await screen.findByRole('table', { name: '차종' })).toBeInTheDocument()
      // 열어 둔 차종 탭은 그대로 남아 다시 볼 수 있음
      await userEvent.click(nav('열린 화면').getByRole('link', { name: `${type.name} 차량` }))
      await waitFor(() => expect(currentUrl()).toBe(`/admin/db/vehicles/${type.id}`))
    }
  })

  it('차종 추가 창에서 Esc를 누르면 그 창만 닫히고 차량 창의 값은 그대로다', async () => {
    await openPage('/admin/db?tab=vehicles', ADMIN)
    // 차종을 거치지 않고 차량번호로 바로 찾음
    await userEvent.type(await screen.findByRole('searchbox', { name: '검색' }), '제주70자')
    const row = await screen.findByRole('row', { name: /제주70자2203/ })
    await userEvent.click(within(row).getByRole('button', { name: '수정' }))
    const form = await dialog('차량 수정')
    const type = form.getByRole('combobox', { name: '차종' })
    const before = type.textContent
    await userEvent.click(type)
    await userEvent.click((await screen.findAllByRole('option'))[0])
    await dialog('차종 추가')
    // jsdom은 요소의 크기가 없어 열린 창을 가려진 것으로 봄(그러면 화면 탭이 닫힘). 보이는 것으로 바꿈
    const rects = vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([new DOMRect()] as unknown as DOMRectList)
    await userEvent.keyboard('{Escape}')
    rects.mockRestore()
    expect(screen.queryByRole('dialog', { name: '차종 추가' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: '차량 수정' })).toBeInTheDocument()
    expect(type).toHaveTextContent(before!)
  })

  it('검색어는 다른 하위 메뉴로 이어지지 않는다', async () => {
    await openPage('/admin/db?tab=vendors', ADMIN)
    await userEvent.type(await screen.findByRole('searchbox', { name: '검색' }), '대성')
    expect(within(await screen.findByRole('table')).getAllByRole('row')).toHaveLength(2)
    await userEvent.click(screen.getByRole('link', { name: '차량 관리' }))
    expect(await screen.findByRole('searchbox', { name: '검색' })).toHaveValue('')
  })

  it.each(['메뉴', '주소'])('관리팀은 %s로 기존 기록 정리에 들어갈 수 없다', async (how) => {
    await openPage(how === '주소' ? '/admin/db?tab=import' : '/admin/db', ADMIN)
    if (how === '메뉴') await userEvent.click(await screen.findByRole('link', { name: '기존 기록 정리' }))
    expect(await screen.findByText(NO_PERMISSION_MESSAGE)).toBeInTheDocument()
    await waitFor(() => expect(currentUrl()).toBe('/admin/db'))
    expect(screen.queryByText('대장 파일 올리기')).not.toBeInTheDocument()
  })

  it('서버 관리자는 기존 기록 정리를 열 수 있다', async () => {
    await openPage('/admin/db?tab=import', SERVER_ADMIN)
    expect(await screen.findByRole('heading', { name: '대장 파일 올리기' })).toBeInTheDocument()
  })
})

describe('설정', () => {
  it('관리팀이 주소로 들어오면 권한이 없다고 알리고 대시보드로 보낸다', async () => {
    await openPage('/admin/settings', ADMIN)
    expect(await screen.findByText(NO_PERMISSION_MESSAGE)).toBeInTheDocument()
    await waitFor(() => expect(currentUrl()).toBe('/admin'))
    expect(screen.queryByRole('heading', { name: '계정 관리' })).not.toBeInTheDocument()
  })

  it('관리팀에게도 메뉴는 보이고, 올리면 권한 없음으로 바뀌며, 눌러도 옮기지 않는다', async () => {
    await openPage('/admin', ADMIN)
    const group = await screen.findByRole('button', { name: '설정' })
    await userEvent.click(group)
    const list = within(screen.getByRole('list', { name: '설정 목록' }))
    expect(list.getAllByRole('link').map((a) => a.textContent)).toEqual([
      '계정 관리권한 없음',
      '운영 설정권한 없음',
      '서버 상태권한 없음',
    ])
    await userEvent.click(list.getByRole('link', { name: '운영 설정' }))
    expect(await screen.findByText(NO_PERMISSION_MESSAGE)).toBeInTheDocument()
    expect(currentUrl()).toBe('/admin')
  })

  it('서버 관리자에게는 권한 없음이 붙지 않는다', async () => {
    await openPage('/admin/settings', SERVER_ADMIN)
    expect(await screen.findByRole('heading', { level: 1, name: '계정 관리' })).toBeInTheDocument()
    expect(screen.queryByText('권한 없음')).not.toBeInTheDocument()
  })

  it('운영 설정을 고치면 바뀐 값이 보인다', async () => {
    await openPage('/admin/settings?tab=system', SERVER_ADMIN)
    await click('단가 오차 기준(%) 수정')
    const form = await dialog('설정 수정')
    const input = form.getByLabelText('값')
    await userEvent.clear(input)
    await userEvent.type(input, '45')
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    expect(await screen.findByText('설정을 바꿨습니다.')).toBeInTheDocument()
    expect(settings.find((s) => s.key === 'price.tolerance_percent')?.value).toBe('45')
    expect(await screen.findByText('45')).toBeInTheDocument()
  })

  it('사용자를 비밀번호와 함께 추가하고, 고치고, 지울 수 있다', async () => {
    await openPage('/admin/settings', SERVER_ADMIN)
    await click('사용자 추가')
    const form = await dialog('사용자 추가')
    await userEvent.type(form.getByLabelText('이름'), '새정비원')
    await userEvent.type(form.getByLabelText('이메일'), 'new@example.com')
    await userEvent.type(form.getByLabelText('비밀번호'), 'short')
    await userEvent.click(form.getByRole('button', { name: '비밀번호 보기' }))
    expect(form.getByLabelText('비밀번호')).toHaveAttribute('data-masked', 'false')
    await userEvent.click(form.getByRole('button', { name: '추가' }))
    expect(await screen.findByText('비밀번호는 8자 이상이어야 합니다.')).toBeInTheDocument()
    await userEvent.type(form.getByLabelText('비밀번호'), '-garage-7')
    await userEvent.click(form.getByRole('button', { name: '추가' }))

    await click('새정비원 수정')
    const edit = await dialog('사용자 수정')
    expect(edit.getByLabelText('새 비밀번호')).toHaveValue('')
    await userEvent.clear(edit.getByLabelText('이름'))
    await userEvent.type(edit.getByLabelText('이름'), '고친이름')
    await userEvent.click(edit.getByRole('button', { name: '저장' }))

    await click('고친이름 삭제')
    await userEvent.click((await dialog('사용자 삭제')).getByRole('button', { name: '삭제' }))
    await waitFor(() => expect(screen.queryByRole('row', { name: /고친이름/ })).not.toBeInTheDocument())
  })

  it('기록이 있는 사용자는 지우는 대신 사용 중지하고 다시 쓸 수 있다', async () => {
    await openPage('/admin/settings', SERVER_ADMIN)
    await click('고동현 삭제')
    await userEvent.click((await dialog('사용자 삭제')).getByRole('button', { name: '삭제' }))
    await userEvent.click((await dialog('삭제할 수 없습니다')).getByRole('button', { name: '사용 중지' }))
    await click('고동현 다시 사용')
    await userEvent.click((await dialog('다시 사용')).getByRole('button', { name: '다시 사용' }))
    await waitFor(() => expect(screen.getByRole('row', { name: /고동현/ })).toHaveTextContent('정상'))
  })

  it('자기 계정은 이름·이메일만 고칠 수 있고 지울 수 없다', async () => {
    await openPage('/admin/settings', SERVER_ADMIN)
    await click('오상우 수정')
    const form = await dialog('사용자 수정')
    expect(form.getByRole('combobox', { name: '역할' })).toBeDisabled()
    expect(form.queryByLabelText('새 비밀번호')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '오상우 삭제' })).not.toBeInTheDocument()
  })
  it('서버 관리자는 지금 비밀번호를 확인하고 자기 비밀번호를 바꿀 수 있다', async () => {
    await openPage('/admin/settings', SERVER_ADMIN)
    await click('내 비밀번호 변경')
    const form = await dialog('비밀번호 변경')
    const submit = () => userEvent.click(form.getByRole('button', { name: '변경' }))
    // 어긋난 조건은 토스트가 아니라 창 안의 해당 칸 아래에 한꺼번에 나옴
    await submit()
    expect(form.getAllByRole('alert').map((e) => e.textContent)).toEqual([
      '지금 비밀번호를 입력해 주세요.',
      '새 비밀번호를 입력해 주세요.',
      '새 비밀번호를 한 번 더 입력해 주세요.',
    ])

    await userEvent.type(form.getByLabelText('지금 비밀번호'), 'wrong')
    await userEvent.type(form.getByLabelText('새 비밀번호'), '1111')
    await userEvent.type(form.getByLabelText('새 비밀번호 확인'), '1112')
    await submit()
    // 새 비밀번호가 잘못됐어도 지금 비밀번호가 틀린 것까지 함께 나옴
    await waitFor(() => expect(form.getByLabelText('지금 비밀번호')).toBeInvalid())
    expect(form.getByLabelText('지금 비밀번호')).toHaveAccessibleDescription(/지금 비밀번호가 맞지 않습니다/)
    expect(form.getByLabelText('새 비밀번호')).toHaveAccessibleDescription(/8자 이상.*숫자만으로는.*4개 이상/)
    expect(form.getByLabelText('새 비밀번호 확인')).toHaveAccessibleDescription('새 비밀번호와 확인이 서로 다릅니다.')

    // 지금 비밀번호가 맞아도 다른 조건이 어긋나면 바뀌지 않음
    await userEvent.clear(form.getByLabelText('지금 비밀번호'))
    await userEvent.type(form.getByLabelText('지금 비밀번호'), 'old-garage-7')
    await userEvent.clear(form.getByLabelText('새 비밀번호'))
    await userEvent.type(form.getByLabelText('새 비밀번호'), 'new-garage-7')
    await submit()
    await waitFor(() => expect(form.getByRole('button', { name: '변경' })).toBeEnabled())
    expect(form.getAllByRole('alert').map((e) => e.textContent)).toEqual(['새 비밀번호와 확인이 서로 다릅니다.'])

    await userEvent.clear(form.getByLabelText('새 비밀번호 확인'))
    await userEvent.type(form.getByLabelText('새 비밀번호 확인'), 'new-garage-7')
    await submit()
    expect(await screen.findByText('비밀번호가 변경되었습니다.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '비밀번호 변경' })).not.toBeInTheDocument())
  })
})
