import { click, currentUrl, MECHANIC, openPage, seedDoc, server } from '@/test/app'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'

describe('홈', () => {
  it('다시 찍어야 할 문서와 이유를 보여 주고, 누르면 그 문서로 간다', async () => {
    await openPage('/mechanic', MECHANIC)
    await userEvent.click(await screen.findByRole('link', { name: /D261210-007.*사진이 흐려/ }))
    await waitFor(() => expect(currentUrl()).toBe(`/mechanic/documents/${seedDoc('D261210-007').id}`))
  })

  it('정비원은 관리팀 화면에 들어갈 수 없다', async () => {
    await openPage('/admin/review', MECHANIC)
    expect(await screen.findByText('관리팀만 이용할 수 있는 화면입니다.')).toBeInTheDocument()
    expect(currentUrl()).toBe('/mechanic')
    expect(screen.queryByRole('heading', { name: '문서 검토' })).not.toBeInTheDocument()
  })
})

describe('부족 재고', () => {
  const rows = async () => within(await screen.findByRole('table')).getAllByRole('row').slice(1)

  it('부족·음수 품목만, 음수를 먼저 보여 준다', async () => {
    await openPage('/mechanic/stock', MECHANIC)
    expect(await rows()).toHaveLength(8)
    expect((await rows())[0]).toHaveTextContent('BRK-NA-001')
    await userEvent.click(screen.getByRole('tab', { name: /음수/ }))
    expect(await rows()).toHaveLength(1)
  })

  it('서버가 많이 모자란 순으로 주어도 음수를 먼저, 나머지는 받은 순서대로 보여 준다', async () => {
    const list = (await (await fetch('/api/stock/alerts')).json()) as { code: string; status: string }[]
    const shortage = list.filter((s) => s.status === 'SHORTAGE')
    const negative = list.filter((s) => s.status === 'NEGATIVE')
    server.use(http.get('/api/stock/alerts', () => HttpResponse.json([...shortage, ...negative])))
    await openPage('/mechanic/stock', MECHANIC)
    const shown = await rows()
    ;[...negative, ...shortage].forEach((s, i) => expect(shown[i]).toHaveTextContent(s.code))
  })

  it('오일류는 현재고·안전재고에 단위를 붙이고, 낱개 부품은 숫자만 보여 준다', async () => {
    const [oil, part] = (await (await fetch('/api/stock/alerts')).json()) as object[]
    server.use(
      http.get('/api/stock/alerts', () =>
        HttpResponse.json([
          { ...oil, unit: 'L', onHand: 590, safetyStock: 600, status: 'SHORTAGE' },
          { ...part, unit: 'EA', onHand: 12, safetyStock: 31, status: 'SHORTAGE' },
        ]),
      ),
    )
    await openPage('/mechanic/stock', MECHANIC)
    const [oilRow, partRow] = await rows()
    expect(within(oilRow).getByText('590 L')).toBeInTheDocument()
    expect(within(oilRow).getByText('600 L')).toBeInTheDocument()
    expect(within(partRow).getByText('12')).toBeInTheDocument()
    await userEvent.click(oilRow)
    expect(await screen.findByText('현재고 590 L · 안전재고 600 L')).toBeInTheDocument()
  })

  it('마지막 입고 거래처를 보여 주고, 누르면 거래처별 마지막 입고와 품번이 나온다', async () => {
    const full = '에어스프링 일렉시티Ⅱ EV·뉴 E-화이버드 EV'
    const [first, second] = (await (await fetch('/api/stock/alerts')).json()) as { partId: number; code: string }[]
    server.use(
      http.get('/api/stock/alerts', () =>
        HttpResponse.json([
          { ...first, name: full, lastVendorName: '새한상사' },
          { ...second, lastVendorName: null },
        ]),
      ),
      http.get('/api/stock/alerts/:partId', ({ params }) =>
        HttpResponse.json({
          partId: Number(params.partId),
          code: first.code,
          name: full,
          unit: 'EA',
          vendors: [
            { vendorName: '새한상사', lastInDate: '2026-11-24', lastUnitPrice: 105000 },
            { vendorName: '태우상사', lastInDate: '2026-09-23', lastUnitPrice: null },
          ],
          partNumbers: [{ partNo: '55330-8A700', vendorName: '태우상사' }],
        }),
      ),
    )
    await openPage('/mechanic/stock', MECHANIC)
    const [row, noVendor] = await rows()
    expect(row).toHaveTextContent(`${first.code} · 새한상사`)
    expect(noVendor).toHaveTextContent(`${second.code} · 구매 기록 없음`)

    await userEvent.click(screen.getByRole('button', { name: '에어스프링 일렉시티Ⅱ EV…' }))
    const dialog = await screen.findByRole('dialog', { name: full })
    const [saehan, taewoo, partNo] = await within(dialog).findAllByRole('listitem')
    expect(saehan).toHaveTextContent('새한상사마지막 입고 2026-11-24105,000원')
    expect(taewoo).toHaveTextContent('태우상사마지막 입고 2026-09-23단가 기록 없음')
    expect(partNo).toHaveTextContent('55330-8A700태우상사')
    await userEvent.click(within(dialog).getByRole('button', { name: '닫기' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('구매 기록과 품번이 없는 품목도 상세 창에서 없다고 알린다', async () => {
    server.use(
      http.get('/api/stock/alerts/:partId', () =>
        HttpResponse.json({ partId: 1, code: 'X', name: 'X', unit: 'EA', vendors: [], partNumbers: [] }),
      ),
    )
    await openPage('/mechanic/stock', MECHANIC)
    await userEvent.click((await rows())[0])
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('구매 기록 없음')).toBeInTheDocument()
    expect(within(dialog).getByText('등록된 품번 없음')).toBeInTheDocument()
  })

  it('불러오지 못하면 알리고, 다시 시도하면 보여 준다', async () => {
    server.use(http.get('/api/stock/alerts', () => HttpResponse.json({ message: '점검 중입니다.' }, { status: 400 })))
    await openPage('/mechanic/stock', MECHANIC)
    expect(await screen.findByRole('alert')).toHaveTextContent('점검 중입니다.')
    server.resetHandlers()
    await click('다시 시도')
    expect(await rows()).toHaveLength(8)
  })
})

it('등록 내역은 내 문서만 최근 순서로 보여 주고, 펼치면 읽힌 품목이 나온다', async () => {
  await openPage('/mechanic/history', MECHANIC)
  const first = await screen.findByRole('button', { name: /제주70자5678/ })
  expect(screen.queryByText(/D261210-005/)).not.toBeInTheDocument()
  await userEvent.click(first)
  expect(await screen.findByText(/쇼바 뒤/)).toBeInTheDocument()
})
