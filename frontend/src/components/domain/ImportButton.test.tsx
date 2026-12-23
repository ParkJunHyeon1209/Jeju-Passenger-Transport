import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/stores/useAuthStore'
import { useNoPermissionStore } from '@/stores/useNoPermissionStore'
import { user } from '@/test/fixtures'
import { renderWithTheme } from '@/test/render'
import { ImportButton } from './ImportButton'
import { NoPermissionDialog } from './NoPermissionDialog'

const onClick = vi.fn()

beforeEach(() => {
  onClick.mockClear()
  useNoPermissionStore.setState({ open: false })
})

function setup(role: 'ADMIN' | 'SERVER_ADMIN') {
  useAuthStore.setState({ user: user(role) })
  renderWithTheme(
    <>
      <ImportButton label="불러오기" onClick={onClick} />
      <NoPermissionDialog />
    </>,
  )
  return userEvent.click(screen.getByRole('button', { name: '불러오기' }))
}

it('서버 관리자가 누르면 바로 실행한다', async () => {
  await setup('SERVER_ADMIN')
  expect(onClick).toHaveBeenCalledOnce()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('관리팀이 누르면 실행하지 않고 권한 없음 창을 띄운다', async () => {
  await setup('ADMIN')
  expect(onClick).not.toHaveBeenCalled()
  expect(screen.getByRole('dialog', { name: '권한 없음' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '확인' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})
