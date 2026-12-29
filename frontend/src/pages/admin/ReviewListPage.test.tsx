import { ADMIN, currentUrl, openPage, seedDoc } from '@/test/app'
import { queryClient } from '@/api/queryClient'
import { docs } from '@/mocks/data/db'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'

const rows = async () => within(await screen.findByRole('table')).getAllByRole('row').slice(1)
const filter = (name: string) =>
  userEvent.click(within(screen.getByRole('group', { name: '구분' })).getByRole('button', { name }))
const openTab = (name: string) =>
  userEvent.click(within(screen.getByRole('tablist', { name: '상태' })).getByRole('tab', { name }))

it('검토 대기 문서와 확인할 것이 남은 문서 수를 보여 준다', async () => {
  await openPage('/admin/review', ADMIN)
  expect(await rows()).toHaveLength(6)
  expect(screen.getByLabelText('검토 대기 내역')).toHaveTextContent('검토 대기 6건·확인 필요 4건·승인 가능 2건')
  expect(within(screen.getByRole('table')).getAllByText('승인 가능')).toHaveLength(2)
  expect(within(screen.getByRole('table')).getAllByText(/^확인 \d+$/)).toHaveLength(4)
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

it('초성으로 찾고, 서버가 한 번에 주는 200건이 넘어도 빠뜨리지 않는다', async () => {
  // 가장 오래된 문서까지 받아야 거래처가 다른 한 건이 나옴
  for (let i = 0; i < 205; i++) docs.push({ ...seedDoc('D261210-005'), id: 980_000 + i, docNo: `D261210-8${100 + i}` })
  docs.push({ ...seedDoc('D261210-005'), id: 989_999, docNo: 'D260101-001', vendorName: '한라상사', registeredAt: '2026-01-01T00:00:00.000Z' })
  await openPage('/admin/review', ADMIN)
  await rows()
  await userEvent.type(screen.getByRole('searchbox', { name: '문서 검색' }), 'ㅎㄹㅅㅅ')
  await waitFor(async () => expect(await rows()).toHaveLength(1))
  expect((await rows())[0]).toHaveTextContent('한라상사')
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

it('상태를 바꾸면 주소에 남고 그 상태의 문서만 나온다', async () => {
  await openPage('/admin/review', ADMIN)
  await rows()
  await openTab('반려')
  expect(currentUrl()).toBe('/admin/review?status=REJECTED')
  expect(await screen.findByText('해당하는 문서가 없습니다.')).toBeInTheDocument()
})

it('상태와 구분을 함께 걸고, 하나를 바꿔도 다른 하나는 그대로다', async () => {
  await openPage('/admin/review', ADMIN)
  await rows()
  await filter('입고')
  expect(currentUrl()).toBe('/admin/review?direction=IN')
  expect(screen.getByLabelText('검토 대기 내역')).toHaveTextContent('검토 대기 4건')
  expect(screen.getByRole('tab', { name: /^검토 대기/ })).toHaveTextContent('검토 대기4')

  await openTab('확정')
  expect(currentUrl()).toBe('/admin/review?status=CONFIRMED&direction=IN')
  const confirmedIn = docs.filter((d) => d.status === 'CONFIRMED' && d.direction === 'IN').length
  await waitFor(async () => expect(await rows()).toHaveLength(Math.min(confirmedIn, 20)))
  for (const row of await rows()) expect(row).toHaveTextContent('입고')

  await filter('전체')
  expect(currentUrl()).toBe('/admin/review?status=CONFIRMED')
})

it('확정·반려·전체에서는 구분과 검색어까지 맞는 문서 건수를 보여 준다', async () => {
  const count = (test: (d: (typeof docs)[number]) => boolean) => docs.filter(test).length
  await openPage('/admin/review?status=CONFIRMED', ADMIN)
  const total = await screen.findByLabelText('문서 건수')
  await waitFor(() => expect(total).toHaveTextContent(`확정 ${count((d) => d.status === 'CONFIRMED')}건`))

  await filter('입고')
  const confirmedIn = docs.filter((d) => d.status === 'CONFIRMED' && d.direction === 'IN')
  await waitFor(() => expect(total).toHaveTextContent(`확정 ${confirmedIn.length}건`))
  await userEvent.type(screen.getByRole('searchbox', { name: '문서 검색' }), confirmedIn[0].docNo)
  await waitFor(() => expect(total).toHaveTextContent('확정 1건'))

  await userEvent.clear(screen.getByRole('searchbox', { name: '문서 검색' }))
  await openTab('반려')
  await waitFor(() => expect(total).toHaveTextContent(`반려 ${count((d) => d.status === 'REJECTED' && d.direction === 'IN')}건`))
})

it('필터 초기화는 상태·구분·검색어를 모두 처음으로 되돌린다', async () => {
  await openPage('/admin/review', ADMIN)
  expect(await rows()).toHaveLength(6)
  const reset = screen.getByRole('button', { name: '필터 초기화' })
  expect(reset).toBeDisabled()

  await openTab('확정')
  expect(reset).toBeEnabled()
  await filter('입고')
  await userEvent.type(screen.getByRole('searchbox', { name: '문서 검색' }), '없는문서')
  expect(await screen.findByText('해당하는 문서가 없습니다.')).toBeInTheDocument()

  await userEvent.click(reset)
  expect(currentUrl()).toBe('/admin/review')
  expect(screen.getByRole('tab', { name: /^검토 대기/ })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('searchbox', { name: '문서 검색' })).toHaveValue('')
  await waitFor(async () => expect(await rows()).toHaveLength(6))
  expect(reset).toBeDisabled()
})

it('확정에서는 상태·검토 열과 정비원 미확인을 숨기고, 판독 실패가 있으면 상태 열을 남긴다', async () => {
  const confirmed = docs.filter((d) => d.status === 'CONFIRMED')
  for (const d of confirmed) Object.assign(d, { readStatus: 'DONE', autoForwarded: true })
  await openPage('/admin/review', ADMIN)
  await rows()
  expect(screen.getByRole('columnheader', { name: '상태' })).toBeInTheDocument()
  expect(screen.getByRole('columnheader', { name: '검토' })).toBeInTheDocument()

  await openTab('확정')
  await waitFor(() => expect(screen.queryByRole('columnheader', { name: '검토' })).not.toBeInTheDocument())
  expect(screen.queryByRole('columnheader', { name: '상태' })).not.toBeInTheDocument()

  for (const d of confirmed) Object.assign(d, { readStatus: 'FAILED' })
  await autoRefresh()
  expect(await screen.findByRole('columnheader', { name: '상태' })).toBeInTheDocument()
  expect(screen.queryByText('정비원 미확인')).not.toBeInTheDocument()
})

it('문서를 보고 검토 목록으로 돌아오면 고른 조건이 그대로다', async () => {
  await openPage('/admin/review?status=CONFIRMED&direction=IN', ADMIN)
  await userEvent.click((await rows())[0])
  await userEvent.click(await screen.findByRole('link', { name: '검토 목록' }))
  expect(currentUrl()).toBe('/admin/review?status=CONFIRMED&direction=IN')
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
