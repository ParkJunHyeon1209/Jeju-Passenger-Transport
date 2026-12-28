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
    await openPage('/')
    expect(await screen.findByRole('button', { name: '로그인' })).toBeDisabled()
    await signIn(email)
    await waitFor(() => expect(currentUrl()).toBe(home))
  })

  it('비밀번호를 쓰면 보기·지우기 버튼이 나온다', async () => {
    await openPage('/')
    const input = await screen.findByRole('textbox', { name: '비밀번호' })
    expect(screen.queryByRole('button', { name: /비밀번호/ })).not.toBeInTheDocument()
    await userEvent.type(input, 'test-value')
    expect(input).toHaveAttribute('data-masked', 'true')
    await click('비밀번호 보기')
    expect(input).toHaveAttribute('data-masked', 'false')
    expect(input).toHaveValue('test-value')
    await click('비밀번호 숨기기')
    expect(input).toHaveAttribute('data-masked', 'true')

    // 보이는 채로 지워도 다시 쓰면 가린 상태로 시작
    await click('비밀번호 보기')
    await click('비밀번호 지우기')
    expect(input).toHaveValue('')
    expect(input).toHaveFocus()
    expect(input).toHaveAttribute('data-masked', 'true')
    expect(screen.queryByRole('button', { name: /비밀번호/ })).not.toBeInTheDocument()
    expect(currentUrl()).toBe('/')
  })

  it('보려던 화면이 있으면 로그인 뒤 그 화면으로 돌아간다', async () => {
    await openPage('/admin/review')
    await click('확인')
    expect(currentUrl()).toBe('/')
    await signIn(ADMIN)
    await waitFor(() => expect(currentUrl()).toBe('/admin/review'))
  })

  it('다른 역할의 화면으로는 돌아가지 않는다', async () => {
    await openPage('/admin/review')
    await click('확인')
    await signIn(MECHANIC)
    await waitFor(() => expect(currentUrl()).toBe('/mechanic'))
  })

  it('등록되지 않은 이메일이면 이유를 보여 주고 머문다', async () => {
    await openPage('/')
    await signIn('nobody@example.com')
    expect(await screen.findByRole('alert')).toHaveTextContent('이메일 또는 비밀번호가 맞지 않습니다.')
    expect(currentUrl()).toBe('/')
    expect(useAuthStore.getState().user).toBeNull()
  })

  it('임시 비밀번호로 들어오면 새 비밀번호를 정해야 들어간다', async () => {
    const sent: unknown[] = []
    const step = (path: string, body: object) =>
      http.post(`/api/auth/${path}`, async ({ request }) => {
        sent.push(await request.json())
        return HttpResponse.json(body)
      })
    const user = { id: 7, name: '현은지', email: ADMIN, role: 'ADMIN', shiftType: null }
    server.use(
      step('login', { next: 'PASSWORD_CHANGE', user: null }),
      step('password/first', { next: 'DONE', user }),
    )
    await openPage('/')
    await signIn(ADMIN)

    await userEvent.type(await screen.findByLabelText('새 비밀번호'), 'test-value')
    expect(useAuthStore.getState().user).toBeNull()
    await click('비밀번호 저장')
    await waitFor(() => expect(currentUrl()).toBe('/admin'))
    expect(sent).toEqual([{ email: ADMIN, password: '' }, { newPassword: 'test-value' }])
  })
})

it('로그아웃하면 첫 화면으로 가고 보호된 화면은 다시 막힌다', async () => {
  await openPage('/mechanic', MECHANIC)
  await click('로그아웃')
  await waitFor(() => expect(currentUrl()).toBe('/'))
  expect(useAuthStore.getState().user).toBeNull()
})

it('쓰는 중에 세션이 끝나면(401) 만료 안내와 함께 첫 화면으로 보내고, 로그인하면 보던 화면으로 돌아간다', async () => {
  server.use(
    http.get('/api/stock', () => HttpResponse.json({ code: 'SESSION_IDLE' }, { status: 401 }), { once: true }),
  )
  await openPage('/admin/stock', ADMIN)
  expect(await screen.findByRole('alert')).toHaveTextContent(
    '로그인 세션이 만료되어 로그아웃되었습니다. 다시 로그인해 주세요.',
  )
  expect(currentUrl()).toBe('/')
  expect(useAuthStore.getState().user).toBeNull()
  await signIn(ADMIN)
  await waitFor(() => expect(currentUrl()).toBe('/admin/stock'))
  expect(useAuthStore.getState().expired).toBeNull()
})

it('로그인하지 않고 주소로 들어오면 안내한 뒤 첫 화면으로 보낸다', async () => {
  await openPage('/admin/stock')
  await click('확인')
  expect(currentUrl()).toBe('/')
})

it('따로 있던 로그인 화면(/login)은 없앴다', async () => {
  await openPage('/login')
  expect(await screen.findByText('페이지를 찾을 수 없습니다')).toBeInTheDocument()
})

it('없는 주소는 안내 화면을 보여 준다', async () => {
  await openPage('/none')
  await userEvent.click(await screen.findByRole('link', { name: '첫 화면으로' }))
  expect(await screen.findByRole('heading', { name: /정비고/ })).toBeInTheDocument()
})
