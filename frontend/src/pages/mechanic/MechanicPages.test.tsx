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
    expect(await screen.findByRole('dialog', { name: '로그인이 필요합니다' })).toBeInTheDocument()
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

  it('줄인 품명을 누르면 전체 품명이 펼쳐지고, 다시 누르면 접힌다', async () => {
    const full = '에어스프링 일렉시티Ⅱ EV·뉴 E-화이버드 EV'
    const list = (await (await fetch('/api/stock/alerts')).json()) as { name: string }[]
    server.use(http.get('/api/stock/alerts', () => HttpResponse.json([{ ...list[0], name: full }])))
    await openPage('/mechanic/stock', MECHANIC)
    const toggle = await screen.findByRole('button', { name: '에어스프링 일렉시티Ⅱ EV…' })
    await userEvent.click(toggle)
    expect(toggle).toHaveTextContent(full)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(toggle)
    expect(toggle).not.toHaveTextContent(full)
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
