import { ThemeProvider } from '@emotion/react'
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Tabs } from '@/components/ui/Tabs'
import { adminTheme } from '@/styles/theme'

const renderTabs = (value: string) =>
  render(
    <ThemeProvider theme={adminTheme}>
      <Tabs
        label="보기"
        value={value}
        onChange={() => {}}
        items={[
          { value: 'all', label: '전체', count: 188 },
          { value: 'negative', label: '음수', count: 30, alert: true },
          { value: 'shortage', label: '부족', count: 12, alert: 'warning' },
          { value: 'none', label: '오류', count: 0, alert: true },
        ]}
      />
    </ThemeProvider>,
  )

const { count } = adminTheme

it.each([
  ['all', '188', count.active.bg, count.tint.bg],
  ['negative', '30', count.alert.bg, count.alertTint.bg],
  ['shortage', '12', count.warning.bg, count.warningTint.bg],
  ['none', '0', count.active.bg, count.tint.bg],
])('%s 탭의 개수는 고르면 색이 차고, 고르지 않으면 연한 색이다', (value, text, filled, pale) => {
  const { unmount } = renderTabs(value)
  expect(screen.getByText(text)).toHaveStyle({ background: filled })
  unmount()
  renderTabs(value === 'all' ? 'none' : 'all')
  expect(screen.getByText(text)).toHaveStyle({ background: pale })
})

it.each([
  ['음수', count.alertTint, adminTheme.status.danger],
  ['부족', count.warningTint, adminTheme.status.warning],
])('고르지 않은 %s 탭의 개수는 같은 상태 뱃지와 같은 색이다', (_, tint, { bg, fg, border }) => {
  expect(tint).toEqual({ bg, fg, border })
})
