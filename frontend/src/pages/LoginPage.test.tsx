import { ADMIN, click, currentUrl, MECHANIC, openPage, server } from '@/test/app'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { useAuthStore } from '@/stores/useAuthStore'

const signIn = async (email: string) => {
  await userEvent.type(await screen.findByLabelText('이메일'), email)
  await click('로그인')
}

describe('로그인', () => {
  it.each([
    [MECHANIC, '/mechanic'],
    [ADMIN, '/admin'],
  ])('%s은 자기 역할의 첫 화면(%s)으로 간다', async (email, home) => {
    await openPage('/login')
    expect(await screen.findByRole('button', { name: '로그인' })).toBeDisabled()
    await signIn(email)
    await waitFor(() => expect(currentUrl()).toBe(home))
  })

  it('보려던 화면이 있으면 로그인 뒤 그 화면으로 돌아간다', async () => {
    await openPage('/login?next=%2Fadmin%2Freview')
    expect(await screen.findByRole('heading', { name: /관리팀 로그인/ })).toBeInTheDocument()
    await signIn(ADMIN)
    await waitFor(() => expect(currentUrl()).toBe('/admin/review'))
  })

  it('다른 역할의 화면으로는 돌아가지 않는다', async () => {
    await openPage('/login?next=%2Fadmin%2Freview')
    await signIn(MECHANIC)
    await waitFor(() => expect(currentUrl()).toBe('/mechanic'))
  })

  it('등록되지 않은 이메일이면 이유를 보여 주고 머문다', async () => {
    await openPage('/login')
    await signIn('nobody@example.com')
    expect(await screen.findByRole('alert')).toHaveTextContent('이메일 또는 비밀번호가 맞지 않습니다.')
    expect(currentUrl()).toBe('/login')
    expect(useAuthStore.getState().user).toBeNull()
  })

  it('첫 로그인: 새 비밀번호 → 인증 앱 등록 → 복구 코드를 거쳐야 들어간다', async () => {
    const sent: unknown[] = []
    const step = (path: string, body: object) =>
      http.post(`/api/auth/${path}`, async ({ request }) => {
        sent.push(await request.json().catch(() => null))
        return HttpResponse.json(body)
      })
    const user = { id: 7, name: '현은지', email: ADMIN, role: 'ADMIN', shiftType: null }
    server.use(
      step('login', { next: 'PASSWORD_CHANGE', user: null, recoveryCodes: null }),
      step('password/first', { next: 'OTP_SETUP', user: null, recoveryCodes: null }),
      step('otp/setup', { secret: 'TEST-SECRET', uri: 'otpauth://test' }),
      step('otp/confirm', { next: 'DONE', user, recoveryCodes: ['code-1', 'code-2'] }),
    )
    await openPage('/login')
    await signIn(ADMIN)

    await userEvent.type(await screen.findByLabelText('새 비밀번호'), 'test-value')
    await click('비밀번호 저장')

    expect(await screen.findByLabelText('설정 키')).toHaveTextContent('TEST-SECRET')
    const code = screen.getByLabelText('인증 앱의 6자리 코드')
    await userEvent.type(code, '12a345')
    expect(screen.getByRole('button', { name: '등록하고 로그인' })).toBeDisabled()
    await userEvent.type(code, '6')
    await click('등록하고 로그인')

    expect(await screen.findByText('code-2')).toBeInTheDocument()
    expect(useAuthStore.getState().user).toBeNull()
    await click('적어 두었습니다')
    await waitFor(() => expect(currentUrl()).toBe('/admin'))
    expect(sent).toEqual([{ email: ADMIN, password: '' }, { newPassword: 'test-value' }, null, { code: '123456' }])
  })
})

it('로그아웃하면 첫 화면으로 가고 보호된 화면은 다시 막힌다', async () => {
  await openPage('/mechanic', MECHANIC)
  await click('로그아웃')
  await waitFor(() => expect(currentUrl()).toBe('/'))
  expect(useAuthStore.getState().user).toBeNull()
})

it('쓰는 중에 세션이 끝나면(401) 첫 화면으로 보낸다', async () => {
  server.use(http.get('/api/stock', () => HttpResponse.json({ code: 'UNAUTHORIZED' }, { status: 401 })))
  await openPage('/admin/stock', ADMIN)
  await waitFor(() => expect(currentUrl()).toBe('/'))
  expect(useAuthStore.getState().user).toBeNull()
})

it('로그인하지 않고 주소로 들어오면 안내한 뒤 로그인 화면으로 보낸다', async () => {
  await openPage('/admin/stock')
  await click('확인')
  expect(currentUrl()).toBe('/login?next=%2Fadmin%2Fstock')
})

it('없는 주소는 안내 화면을 보여 준다', async () => {
  await openPage('/none')
  await userEvent.click(await screen.findByRole('link', { name: '첫 화면으로' }))
  expect(await screen.findByRole('heading', { name: /정비고/ })).toBeInTheDocument()
})
