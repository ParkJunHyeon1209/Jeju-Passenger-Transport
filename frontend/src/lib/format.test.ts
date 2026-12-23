import { describe, expect, it } from 'vitest'
import { formatDateLong, formatDateTime, formatNumber, formatWon, formatWonShort, toYmd } from './format'

describe('숫자·금액', () => {
  it('값이 없으면 -, 0은 0으로 보인다', () => {
    expect(formatNumber(null)).toBe('-')
    expect(formatWon(undefined)).toBe('-')
    expect(formatWon(0)).toBe('0원')
    expect(formatWon(1_234_567)).toBe('1,234,567원')
  })

  it.each([
    [999_999, '999,999원'],
    [1_000_000, '1.0백만'],
    [3_240_000, '3.2백만'],
    [100_000_000, '1.0억'],
  ])('좁은 칸 금액 %i → %s', (value, text) => {
    expect(formatWonShort(value)).toBe(text)
  })
})

describe('날짜', () => {
  it('한 자리 월·일은 0을 채운다', () => {
    expect(toYmd(new Date(2026, 0, 5))).toBe('2026-01-05')
  })

  it('요일과 한국 시각을 보여 준다', () => {
    expect(formatDateLong('2026-12-10')).toBe('12월 10일 (목)')
    expect(formatDateTime('2026-12-10T00:12:00Z')).toBe('12/10 09:12')
    expect(formatDateTime(null)).toBe('-')
  })
})
