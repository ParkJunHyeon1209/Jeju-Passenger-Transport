import { click, currentUrl, MECHANIC, openPage, seedDoc, server } from '@/test/app'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it, vi } from 'vitest'
import { resizeImage } from '@/lib/image'
import { docs } from '@/mocks/data/db'

// jsdom은 사진을 그리지 못해 줄이는 일만 대신함
vi.mock('@/lib/image', () => ({
  resizeImage: vi.fn(async (file: File) => file),
}))

beforeEach(() => {
  URL.createObjectURL = () => 'blob:photo'
  URL.revokeObjectURL = () => {}
})

const takePhoto = async () =>
  fireEvent.change(await screen.findByLabelText(/눌러서 촬영/), {
    target: { files: [new File(['photo'], 'paper.jpg', { type: 'image/jpeg' })] },
  })

it('사진을 찍어야 등록할 수 있고, 등록하면 판독 화면으로 간다', async () => {
  const before = docs.length
  await openPage('/mechanic/register/OUT', MECHANIC)
  expect(await screen.findByRole('button', { name: '출고 등록하기' })).toBeDisabled()
  await takePhoto()
  expect(await screen.findByAltText('출고 등록할 서류 사진')).toBeInTheDocument()
  await click('출고 등록하기')

  expect(await screen.findByText('판독 대기')).toBeInTheDocument()
  expect(docs).toHaveLength(before + 1)
  expect(docs.at(-1)).toMatchObject({ direction: 'OUT', status: 'MECHANIC_PENDING', registeredById: 1 })
  await waitFor(() => expect(currentUrl()).toBe(`/mechanic/documents/${docs.at(-1)!.id}`))
})

it.each([
  ['OUT', 2400],
  ['IN', 1600],
])('%s 사진은 긴 변 %ipx로 줄인다', async (direction, maxSide) => {
  await openPage(`/mechanic/register/${direction}`, MECHANIC)
  await takePhoto()
  expect(await screen.findByText(`긴 변 ${maxSide}px로 줄여서 읽고, 원본도 함께 보관합니다`)).toBeInTheDocument()
  expect(vi.mocked(resizeImage)).toHaveBeenLastCalledWith(expect.any(File), maxSide)
})

it.each([
  ['OUT', '/api/documents/mine', '출고 등록하기'],
  ['IN', '/api/documents/mine', '입고 등록하기'],
  ['IN', '/api/documents/mine/:id/reshoot', '입고 등록하기'],
])('%s %s: 줄인 사진과 원본을 함께 보낸다', async (direction, url, button) => {
  vi.mocked(resizeImage).mockResolvedValueOnce(new Blob(['small'], { type: 'image/jpeg' }))
  let sent: FormData | undefined
  server.use(
    http.post(url, async ({ request }) => {
      sent = await request.formData()
      return HttpResponse.json({ code: 'STOP', message: '여기까지만 확인' }, { status: 400 })
    }),
  )
  const reshoot = url.endsWith('reshoot') ? `?reshoot=${seedDoc('D261210-007').id}` : ''
  await openPage(`/mechanic/register/${direction}${reshoot}`, MECHANIC)
  await takePhoto()
  await click(button)
  expect(await screen.findByText('여기까지만 확인')).toBeInTheDocument()
  expect(await (sent!.get('photo') as File).text()).toBe('small')
  const original = sent!.get('original') as File
  expect(original.name).toBe('paper.jpg')
  expect(await original.text()).toBe('photo')
})

it('다시 찍기로 등록하면 원래 문서에 이어진다', async () => {
  const original = seedDoc('D261210-007')
  await openPage(`/mechanic/register/IN?reshoot=${original.id}`, MECHANIC)
  expect(await screen.findByRole('heading', { name: '입고 등록 · 다시 찍기' })).toBeInTheDocument()
  await takePhoto()
  await click('입고 등록하기')
  await waitFor(() => expect(docs.at(-1)!.reshootOf).toBe(original.id))
  expect(original.status).toBe('MECHANIC_CANCELLED')
})

it('등록에 실패하면 이유를 알리고, 찍은 사진을 그대로 둔다', async () => {
  server.use(
    http.post('/api/documents/mine', () =>
      HttpResponse.json({ code: 'PHOTO_TOO_LARGE', message: '사진이 너무 큽니다.' }, { status: 400 }),
    ),
  )
  await openPage('/mechanic/register/IN', MECHANIC)
  await takePhoto()
  await click('입고 등록하기')
  expect(await screen.findByText('사진이 너무 큽니다.')).toBeInTheDocument()
  expect(currentUrl()).toBe('/mechanic/register/IN')
  expect(screen.getByRole('button', { name: '입고 등록하기' })).toBeEnabled()
})

it('구분이 잘못된 주소는 홈으로 보낸다', async () => {
  await openPage('/mechanic/register/XX', MECHANIC)
  await waitFor(() => expect(currentUrl()).toBe('/mechanic'))
})

it.each([
  ['IN', '거래명세서·거래명세표·영수증을 찍어 올려 주세요.'],
  ['OUT', '정비일지를 찍어 올려 주세요.'],
])('%s 등록 화면은 어떤 서류를 찍을지 알려 준다', async (direction, guide) => {
  await openPage(`/mechanic/register/${direction}`, MECHANIC)
  expect(await screen.findByText(guide)).toBeInTheDocument()
})
