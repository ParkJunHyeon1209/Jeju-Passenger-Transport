import { dialog, MECHANIC, openPage } from '@/test/app'
import { setNow } from '@/test/clock'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { closingKey, closings } from '@/mocks/data/db'

/** 오늘 출고 등록이 없는 주간 정비원 / 출고 1건을 등록한 주간 정비원 */
const NO_OUT = 'mech.b@example.com'
const HAS_OUT = 'mech.c@example.com'
const option = (name: RegExp) => screen.findByRole('button', { name })

it('출고를 모두 등록한 정비원은 확인 창을 거쳐 마감한다', async () => {
  await openPage('/mechanic/closing', HAS_OUT)
  expect(await option(/쓴 부품 없음/)).toBeDisabled()
  await userEvent.click(await option(/출고 등록 모두 완료/))
  const ask = await dialog('‘출고 등록 모두 완료’로 마감할까요?')
  expect(closings.has(closingKey(3, '2026-12-10'))).toBe(false)
  await userEvent.click(ask.getByRole('button', { name: '마감하기' }))
  expect(await screen.findByText('마감 완료')).toBeInTheDocument()
  expect(closings.get(closingKey(3, '2026-12-10'))).toBe('REGISTERED_ALL')
  expect(await option(/출고 등록 모두 완료/)).toHaveAttribute('aria-pressed', 'true')
})

it('출고 등록이 없으면 ‘쓴 부품 없음’만 고를 수 있다', async () => {
  await openPage('/mechanic/closing', NO_OUT)
  expect(await option(/쓴 부품 없음/)).toBeEnabled()
  expect(await option(/출고 등록 모두 완료/)).toBeDisabled()
})

it('퇴근 1시간 전이 되기 전에는 언제부터 되는지 알려 주고 막는다', async () => {
  setNow('2026-12-10T12:30:00+09:00')
  await openPage('/mechanic/closing', HAS_OUT)
  expect(await option(/12\/10 13:00부터 마감 가능/)).toBeDisabled()
})

it('다시 찍을 문서가 남아 있으면 마감할 수 없고 홈으로 안내한다', async () => {
  await openPage('/mechanic/closing', MECHANIC)
  expect(await option(/재촬영 1건 처리 필요/)).toBeDisabled()
  expect(screen.getByRole('link', { name: /다시 찍어야 할 문서 보기/ })).toHaveAttribute('href', '/mechanic')
})
