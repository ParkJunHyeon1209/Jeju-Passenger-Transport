import { ADMIN, button, click, currentUrl, dialog, go, openPage, SERVER_ADMIN } from '@/test/app'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { NO_PERMISSION_MESSAGE } from '@/lib/noPermission'
import { partByCode, parts, stockAdjustments, vendors } from '@/mocks/data/db'

const PART = 'BRK-EA-001'
const rows = async () => within(await screen.findByRole('table', { name: '재고 현황' })).getAllByRole('row').slice(1)

describe('재고 현황', () => {
  it('검색어에 맞는 품목만 보여 준다', async () => {
    await openPage('/admin/stock', ADMIN)
    expect(await rows()).toHaveLength(20)
    expect(screen.getByText('56건 중 1–20')).toBeInTheDocument()
    await click('3페이지')
    expect(await rows()).toHaveLength(16)
    await userEvent.type(screen.getByRole('searchbox'), PART)
    await waitFor(async () => expect(await rows()).toHaveLength(1))
    expect(screen.queryByRole('navigation', { name: '페이지' })).not.toBeInTheDocument()
  })

  // view=LOW는 부족·음수가 탭이던 때의 주소
  it.each(['status=LOW', 'view=LOW'])('부족·음수 필터는 정상 품목을 뺀다(?%s)', async (query) => {
    await openPage(`/admin/stock?${query}`, ADMIN)
    expect(await rows()).toHaveLength(8)
    expect(screen.queryByText('정상')).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '품목별' })).toHaveAttribute('aria-selected', 'true')
  })

  it('사용 중지한 부품은 부족·음수로 세지 않아 대시보드와 건수가 같다', async () => {
    const stopped = parts.find((p) => p.status === 'SHORTAGE')!
    stopped.active = false
    await openPage('/admin', ADMIN)
    expect(await screen.findByRole('heading', { name: '재고 부족·음수 품목 7' })).toBeInTheDocument()

    await go('/admin/stock?status=LOW')
    expect(await rows()).toHaveLength(7)
    expect(await button('부족·음수7')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText(stopped.partCode)).not.toBeInTheDocument()

    // 부품종류별 묶음에 붙는 음수·부족 개수도 같음
    await go('/admin/stock?view=KIND')
    const list = within(await screen.findByRole('list', { name: '부품종류' }))
    const total = list.getAllByTitle(/^(음수|부족) \d+개$/).reduce((n, el) => n + parseInt(el.title.split(' ')[1]), 0)
    expect(total).toBe(7)
  })

  it('조회 기준과 상태를 함께 걸고, 하나를 바꿔도 다른 하나는 그대로다', async () => {
    await openPage('/admin/stock', ADMIN)
    await rows()
    await click('부족·음수8')
    expect(currentUrl()).toBe('/admin/stock?status=LOW')

    await userEvent.click(screen.getByRole('tab', { name: '부품종류별' }))
    expect(currentUrl()).toBe('/admin/stock?view=KIND&status=LOW')
    const list = within(await screen.findByRole('list', { name: '부품종류' }))
    const total = list.getAllByText(/^\d+개$/).reduce((n, el) => n + parseInt(el.textContent!), 0)
    expect(total).toBe(8)

    await userEvent.click(list.getAllByRole('button')[1])
    expect(new URLSearchParams(currentUrl().split('?')[1]).get('status')).toBe('LOW')
    await userEvent.click(screen.getByRole('tab', { name: '품목별' }))
    expect(currentUrl()).toBe('/admin/stock?status=LOW')
  })

  it('부족·음수만 볼 때는 맞는 품목이 없는 거래처를 빼고 보여 준다', async () => {
    vendors.push({ id: 99, name: '입고없는상사', aliases: '', vatIncluded: null, active: true })
    await openPage('/admin/stock?view=VENDOR', ADMIN)
    const list = await screen.findByRole('list', { name: '거래처' })
    expect(await within(list).findByRole('button', { name: /입고없는상사/ })).toHaveTextContent('0개')
    await click('부족·음수8')
    await waitFor(() => expect(screen.queryByRole('button', { name: /입고없는상사/ })).not.toBeInTheDocument())
  })

  it('재고 불러오기는 서버 관리자만 쓸 수 있다', async () => {
    await openPage('/admin/stock', ADMIN)
    await click('재고 불러오기')
    expect(await screen.findByText(NO_PERMISSION_MESSAGE)).toBeInTheDocument()
  })
})

describe('재고 수량 수정', () => {
  const path = () => `/admin/stock/${partByCode(PART)!.partId}`

  it('관리팀에게는 수정 버튼이 없다', async () => {
    await openPage(path(), ADMIN)
    expect(await screen.findByRole('heading', { name: /입출고 내역/ })).toBeInTheDocument()
    await screen.findByLabelText('현재 재고')
    expect(screen.queryByRole('button', { name: '재고 수량 수정' })).not.toBeInTheDocument()
  })

  it('사유가 있어야 고칠 수 있고, 차이만큼 조정 기록이 남는다', async () => {
    const before = partByCode(PART)!.onHand
    await openPage(path(), SERVER_ADMIN)
    await click('재고 수량 수정')
    const form = await dialog('재고 수량 수정')
    await userEvent.type(form.getByLabelText('실제 수량'), String(before - 4))
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    expect(await screen.findByText('수정하는 사유를 입력해 주세요.')).toBeInTheDocument()
    expect(stockAdjustments).toHaveLength(0)

    await userEvent.type(form.getByLabelText('사유'), '창고 실사')
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    expect(await screen.findByRole('row', { name: /조정.*창고 실사/ })).toBeInTheDocument()
    expect(partByCode(PART)!.onHand).toBe(before - 4)
    expect(stockAdjustments).toMatchObject([{ quantity: -4, reason: '창고 실사' }])
  })

  it('그사이 재고가 바뀌었으면 덮어쓰지 않는다', async () => {
    await openPage(path(), SERVER_ADMIN)
    await click('재고 수량 수정')
    const form = await dialog('재고 수량 수정')
    partByCode(PART)!.onHand += 1
    await userEvent.type(form.getByLabelText('실제 수량'), '7')
    await userEvent.type(form.getByLabelText('사유'), '창고 실사')
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    expect(await screen.findByText(/그사이 재고가 .*바뀌었습니다/)).toBeInTheDocument()
    expect(stockAdjustments).toHaveLength(0)
  })
})

it('수정 이력은 고친 기록이 없으면 없다고 알린다', async () => {
  await openPage('/admin/stock/adjustments', ADMIN)
  expect(await screen.findByText('이 기간에 재고를 수정한 기록이 없습니다.')).toBeInTheDocument()
  expect(await button('최근 1개월')).toBeInTheDocument()
})
