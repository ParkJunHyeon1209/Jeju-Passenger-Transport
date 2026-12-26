import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ADMIN, openPage } from '@/test/app'

describe('사이드바 메뉴를 펼칠 때', () => {
  const scrollBy = vi.fn()

  // jsdom에는 scrollBy가 없음
  beforeEach(() => {
    scrollBy.mockClear()
    Element.prototype.scrollBy = scrollBy
  })
  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, 'scrollBy')
  })

  /** 메뉴 칸은 화면의 50~450px. 재고 현황(메뉴 이름 + 목록)이 주어진 자리에 놓인 것으로 봄 */
  async function openStockMenu(top: number, bottom: number) {
    await openPage('/admin', ADMIN)
    const nav = await screen.findByRole('navigation', { name: '관리팀 메뉴' })
    const menu = screen.getByRole('button', { name: '재고 현황 목록' })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this === nav) return new DOMRect(0, 50, 200, 400)
      if (this === menu.parentElement) return new DOMRect(0, top, 200, bottom - top)
      return new DOMRect()
    })
    await userEvent.click(menu)
    expect(menu).toHaveAttribute('aria-expanded', 'true')
    return { nav, menu }
  }

  it('목록이 아래로 넘치면 넘친 만큼만 메뉴를 부드럽게 내린다', async () => {
    const { nav } = await openStockMenu(300, 570)
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 120, behavior: 'smooth' })
    expect(scrollBy.mock.contexts[0]).toBe(nav)
  })

  it('목록이 메뉴 칸보다 길면 메뉴 이름이 맨 위에 오는 데까지만 내린다', async () => {
    await openStockMenu(150, 650)
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 100, behavior: 'smooth' })
  })

  it('메뉴 이름이 위로 가려져 있으면 보이게 올린다', async () => {
    await openStockMenu(30, 300)
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: -20, behavior: 'smooth' })
  })

  it('목록이 다 보이면 움직이지 않는다', async () => {
    await openStockMenu(150, 420)
    expect(scrollBy).not.toHaveBeenCalled()
  })

  it('접을 때는 움직이지 않는다', async () => {
    const { menu } = await openStockMenu(300, 570)
    scrollBy.mockClear()
    await userEvent.click(menu)
    expect(menu).toHaveAttribute('aria-expanded', 'false')
    expect(scrollBy).not.toHaveBeenCalled()
  })

  it('동작 줄이기를 켠 컴퓨터에서는 바로 이동한다', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        Object.assign(new EventTarget(), {
          matches: query === '(prefers-reduced-motion: reduce)',
          media: query,
        }) as MediaQueryList,
    )
    await openStockMenu(300, 570)
    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 120, behavior: 'auto' })
  })
})

it('메뉴를 많이 펼쳐도 맨 위 로고 줄은 줄어들지 않는다', async () => {
  await openPage('/admin', ADMIN)
  const brand = await screen.findByRole('link', { name: '제주여객자동차 관리팀 대시보드' })
  expect(getComputedStyle(brand).flexShrink).toBe('0')
})

it('문서 검토 메뉴는 목록을 펼치지 않고 바로 화면을 연다', async () => {
  await openPage('/admin', ADMIN)
  const nav = await screen.findByRole('navigation', { name: '관리팀 메뉴' })
  expect(within(nav).queryByRole('button', { name: /^문서 검토/ })).not.toBeInTheDocument()
  const link = within(nav).getByRole('link', { name: /^문서 검토/ })
  expect(await within(link).findByLabelText(/^검토 대기 \d+건/)).toBeInTheDocument()

  await userEvent.click(link)
  expect(await screen.findByRole('heading', { name: '문서 검토' })).toBeInTheDocument()
  expect(link).toHaveAttribute('aria-current', 'page')

  // 상태를 바꿔도 위쪽 탭이 늘지 않음
  await userEvent.click(screen.getByRole('tab', { name: '확정' }))
  const opened = screen.getByRole('navigation', { name: '열린 화면' })
  expect(within(opened).getAllByRole('link').map((a) => a.textContent)).toEqual(['대시보드', '문서 검토'])
})

it('재고 현황 메뉴는 화면을 열면서 재고 수정 이력만 있는 목록을 펼친다', async () => {
  await openPage('/admin', ADMIN)
  const nav = await screen.findByRole('navigation', { name: '관리팀 메뉴' })
  const link = within(nav).getByRole('link', { name: '재고 현황' })
  await userEvent.click(link)
  expect(await screen.findByRole('heading', { name: '재고 현황' })).toBeInTheDocument()
  expect(link).toHaveAttribute('aria-current', 'page')
  const list = within(nav).getByRole('list', { name: '재고 현황 목록' })
  expect(within(list).getAllByRole('link').map((a) => a.textContent)).toEqual(['재고 수정 이력'])

  // 조회 기준을 바꿔도 위쪽 탭이 늘지 않음
  await userEvent.click(screen.getByRole('tab', { name: '부품종류별' }))
  const opened = screen.getByRole('navigation', { name: '열린 화면' })
  expect(within(opened).getAllByRole('link').map((a) => a.textContent)).toEqual(['대시보드', '재고 현황'])

  await userEvent.click(within(list).getByRole('link', { name: '재고 수정 이력' }))
  expect(await screen.findByRole('heading', { name: /수정 이력/ })).toBeInTheDocument()
  expect(link).not.toHaveAttribute('aria-current')
})
