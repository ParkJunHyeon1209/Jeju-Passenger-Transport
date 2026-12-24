import { screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { ADMIN_MENU } from '@/lib/adminMenu'
import { openPage, SERVER_ADMIN } from '@/test/app'

const LEAVES = ADMIN_MENU.flatMap((g) => (g.children ?? []).map((c) => ({ group: g.label, ...c })))

it.each(LEAVES)('$label: 메뉴·제목·위쪽 탭 이름이 같고, 경로에 대메뉴가 보인다', async ({ group, label, to }) => {
  await openPage(to, SERVER_ADMIN)
  const path = await screen.findByRole('navigation', { name: '현재 위치' })
  expect(within(path).getAllByRole('listitem').map((li) => li.textContent)).toEqual([group, label])
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(new RegExp(`^${label}\\d*$`))
  expect(within(screen.getByRole('navigation', { name: '열린 화면' })).getByRole('link', { name: label })).toBeInTheDocument()
  expect(within(screen.getByRole('navigation', { name: '관리팀 메뉴' })).getByRole('link', { name: label })).toBeInTheDocument()
  // 하위 메뉴를 화면 안에서 다시 탭으로 두지 않음
  for (const c of LEAVES) expect(screen.queryByRole('tab', { name: c.label })).not.toBeInTheDocument()
})
