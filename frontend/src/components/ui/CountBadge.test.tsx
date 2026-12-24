import { ThemeProvider } from '@emotion/react'
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Tabs } from '@/components/ui/Tabs'
import { adminTheme } from '@/styles/theme'

it('고른 탭의 개수는 파랑, 나머지는 연한 파랑, 경고할 개수는 고르지 않아도 빨강이다', () => {
  render(
    <ThemeProvider theme={adminTheme}>
      <Tabs
        label="보기"
        value="all"
        onChange={() => {}}
        items={[
          { value: 'all', label: '전체', count: 188 },
          { value: 'low', label: '부족·음수', count: 30, alert: true },
          { value: 'docs', label: '증빙 문서', count: 12 },
          { value: 'none', label: '오류', count: 0, alert: true },
        ]}
      />
    </ThemeProvider>,
  )
  const { active, tint, alert } = adminTheme.count
  expect(screen.getByText('188')).toHaveStyle({ background: active.bg })
  expect(screen.getByText('30')).toHaveStyle({ background: alert.bg })
  expect(screen.getByText('12')).toHaveStyle({ background: tint.bg })
  expect(screen.getByText('0')).toHaveStyle({ background: tint.bg })
})
