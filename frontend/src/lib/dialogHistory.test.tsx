import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode, useState } from 'react'
import { createBrowserRouter, RouterProvider, useNavigate, useSearchParams } from 'react-router'
import { ThemeProvider } from '@emotion/react'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { Dialog } from '@/components/ui/Dialog'
import { theme } from '@/styles/theme'
import { connectDialogHistory } from './dialogHistory'

function ListPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [first, setFirst] = useState(false)
  const [second, setSecond] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <>
      <p>목록 {params.get('q')}</p>
      <button onClick={() => setFirst(true)}>열기</button>
      <Dialog open={first} title="첫 창" onClose={() => !busy && setFirst(false)}>
        <button onClick={() => setFirst(false)}>닫기</button>
        <button onClick={() => setSecond(true)}>하나 더</button>
        <button onClick={() => setBusy(true)}>저장 중</button>
        <button onClick={() => setParams({ q: '필터' })}>검색</button>
        <button
          onClick={() => {
            setFirst(false)
            setSecond(true)
          }}
        >
          바꾸기
        </button>
        <button
          onClick={() => {
            setFirst(false)
            navigate('/detail')
          }}
        >
          저장하고 이동
        </button>
        <button onClick={() => navigate('/detail', { replace: true })}>대신 이동</button>
      </Dialog>
      <Dialog open={second} title="둘째 창" onClose={() => setSecond(false)}>
        내용
      </Dialog>
    </>
  )
}

const router = createBrowserRouter([
  { path: '/', element: <p>처음</p> },
  { path: '/list', element: <ListPage /> },
  { path: '/detail', element: <p>상세</p> },
])
connectDialogHistory(router)

/** 기록을 옮기고 popstate와 그 뒤처리까지 기다림 */
const settle = () => act(() => new Promise((r) => setTimeout(r, 60)))
const back = async () => {
  window.history.back()
  await settle()
}
const forward = async () => {
  window.history.forward()
  await settle()
}
const click = async (name: string) => {
  await userEvent.click(screen.getByRole('button', { name }))
  await settle()
}
const titles = () => screen.queryAllByRole('dialog').map((d) => d.querySelector('h2')!.textContent)

beforeEach(async () => {
  await router.navigate('/')
  await router.navigate('/list')
  render(
    <StrictMode>
      <ThemeProvider theme={theme}>
        <RouterProvider router={router} />
      </ThemeProvider>
    </StrictMode>,
  )
})
afterEach(settle)

test('뒤로 가면 창만 닫히고, 한 번 더 가면 이전 화면으로 간다', async () => {
  await click('열기')
  expect(titles()).toEqual(['첫 창'])
  await back()
  expect(titles()).toEqual([])
  expect(screen.getByText('목록')).toBeInTheDocument()
  await back()
  expect(screen.getByText('처음')).toBeInTheDocument()
})

test.each(['닫기 버튼', 'Esc'])('%s로 닫으면 뒤로 가기 한 번에 이전 화면으로 간다', async (how) => {
  await click('열기')
  if (how === 'Esc') {
    await userEvent.keyboard('{Escape}')
    await settle()
  } else await click('닫기')
  expect(titles()).toEqual([])
  await back()
  expect(screen.getByText('처음')).toBeInTheDocument()
})

test('겹친 창은 위에서부터 하나씩 닫힌다', async () => {
  await click('열기')
  await click('하나 더')
  await back()
  expect(titles()).toEqual(['첫 창'])
  await back()
  expect(titles()).toEqual([])
  expect(screen.getByText('목록')).toBeInTheDocument()
})

test('창이 다른 창으로 바뀌어도 기록은 하나만 쓴다', async () => {
  await click('열기')
  await click('바꾸기')
  expect(titles()).toEqual(['둘째 창'])
  await back()
  expect(titles()).toEqual([])
  await back()
  expect(screen.getByText('처음')).toBeInTheDocument()
})

test('창에서 다른 화면으로 가도 뒤로 가기에 빈 단계가 남지 않는다', async () => {
  await click('열기')
  await click('저장하고 이동')
  expect(screen.getByText('상세')).toBeInTheDocument()
  await back()
  expect(screen.getByText('목록')).toBeInTheDocument()
  expect(titles()).toEqual([])
  await back()
  expect(screen.getByText('처음')).toBeInTheDocument()
})

test('창에서 화면을 바꿔치기하면 바뀐 화면만 기록에 남는다', async () => {
  await click('열기')
  await click('대신 이동')
  expect(screen.getByText('상세')).toBeInTheDocument()
  await forward()
  expect(screen.getByText('상세')).toBeInTheDocument()
  expect(window.location.pathname).toBe('/detail')
  await back()
  expect(screen.getByText('처음')).toBeInTheDocument()
})

test('창을 띄운 채 검색 조건이 바뀌어도 뒤로 가면 창부터 닫힌다', async () => {
  await click('열기')
  await click('검색')
  expect(titles()).toEqual(['첫 창'])
  await back()
  expect(titles()).toEqual([])
  expect(screen.getByText('목록 필터')).toBeInTheDocument()
})

test('닫힌 창의 기록으로 앞으로 가도 화면이 그대로이고 뒤로 가기도 그대로다', async () => {
  await click('열기')
  await back()
  await forward()
  expect(titles()).toEqual([])
  await back()
  expect(screen.getByText('처음')).toBeInTheDocument()
})

test('닫을 수 없는 창은 뒤로 가도 남고 화면을 떠나지 않는다', async () => {
  await click('열기')
  await click('저장 중')
  await back()
  await back()
  expect(titles()).toEqual(['첫 창'])
  expect(screen.getByText('목록')).toBeInTheDocument()
})
