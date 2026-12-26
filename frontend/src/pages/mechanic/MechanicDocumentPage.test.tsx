import { click, currentUrl, dialog, MECHANIC, openPage, seedDoc, server } from '@/test/app'
import { setNow } from '@/test/clock'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { toMechanicDto } from '@/mocks/dto'

const PENDING = 'D261210-008'
const RETAKE = 'D261210-007'
const open = (docNo: string) => openPage(`/mechanic/documents/${seedDoc(docNo).id}`, MECHANIC)

it('읽은 차량·부품을 보여 주고, 확인하면 관리팀 검토로 넘긴다', async () => {
  await open(PENDING)
  expect(await screen.findByText('제주70자5678')).toBeInTheDocument()
  expect(screen.getByText(/쇼바 뒤/)).toBeInTheDocument()
  expect(screen.getByText('3:00 남음')).toBeInTheDocument()
  await click('확인')
  expect(await screen.findByText('확인했습니다. 관리팀 검토로 넘어갔습니다.')).toBeInTheDocument()
  await waitFor(() => expect(currentUrl()).toBe('/mechanic'))
  expect(seedDoc(PENDING).status).toBe('REVIEW_PENDING')
})

it('취소하면 같은 구분의 촬영 화면으로 간다', async () => {
  await open(PENDING)
  await click('취소 · 다시 찍기')
  const ask = await dialog('이 문서를 취소하고 다시 찍을까요?')
  await userEvent.click(ask.getByRole('button', { name: '취소하고 다시 찍기' }))
  await waitFor(() => expect(currentUrl()).toBe('/mechanic/register/OUT'))
  expect(seedDoc(PENDING).status).toBe('MECHANIC_CANCELLED')
})

it('재판독하면 취소하지 않고 다시 읽고, 끝나면 확인 시간을 새로 잰다', async () => {
  await open(PENDING)
  await click('취소 · 다시 찍기')
  const ask = await dialog('이 문서를 취소하고 다시 찍을까요?')
  await userEvent.click(ask.getByRole('button', { name: '재판독' }))
  expect(await screen.findByText('AI가 사진을 다시 읽고 있습니다.')).toBeInTheDocument()
  await waitFor(() => expect(screen.queryByRole('button', { name: '확인' })).not.toBeInTheDocument())
  expect(screen.queryByText(/남음/)).not.toBeInTheDocument()
  expect(currentUrl()).toBe(`/mechanic/documents/${seedDoc(PENDING).id}`)
  expect(seedDoc(PENDING)).toMatchObject({ status: 'MECHANIC_PENDING', mechanicDeadlineAt: null })

  setNow('2026-12-10T13:32:00+09:00')
  expect(await screen.findByText('3:00 남음')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '확인' })).toBeInTheDocument()
})

it('확인 기한 3분이 지나면 관리팀으로 넘어간 상태로 바뀐다', async () => {
  await open(PENDING)
  await screen.findByText('3:00 남음')
  setNow('2026-12-10T13:33:01+09:00')
  expect(await screen.findByText(/관리팀이 검토하고 있습니다/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '확인' })).not.toBeInTheDocument()
})

it('그사이 다른 곳에서 처리됐으면 이유를 알리고 넘어가지 않는다', async () => {
  await open(PENDING)
  await screen.findByRole('button', { name: '확인' })
  server.use(
    http.post('/api/documents/mine/:id/confirm', () =>
      HttpResponse.json({ code: 'NOT_MECHANIC_PENDING', message: '이미 처리된 문서입니다.' }, { status: 409 }),
    ),
  )
  await click('확인')
  expect(await screen.findByText('이미 처리된 문서입니다.')).toBeInTheDocument()
  expect(currentUrl()).toBe(`/mechanic/documents/${seedDoc(PENDING).id}`)
})

it('재촬영 요구 문서는 확인할 수 없고, 등록을 취소할 수 있다', async () => {
  await open(RETAKE)
  expect(await screen.findByText(/초점을 맞춰/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '확인' })).not.toBeInTheDocument()
  await click('등록 취소')
  const ask = await dialog('이 문서의 등록을 취소할까요?')
  await userEvent.click(ask.getByRole('button', { name: '등록 취소' }))
  await waitFor(() => expect(currentUrl()).toBe('/mechanic'))
  expect(seedDoc(RETAKE).status).toBe('MECHANIC_CANCELLED')
})

