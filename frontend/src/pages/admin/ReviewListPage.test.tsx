import { ADMIN, currentUrl, openPage, seedDoc } from '@/test/app'
import { screen, waitFor, within } from '@testing-library/react'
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
  expect(await rows()).toHaveLength(1)
  await filter('출고')
  expect(await screen.findByText('검토할 문서가 없습니다.')).toBeInTheDocument()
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
