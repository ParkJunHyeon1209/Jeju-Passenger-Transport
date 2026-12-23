import { ADMIN, button, click, currentUrl, openPage } from '@/test/app'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

describe('월 결산', () => {
  it('승인 문서로만 계산하고, 빠진 문서가 있으면 알린다', async () => {
    await openPage('/admin/books', ADMIN)
    const table = await screen.findByRole('table', { name: '거래처별 입고 금액' })
    expect(within(table).getAllByRole('row')).toHaveLength(5)
    expect(screen.getByText('미승인 3건은 장부에 빠져 있습니다.')).toBeInTheDocument()
  })

  it('이전 달로 가면 주소와 제목이 바뀌고, 이번 달보다 뒤로는 갈 수 없다', async () => {
    await openPage('/admin/books', ADMIN)
    expect(await button('다음 달')).toBeDisabled()
    await click('이전 달')
    expect(currentUrl()).toBe('/admin/books?month=2026-11')
    expect(await screen.findByText('2026년 11월')).toBeInTheDocument()
    expect(await button('다음 달')).toBeEnabled()
  })
})

it('일자별 정비일지는 고른 날의 차량을 보여 준다', async () => {
  await openPage('/admin/books?tab=daily', ADMIN)
  expect(await screen.findByText('2026년 12월 10일 목요일')).toBeInTheDocument()
  await userEvent.click(await button(/12월 9일 \(수\)/))
  expect(await screen.findByText('2026년 12월 9일 수요일')).toBeInTheDocument()
})

it('차량별 정비일지는 차량을 골라야 인쇄할 수 있다', async () => {
  await openPage('/admin/books?tab=vehicle', ADMIN)
  await screen.findByText(/목록에서 차량을 고르면/)
  expect(await button('인쇄')).toBeDisabled()
  await userEvent.click(await button(/제주70자1234/))
  await waitFor(async () => expect(await button('인쇄')).toBeEnabled())
  expect(new URLSearchParams(currentUrl().split('?')[1]).get('vehicle')).toBe('제주70자1234')
})

it('증빙 문서는 구분으로 나눠 본다', async () => {
  await openPage('/admin/books?tab=documents', ADMIN)
  await click(/^입고 ?19$/)
  const table = await screen.findByRole('table', { name: /증빙 문서/ })
  await waitFor(() => expect(within(table).queryByText('출고')).not.toBeInTheDocument())
  expect(within(table).getAllByRole('link')).toHaveLength(19)
})

describe('내려받기', () => {
  let file: { name: string; blob: Blob } | null
  beforeEach(() => {
    file = null
    let blob: Blob
    URL.createObjectURL = (b) => {
      blob = b as Blob
      return 'blob:csv'
    }
    URL.revokeObjectURL = () => {}
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      file = { name: this.download, blob }
    })
  })

  it('입출고 대장을 화면에서 계산한 그대로 CSV로 받는다', async () => {
    await openPage('/admin/books?tab=ledger', ADMIN)
    await screen.findByRole('table', { name: /입출고 대장/ })
    await click('엑셀')
    expect(await screen.findByText('2026년 12월 입출고 대장을 내려받았습니다.')).toBeInTheDocument()
    expect(file!.name).toBe('입출고대장_2026-12-01_2026-12-31.csv')
    expect(file!.blob.size).toBeGreaterThan(1000)
  })
})

it('옛 결산 주소는 장부로 넘기고 탭 값을 지킨다', async () => {
  await openPage('/admin/settlement?tab=documents', ADMIN)
  await waitFor(() => expect(currentUrl()).toBe('/admin/books?tab=documents'))
})