it('다른 사람의 문서는 열리지 않는다', async () => {
  await open('D261210-005')
  expect(await screen.findByText(/문서를 찾을 수 없습니다/)).toBeInTheDocument()
})

describe('입고 서류의 거래처', () => {
  const openInbound = async (vendor: { vendorId: number | null; vendorName: string | null }) => {
    const dto = toMechanicDto(seedDoc(PENDING))
    server.use(
      http.get('/api/documents/mine/:id', () =>
        HttpResponse.json({ ...dto, direction: 'IN', rawVendor: '제주새한상사', ...vendor }),
      ),
    )
    await open(PENDING)
    return within(await screen.findByRole('region', { name: '거래처' }))
  }

  it('등록 거래처에 연결됐으면 등록된 이름을 보여 준다', async () => {
    const vendor = await openInbound({ vendorId: 3, vendorName: '새한상사' })
    expect(vendor.getByText('새한상사')).toBeInTheDocument()
    expect(vendor.queryByText('거래처 미확인')).not.toBeInTheDocument()
  })

  it('연결되지 않았으면 서류에 적힌 이름이 있어도 거래처 미확인으로 보여 준다', async () => {
    const vendor = await openInbound({ vendorId: null, vendorName: null })
    expect(vendor.getByText('거래처 미확인')).toBeInTheDocument()
    expect(vendor.getByText('‘제주새한상사’')).toBeInTheDocument()
  })
})

describe('한 장에 차량이 여러 대인 출고 서류', () => {
  const setup = async () => {
    const confirmed: string[] = []
    const cancelled: string[] = []
    const dto = toMechanicDto(seedDoc(PENDING))
    const second = {
      id: dto.id + 1000,
      docNo: 'D261210-009',
      status: 'MECHANIC_PENDING' as const,
      rawPlate: '제주70자1234',
      vehicle: null,
      items: dto.items,
    }
    server.use(
      http.get('/api/documents/mine/:id', () => HttpResponse.json({ ...dto, samePhotoDocs: [second] })),
      http.post('/api/documents/mine/:id/confirm', ({ params }) => {
        confirmed.push(String(params.id))
        return HttpResponse.json(dto)
      }),
      http.post('/api/documents/mine/:id/cancel', ({ params }) => {
        cancelled.push(String(params.id))
        return HttpResponse.json(dto)
      }),
    )
    await open(PENDING)
    await screen.findByText(/차량 2대를 읽었어요/)
    return { confirmed, cancelled, first: String(dto.id), second: String(second.id) }
  }

  it('차량마다 확인하고, 마지막 차량까지 확인해야 서버로 보낸다', async () => {
    const { confirmed, first } = await setup()
    await click('확인')
    expect(await screen.findByText(/남은 차량 1대/)).toBeInTheDocument()
    expect(confirmed).toEqual([])
    await click('확인')
    expect(await screen.findByText(/차량 2대를 확인했습니다/)).toBeInTheDocument()
    expect(confirmed).toEqual([first])
  })

  it('한 대를 확인하고 나머지를 취소하면, 남은 차량만 바로 넘긴다', async () => {
    const { confirmed, cancelled, first, second } = await setup()
    await click('확인')
    await click('이 차량 취소')
    const ask = await dialog(/만 취소할까요/)
    await userEvent.click(ask.getByRole('button', { name: '이 차량 취소' }))
    await waitFor(() => expect(currentUrl()).toBe('/mechanic'))
    expect(cancelled).toEqual([second])
    expect(confirmed).toEqual([first])
  })
})

it('SET로 적힌 줄은 서류의 수량과 낱개 수량을 함께 보여 준다', async () => {
  Object.assign(seedDoc(PENDING).items[0], { quantity: 20, rawUnit: 'SET', unit: 'SET', unitsPerSet: 10 })
  await open(PENDING)
  expect(await screen.findByText('2 SET = 20개')).toBeInTheDocument()
})
