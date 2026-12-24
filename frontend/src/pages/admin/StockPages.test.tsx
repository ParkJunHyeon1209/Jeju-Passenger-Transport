import { ADMIN, button, click, dialog, openPage, SERVER_ADMIN } from '@/test/app'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { NO_PERMISSION_MESSAGE } from '@/lib/noPermission'
import { partByCode, stockAdjustments } from '@/mocks/data/db'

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

  it('부족·음수 탭은 정상 품목을 뺀다', async () => {
    await openPage('/admin/stock?view=LOW', ADMIN)
    expect(await rows()).toHaveLength(8)
    expect(screen.queryByText('정상')).not.toBeInTheDocument()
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
