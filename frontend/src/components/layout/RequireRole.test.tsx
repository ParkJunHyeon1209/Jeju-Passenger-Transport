import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { expect, it } from 'vitest'
import { useToastStore } from '@/components/ui/Toast'
import { useAuthStore } from '@/stores/useAuthStore'
import { user } from '@/test/fixtures'
import { renderWithTheme } from '@/test/render'
import type { User } from '@/types/domain'
import { RequireRole, ServerAdminOnly } from './RequireRole'

function Where() {
  const { pathname, search, state } = useLocation()
  return (
    <>
      <p>주소 {pathname + search}</p>
      <p>돌아올 곳 {state?.next ?? '없음'}</p>
    </>
  )
}

function open(path: string, signedIn: User | null, signedOut = false) {
  useAuthStore.setState({ user: signedIn, signedOut, expired: null })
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

it('로그인하지 않았으면 화면 대신 로그인 안내를 띄우고, 확인하면 돌아올 주소와 함께 보낸다', async () => {
  open('/admin/stock?status=NEGATIVE', null)
  expect(screen.queryByText('재고 화면')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '확인' }))
  expect(screen.getByText('주소 /')).toBeInTheDocument()
  expect(screen.getByText('돌아올 곳 /admin/stock?status=NEGATIVE')).toBeInTheDocument()
})

it('정비원에게는 로그인 안내 대신 권한이 없다고 알리고 자기 첫 화면으로 보낸다', () => {
  useToastStore.setState({ items: [] })
  open('/admin/stock', user('MECHANIC'))
  expect(screen.getByText('주소 /mechanic')).toBeInTheDocument()
  expect(useToastStore.getState().items.map((t) => t.message)).toEqual(['관리팀만 이용할 수 있는 화면입니다.'])
})

it('로그아웃 직후에는 안내 없이 첫 화면으로 보낸다', () => {
  open('/admin/stock', null, true)
  expect(screen.getByText('주소 /')).toBeInTheDocument()
})

it('설정은 서버 관리자만 보고, 관리팀은 대시보드로 보낸다', () => {
  open('/admin/settings', user('ADMIN'))
  expect(screen.getByText('주소 /admin')).toBeInTheDocument()
})
