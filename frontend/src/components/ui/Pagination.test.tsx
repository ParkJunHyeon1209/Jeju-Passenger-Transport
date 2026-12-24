import { ThemeProvider } from '@emotion/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { theme } from '@/styles/theme'
import { Paginated } from './Pagination'

const list = (count: number, resetKey = '') => (
  <ThemeProvider theme={theme}>
    <Paginated items={Array.from({ length: count }, (_, i) => i + 1)} resetKey={resetKey}>
      {(items) => (
        <ul aria-label="목록">
          {items.map((n) => (
            <li key={n}>{n}번</li>
          ))}
        </ul>
      )}
    </Paginated>
  </ThemeProvider>
)
const shown = () => [...screen.getByRole('list', { name: '목록' }).children].map((el) => el.textContent)

it('20개까지는 쪽 번호가 없다', () => {
  render(list(20))
  expect(shown()).toHaveLength(20)
  expect(screen.queryByRole('navigation', { name: '페이지' })).not.toBeInTheDocument()
})

it('20개씩 나눠 보여 주고, 조건이 바뀌면 첫 쪽으로 돌아간다', async () => {
  const { rerender } = render(list(45))
  expect(screen.getByRole('button', { name: '이전 페이지' })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: '다음 페이지' }))
  expect(shown()[0]).toBe('21번')
  await userEvent.click(screen.getByRole('button', { name: '3페이지' }))
  expect(shown()).toHaveLength(5)
  expect(screen.getByText('45건 중 41–45')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '다음 페이지' })).toBeDisabled()

  rerender(list(45, '검색어'))
  expect(shown()[0]).toBe('1번')
})

it('줄이 줄어 지금 쪽이 없어지면 마지막 쪽을 보여 준다', async () => {
  const { rerender } = render(list(45))
  await userEvent.click(screen.getByRole('button', { name: '3페이지' }))
  rerender(list(40))
  expect(shown()[0]).toBe('21번')
})
