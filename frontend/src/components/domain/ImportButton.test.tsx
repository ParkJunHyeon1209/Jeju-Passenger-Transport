import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { Toaster, useToastStore } from '@/components/ui/Toast'
import { NO_PERMISSION_MESSAGE } from '@/lib/noPermission'
import { useAuthStore } from '@/stores/useAuthStore'
import { user } from '@/test/fixtures'
import { renderWithTheme } from '@/test/render'
import { ImportButton } from './ImportButton'

const onClick = vi.fn()

beforeEach(() => {
  onClick.mockClear()
  useToastStore.setState({ items: [] })
})

function setup(role: 'ADMIN' | 'SERVER_ADMIN') {
  useAuthStore.setState({ user: user(role) })
  renderWithTheme(
    <>
      <ImportButton label="불러오기" onClick={onClick} />
      <Toaster />
    </>,
  )
  return screen.getByRole('button', { name: '불러오기' })
}

it('서버 관리자가 누르면 바로 실행한다', async () => {
  const button = setup('SERVER_ADMIN')
  expect(button).not.toHaveTextContent('권한 없음')
  await userEvent.click(button)
  expect(onClick).toHaveBeenCalledOnce()
  expect(screen.queryByText(NO_PERMISSION_MESSAGE)).not.toBeInTheDocument()
})

it('관리팀이 누르면 실행하지 않고 토스트로 안내하며, 여러 번 눌러도 하나만 보인다', async () => {
  const button = setup('ADMIN')
  expect(button).toHaveAttribute('aria-disabled', 'true')
  expect(button).toHaveTextContent('권한 없음')
  await userEvent.click(button)
  await userEvent.click(button)
  expect(onClick).not.toHaveBeenCalled()
  expect(screen.getAllByText(NO_PERMISSION_MESSAGE)).toHaveLength(1)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})
