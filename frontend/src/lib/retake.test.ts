import { expect, it } from 'vitest'
import { retakeProblem } from './retake'

it.each([
  ['사진이 너무 작아요. 가까이서 찍어 주세요.', 'SMALL'],
  ['사진이 어두워요.', 'DARK'],
  ['사진이 흐려요.', 'BLURRY'],
  ['글자를 알아보기 어려워요.', 'UNREADABLE'],
  ['다시 찍어 주세요.', null],
  [null, null],
])('%s → %s', (reason, problem) => {
  expect(retakeProblem(reason)).toBe(problem)
})
