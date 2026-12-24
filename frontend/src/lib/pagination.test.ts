import { expect, it } from 'vitest'
import { lastPageOf, pageButtons } from './pagination'

it('20건이 넘으면 다음 쪽이 생긴다', () => {
  expect([0, 20, 21, 40, 41].map((n) => lastPageOf(n))).toEqual([0, 0, 1, 1, 2])
})

it('쪽이 많으면 처음·끝과 지금 쪽 둘레만 보여 주고 늘 7칸이다', () => {
  expect(pageButtons(2, 6)).toEqual([0, 1, 2, 3, 4, 5, 6])
  expect(pageButtons(0, 11)).toEqual([0, 1, 2, 3, 4, null, 11])
  expect(pageButtons(5, 11)).toEqual([0, null, 4, 5, 6, null, 11])
  expect(pageButtons(9, 11)).toEqual([0, null, 7, 8, 9, 10, 11])
  for (let p = 0; p <= 11; p++) {
    expect(pageButtons(p, 11)).toHaveLength(7)
    expect(pageButtons(p, 11)).toContain(p)
  }
})
