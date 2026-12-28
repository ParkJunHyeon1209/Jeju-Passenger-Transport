import { ADMIN, click, currentUrl, MECHANIC, openPage, server } from '@/test/app'
import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { settings } from '@/mocks/data/db'
import { NOW } from '@/test/clock'
import { useAuthStore } from '@/stores/useAuthStore'

const TITLE = '곧 자동으로 로그아웃됩니다'
/** 마지막으로 쓴 지 그만큼 지난 상태로 만듦. 자동 새로고침은 이 값을 바꾸지 않음 */
const idle = (minutes: number, seconds = 0) =>
  localStorage.setItem('jeju-last-used', String(Date.parse(NOW) - (minutes * 60 + seconds) * 1000))
const warning = () => screen.findByRole('dialog', { name: TITLE })
const oneTick = () => new Promise((resolve) => setTimeout(resolve, 1200))

/** /auth/me로 받은 요청에 자동 새로고침 표시가 있었는지 */
let asked: boolean[]
beforeEach(() => {
  asked = []
  server.events.removeAllListeners()
  server.events.on('request:start', ({ request }) => {
    if (request.url.endsWith('/auth/me')) asked.push(request.headers.has('X-Auto-Refresh'))
  })
})

const openStock = async (email = ADMIN) => {
  await openPage(email === ADMIN ? '/admin/stock' : '/mechanic', email)
  await screen.findAllByRole('heading')
  await oneTick()
  // 화면을 열 때 로그아웃 시간을 읽은 것은 빼고 셈
  asked = []
}

it('만료 5분 전부터 남은 시간을 보여 주고, 계속 사용을 누르면 서버에 알리고 닫는다', async () => {
  await openStock()
  idle(24, 50)
  await oneTick()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

  idle(25, 1)
  expect(await warning()).toHaveTextContent('4분 59초 뒤에 로그아웃됩니다')
  await click('계속 사용')
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(asked).toEqual([false])
})

it('시간이 다 되면 서버에 확인해, 끝났으면 첫 화면에 안내 창을 띄운다', async () => {
  await openStock()
  idle(29, 59)
  await warning()
  server.use(http.get('/api/auth/me', () => HttpResponse.json({ code: 'SESSION_IDLE' }, { status: 401 })))
  idle(30, 5)
  expect(await screen.findByRole('alert')).toHaveTextContent('로그인 세션이 만료되어')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(currentUrl()).toBe('/')
  expect(asked).toEqual([true])
})

it('서버가 아직 끝내지 않았으면 로그아웃하지 않고 창만 닫는다', async () => {
  await openStock()
  idle(30, 5)
  await waitFor(() => expect(asked).toEqual([true]))
  await oneTick()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(useAuthStore.getState().user).not.toBeNull()
  expect(asked).toHaveLength(1)
})

it('경고 창에서 바로 로그아웃할 수 있다', async () => {
  await openStock()
  idle(26)
  const dialog = await warning()
  dialog.querySelector('button')!.click()
  await waitFor(() => expect(currentUrl()).toBe('/'))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('정비원에게는 알리지 않는다', async () => {
  await openStock(MECHANIC)
  idle(26)
  await oneTick()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it.each([
  ['60', 54, 56, '3분 59초'],
  ['20', 14, 16, '3분 59초'],
  ['6', 2, 4, '1분 59초'], // 10분보다 짧으면 절반(3분) 전부터
])('서버 설정이 %s분이면 그 시간에 맞춰 알린다', async (value, quiet, warned, left) => {
  settings.find((s) => s.key === 'login.idle_minutes_admin')!.value = value
  await openStock()
  idle(quiet)
  await oneTick()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  idle(warned, 1)
  expect(await warning()).toHaveTextContent(`${left} 뒤에`)
})
