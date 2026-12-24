import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { ADMIN, currentUrl, openPage } from '@/test/app'

// 나란히 보기의 오른쪽 화면으로 봄
vi.mock('@/lib/pageWindow', async (original) => ({ ...(await original<object>()), IN_PANE: true }))

const picker = (name: string) => screen.findByRole('combobox', { name })

it('오른쪽 화면은 경로에서 하위 메뉴를 골라 옮긴다', async () => {
  await openPage('/admin/mechanics', ADMIN)
  const trigger = await picker('정비원별 현황 화면 고르기')
  expect(trigger).toHaveTextContent('마감 현황')
  await userEvent.click(trigger)
  const list = within(screen.getByRole('listbox'))
  expect(list.getAllByRole('option').map((o) => o.textContent)).toEqual(['마감 현황', '정비원별 기록'])
  await userEvent.click(list.getByRole('option', { name: '정비원별 기록' }))
  expect(await screen.findByRole('heading', { level: 1, name: '정비원별 기록' })).toBeInTheDocument()
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
})

it('권한이 없는 하위 메뉴는 보이지만 골라지지 않는다', async () => {
  await openPage('/admin/db', ADMIN)
  const url = currentUrl()
  await userEvent.click(await picker('DB 관리 화면 고르기'))
  const denied = screen.getByRole('option', { name: '기존 기록 정리' })
  expect(denied).toHaveAttribute('aria-disabled', 'true')
  expect(denied).toHaveTextContent('권한 없음')
  await userEvent.click(denied)
  expect(currentUrl()).toBe(url)
  expect(screen.getByRole('listbox')).toBeInTheDocument()
})
