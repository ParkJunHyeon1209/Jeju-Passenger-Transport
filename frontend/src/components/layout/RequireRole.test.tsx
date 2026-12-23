import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { expect, it } from 'vitest'
import { useAuthStore } from '@/stores/useAuthStore'
import { user } from '@/test/fixtures'
import { renderWithTheme } from '@/test/render'
import type { User } from '@/types/domain'
import { RequireRole, ServerAdminOnly } from './RequireRole'

function Where() {
  const { pathname, search } = useLocation()
  return <p>주소 {pathname + search}</p>
}

function open(path: string, signedIn: User | null, signedOut = false) {
  useAuthStore.setState({ user: signedIn, signedOut })
  renderWithTheme(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/stock" element={<RequireRole roles={['ADMIN', 'SERVER_ADMIN']}>재고 화면</RequireRole>} />
        <Route path="/admin/settings" element={<ServerAdminOnly>설정 화면</ServerAdminOnly>} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

it('역할이 맞으면 화면을 보여 준다', () => {
  open('/admin/stock', user('ADMIN'))
  expect(screen.getByText('재고 화면')).toBeInTheDocument()
})

it.each([
  ['로그인하지 않은 사람', null],
  ['정비원', user('MECHANIC')],
])('%s에게는 화면 대신 로그인 안내를 띄우고, 확인하면 돌아올 주소와 함께 보낸다', async (_, signedIn) => {
  open('/admin/stock', signedIn)
  expect(screen.queryByText('재고 화면')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '확인' }))
  expect(screen.getByText('주소 /login?next=%2Fadmin%2Fstock')).toBeInTheDocument()
})

it('로그아웃 직후에는 안내 없이 첫 화면으로 보낸다', () => {
  open('/admin/stock', null, true)
  expect(screen.getByText('주소 /')).toBeInTheDocument()
})

it('설정은 서버 관리자만 보고, 관리팀은 대시보드로 보낸다', () => {
  open('/admin/settings', user('ADMIN'))
  expect(screen.getByText('주소 /admin')).toBeInTheDocument()
})
