import { ThemeProvider } from '@emotion/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { theme } from '@/styles/theme'
import { Dropdown } from './Dropdown'

const options = ['브레이크 패드', '엔진오일', '오일필터'].map((label, i) => ({ value: i + 1, label }))
const setup = () => {
  const onChange = vi.fn()
  const onRowClick = vi.fn()
  render(
    <ThemeProvider theme={theme}>
      {/* 표의 줄처럼 누르면 반응하는 부모 */}
      <div onClick={onRowClick}>
        <Dropdown
          value={1}
          options={options}
          onChange={onChange}
          aria-label="종류"
          search={(text) => options.filter((o) => o.label.includes(text))}
          searchPlaceholder="종류 검색"
        />
      </div>
    </ThemeProvider>,
  )
  return { onChange, onRowClick, trigger: screen.getByRole('combobox', { name: '종류' }) }
}

it('열면 전체 목록과 검색칸이 나오고, 적은 글과 관련된 항목만 남아 Enter로 고른다', async () => {
  const { onChange, trigger } = setup()
  await userEvent.click(trigger)
  expect(screen.getAllByRole('option')).toHaveLength(3)
  expect(screen.getByRole('combobox', { name: '종류 검색' })).toHaveFocus()

  await userEvent.keyboard('오일')
  expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['엔진오일', '오일필터'])
  await userEvent.keyboard('{ArrowDown}{Enter}')
  expect(onChange).toHaveBeenCalledExactlyOnceWith(3)
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  expect(trigger).toHaveFocus()
})

it('관련 항목이 없으면 알려 주고, 다시 열면 검색어가 비어 있다', async () => {
  const { onChange, onRowClick, trigger } = setup()
  await userEvent.click(trigger)
  onRowClick.mockClear()
  await userEvent.keyboard('없는말{Enter}')
  expect(screen.getByText('‘없는말’ 관련 항목이 없습니다.')).toBeInTheDocument()
  await userEvent.click(screen.getByText('‘없는말’ 관련 항목이 없습니다.'))
  expect(onRowClick).not.toHaveBeenCalled()
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  await userEvent.click(trigger)
  expect(screen.getAllByRole('option')).toHaveLength(3)
  expect(onChange).not.toHaveBeenCalled()
})
