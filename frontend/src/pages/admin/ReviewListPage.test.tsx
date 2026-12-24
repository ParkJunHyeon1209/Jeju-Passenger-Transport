import { ADMIN, currentUrl, openPage, seedDoc } from '@/test/app'
import { queryClient } from '@/api/queryClient'
import { docs } from '@/mocks/data/db'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'

const rows = async () => within(await screen.findByRole('table')).getAllByRole('row').slice(1)
const filter = async (name: string) =>
  userEvent.click(within(screen.getByRole('group', { name: '구분' })).getByRole('button', { name }))

it('검토 대기 문서와 확인할 것이 남은 문서 수를 보여 준다', async () => {
  await openPage('/admin/review', ADMIN)
  expect(await rows()).toHaveLength(6)
  expect(screen.getByLabelText('검토 대기 내역')).toHaveTextContent('검토 대기 6건·확인 필요 4건·승인 가능 2건')
})

it('구분과 검색어로 함께 좁힌다', async () => {
  await openPage('/admin/review', ADMIN)
  await rows()
  await filter('입고')
  expect(await rows()).toHaveLength(4)
  await userEvent.type(screen.getByRole('searchbox', { name: '문서 검색' }), '대성유압')
  await waitFor(async () => expect(await rows()).toHaveLength(1))
  await filter('출고')
  expect(await screen.findByText('검토할 문서가 없습니다.')).toBeInTheDocument()
})

it('20건이 넘으면 나눠 보여 주고, 구분을 바꾸면 첫 쪽으로 돌아간다', async () => {
  for (let i = 0; i < 20; i++) docs.push({ ...seedDoc('D261210-005'), id: 990_000 + i, docNo: `D261210-9${10 + i}` })
  await openPage('/admin/review', ADMIN)
  expect(await rows()).toHaveLength(20)
  await userEvent.click(screen.getByRole('button', { name: '2페이지' }))
  await waitFor(async () => expect(await rows()).toHaveLength(6))
  expect(screen.getByText('26건 중 21–26')).toBeInTheDocument()
  await filter('입고')
  expect(await screen.findByText(/건 중 1–20$/)).toBeInTheDocument()
})

it('상태 탭을 바꾸면 주소에 남고 그 상태의 문서만 나온다', async () => {
  await openPage('/admin/review', ADMIN)
  await userEvent.click(await screen.findByRole('tab', { name: '반려' }))
  expect(currentUrl()).toBe('/admin/review?status=REJECTED')
  expect(await screen.findByText('해당하는 문서가 없습니다.')).toBeInTheDocument()
})

it('줄을 누르면 그 문서를 연다', async () => {
  await openPage('/admin/review', ADMIN)
  await userEvent.click(await screen.findByRole('row', { name: /D261210-005/ }))
  await waitFor(() => expect(currentUrl()).toBe(`/admin/review/${seedDoc('D261210-005').id}`))
  expect(await screen.findByRole('heading', { name: /입고 거래명세서/ })).toBeInTheDocument()
})

const addDoc = () => docs.push({ ...seedDoc('D261210-005'), id: 999_001, docNo: 'D261210-999' })
const newDocToast = () => screen.queryAllByText('새 문서 1건이 들어왔습니다.')
/** 15초를 기다리는 대신 자동 갱신과 같은 재조회를 직접 일으킴 */
const autoRefresh = () => act(() => queryClient.refetchQueries())

it('자동 갱신 때 새 문서가 목록에 바로 나오고 토스트로 한 번만 알린다', async () => {
  await openPage('/admin/review', ADMIN)
  expect(await rows()).toHaveLength(6)
  await autoRefresh()
  expect(newDocToast()).toHaveLength(0)

  addDoc()
  await autoRefresh()
  expect(await screen.findByRole('row', { name: /D261210-999/ })).toBeInTheDocument()
  expect(await rows()).toHaveLength(7)
  expect(newDocToast()).toHaveLength(1)

  await autoRefresh()
  expect(newDocToast()).toHaveLength(1)
})

it('새로고침을 눌러도 새 문서가 목록에 나오고 토스트로 알린다', async () => {
  await openPage('/admin/review', ADMIN)
  expect(await rows()).toHaveLength(6)
  addDoc()
  await userEvent.click(screen.getByRole('button', { name: '새로고침' }))
  expect(await screen.findByRole('row', { name: /D261210-999/ })).toBeInTheDocument()
  expect(await rows()).toHaveLength(7)
  expect(newDocToast()).toHaveLength(1)
})
