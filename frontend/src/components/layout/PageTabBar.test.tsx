import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { usePageTabsStore } from '@/stores/usePageTabsStore'
import { ADMIN, button, click, currentUrl, dialog, go, openPage } from '@/test/app'

const bar = () => within(screen.getByRole('navigation', { name: '열린 화면' }))
/** 띠와 (열려 있으면) 더보기에 있는 탭 이름 */
const shown = () => bar().getAllByRole('link').map((a) => a.textContent)

/** 대시보드를 포함해 탭 7개. 마지막에 연 증빙 문서를 보고 있음 */
async function openSeven() {
  await openPage('/admin/review', ADMIN)
  await screen.findByRole('heading', { level: 1, name: '문서 검토' })
  for (const url of ['/admin/stock', '/admin/mechanics', '/admin/books', '/admin/books?tab=ledger', '/admin/books?tab=documents']) await go(url)
}

it('대시보드는 열지 않아도 맨 앞에 있고 닫을 수 없다', async () => {
  await openPage('/admin/stock', ADMIN)
  await screen.findByRole('heading', { level: 1, name: '재고 현황' })
  expect(shown()).toEqual(['대시보드', '재고 현황'])
  expect(bar().queryByRole('button', { name: '대시보드 탭 닫기' })).not.toBeInTheDocument()
  await userEvent.click(bar().getByRole('button', { name: '재고 현황 탭 닫기' }))
  await waitFor(() => expect(currentUrl()).toBe('/admin'))
  // 닫을 탭이 없으면 더보기도 없음
  expect(bar().queryByRole('button', { name: /^더보기/ })).not.toBeInTheDocument()
})

it('다섯 개까지 보이고 나머지는 더보기에서 골라 본다', async () => {
  await openSeven()
  expect(shown()).toEqual(['대시보드', '문서 검토', '재고 현황', '마감 현황', '증빙 문서'])
  await click('더보기 2')
  const hidden = within(screen.getByRole('list', { name: '가려진 탭' }))
  expect(hidden.getAllByRole('link').map((a) => a.textContent)).toEqual(['월 결산', '입출고 대장'])

  // 고르면 끝자리에 나오고, 있던 탭은 더보기로. 닫히는 탭은 없음
  await userEvent.click(hidden.getByRole('link', { name: '월 결산' }))
  await waitFor(() => expect(currentUrl()).toBe('/admin/books'))
  expect(shown()).toEqual(['대시보드', '문서 검토', '재고 현황', '마감 현황', '월 결산'])
  expect(usePageTabsStore.getState().tabs).toHaveLength(6)

  // 앞쪽 탭으로 옮겨도 끝자리는 그대로
  await userEvent.click(bar().getByRole('link', { name: '문서 검토' }))
  expect(shown()).toEqual(['대시보드', '문서 검토', '재고 현황', '마감 현황', '월 결산'])
})

it('다른 탭 닫기는 대시보드와 보던 탭만, 모두 닫기는 대시보드만 남긴다', async () => {
  await openSeven()
  expect(await button('다른 탭 닫기')).toHaveAttribute('title', '대시보드와 지금 보는 탭만 남기고 닫습니다')
  await click('다른 탭 닫기')
  expect(shown()).toEqual(['대시보드', '증빙 문서'])
  await waitFor(() => expect(currentUrl()).toBe('/admin/books?tab=documents'))

  // 가려진 탭이 없으면 더보기가, 닫을 다른 탭이 없으면 다른 탭 닫기가 없음
  expect(bar().queryByRole('button', { name: '다른 탭 닫기' })).not.toBeInTheDocument()
  expect(bar().queryByRole('button', { name: /^더보기/ })).not.toBeInTheDocument()
  await click('모두 닫기')
  expect(shown()).toEqual(['대시보드'])
  await waitFor(() => expect(currentUrl()).toBe('/admin'))
})

it('저장하지 않은 탭이 섞여 있으면 닫기 전에 묻는다', async () => {
  await openSeven()
  act(() => usePageTabsStore.getState().setDirty('/admin/stock', true))
  await click('모두 닫기')
  const ask = await dialog('저장하지 않은 내용이 있습니다')
  expect(ask.getByText(/‘재고 현황’ 탭을 닫으면/)).toBeInTheDocument()
  expect(shown()).toHaveLength(5)
  await userEvent.click(ask.getByRole('button', { name: '저장하지 않고 닫기' }))
  expect(shown()).toEqual(['대시보드'])
})

it('더보기가 열려 있으면 Esc는 더보기만 닫는다', async () => {
  await openSeven()
  await click('더보기 2')
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('list', { name: '가려진 탭' })).not.toBeInTheDocument()
  await waitFor(() => expect(currentUrl()).toBe('/admin/books?tab=documents'))
  expect(await button('더보기 2')).toHaveFocus()
})

it('띠가 좁으면 보이는 탭이 줄고, 닫기 버튼은 더보기로 들어간다', async () => {
  const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(550)
  const observe = vi.spyOn(ResizeObserver.prototype, 'observe').mockImplementation(() => {})
  let measure: (() => void) | undefined
  const Original = globalThis.ResizeObserver
  globalThis.ResizeObserver = class extends Original {
    constructor(callback: ResizeObserverCallback) {
      super(callback)
      measure ??= () => callback([], this)
    }
  }
  try {
    await openSeven()
    // 버튼 묶음까지 550px로 재지지 않게 띠만 넓게 봄
    width.mockImplementation(function (this: HTMLElement) {
      return this.tagName === 'NAV' ? 550 : 0
    })
    act(() => measure!())
    expect(shown()).toEqual(['대시보드', '문서 검토', '증빙 문서'])
    expect(bar().queryByRole('button', { name: '모두 닫기' })).not.toBeInTheDocument()
    expect(bar().queryByRole('button', { name: '다른 탭 닫기' })).not.toBeInTheDocument()
    await click('더보기 4')
    expect(await button('모두 닫기')).toBeInTheDocument()
    await click('다른 탭 닫기')
    // 가려진 탭이 없어지면 좁아도 더보기 없이 밖에 보임
    expect(shown()).toEqual(['대시보드', '증빙 문서'])
    expect(bar().queryByRole('button', { name: /^더보기/ })).not.toBeInTheDocument()
    expect(await button('모두 닫기')).toBeInTheDocument()
  } finally {
    globalThis.ResizeObserver = Original
    observe.mockRestore()
    width.mockRestore()
  }
})

it('저장하지 않은 탭이 있을 때만 새로고침·창 닫기 전에 묻는다', async () => {
  const asksBeforeLeaving = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
  await openPage('/admin/stock', ADMIN)
  await screen.findByRole('heading', { level: 1, name: '재고 현황' })
  expect(asksBeforeLeaving()).toBe(false)
  act(() => usePageTabsStore.getState().setDirty('/admin/stock', true))
  // 다른 탭을 보고 있어도 물음
  await go('/admin')
  expect(asksBeforeLeaving()).toBe(true)
  act(() => usePageTabsStore.getState().setDirty('/admin/stock', false))
  expect(asksBeforeLeaving()).toBe(false)
})
