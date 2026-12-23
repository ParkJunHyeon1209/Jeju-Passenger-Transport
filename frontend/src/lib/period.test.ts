import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { monthsAgo } from './period'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

it('오늘까지 꼭 n개월이 되는 시작일을 준다', () => {
  vi.setSystemTime(new Date('2026-12-23T10:00:00+09:00'))
  expect(monthsAgo(1)).toBe('2026-11-24')
  expect(monthsAgo(12)).toBe('2025-12-24')
})
