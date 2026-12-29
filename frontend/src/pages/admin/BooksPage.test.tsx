import { ADMIN, button, click, currentUrl, openPage } from '@/test/app'
import * as db from '@/mocks/data/db'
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

it('정비일지의 재고 없음을 누르면 그 부품의 입출고 내역이 열린다', async () => {
  // 재고를 음수로 낮춰 재고 없이 나간 출고가 생기게 함
  for (const p of db.parts) p.onHand = -100
  await openPage('/admin/books?tab=daily&day=all', ADMIN)
  const [link] = await screen.findAllByRole('link', { name: /재고 없음/ })
  await userEvent.click(link)
  await waitFor(() => expect(currentUrl()).toMatch(/^\/admin\/stock\/\d+\?from=2026-12-01$/))
  await screen.findByText('기간별 내역')
  expect(within(screen.getByRole('main')).getByRole('link', { name: '일자별 정비일지' })).toHaveAttribute('href', '/admin/books?tab=daily&day=all')
})

it('차량별 정비일지는 차량을 골라야 인쇄할 수 있다', async () => {
  await openPage('/admin/books?tab=vehicle', ADMIN)
  await screen.findByText(/목록에서 차량을 고르면/)
  expect(await button('인쇄')).toBeDisabled()
  await userEvent.click(await button(/제주70자1234/))
  await waitFor(async () => expect(await button('인쇄')).toBeEnabled())
  expect(new URLSearchParams(currentUrl().split('?')[1]).get('vehicle')).toBe('제주70자1234')
})

it('증빙 문서는 문서 검토처럼 구분·검색으로 거르고, 줄을 누르면 문서가 열린다', async () => {
  await openPage('/admin/books?tab=documents', ADMIN)
  await click('입고')
  const table = await screen.findByRole('table', { name: /증빙 문서/ })
  await waitFor(() => expect(within(table).queryByText('출고')).not.toBeInTheDocument())
  // 머리줄 + 19건 + 합계
  expect(within(table).getAllByRole('row')).toHaveLength(21)
  expect(screen.getByLabelText('문서 건수')).toHaveTextContent('입고 19건')

  await userEvent.type(screen.getByRole('searchbox', { name: '증빙 문서 검색' }), '없는문서')
  expect(await screen.findByText('해당하는 문서가 없습니다.')).toBeInTheDocument()
  await userEvent.clear(screen.getByRole('searchbox', { name: '증빙 문서 검색' }))

  await userEvent.click(within(await screen.findByRole('table', { name: /증빙 문서/ })).getAllByRole('row')[1])
  await waitFor(() => expect(currentUrl()).toMatch(/^\/admin\/review\/\d+$/))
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

  const lines = async () => (await file!.blob.text()).trimEnd().split('\r\n')

  it('월 결산은 화면의 합계와 두 표만 받는다', async () => {
    await openPage('/admin/books', ADMIN)
    await screen.findByRole('table', { name: '거래처별 입고 금액' })
    expect(screen.getByRole('columnheader', { name: '기간 시작 재고' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: '기간 끝 재고' })).toBeInTheDocument()
    await click('내보내기')
    expect(file!.name).toBe('월결산_2026-12-01_2026-12-31.csv')
    const csv = await lines()
    expect(csv).toContain('표준코드별 입출고')
    expect(csv).toContain('품명,표준코드,기간 시작 재고,입고,출고,기간 끝 재고,입고 금액(원)')
    // 거래처 4곳이 맨 아래에 있음
    expect(csv.length - csv.indexOf('거래처,문서,금액(원)') - 1).toBe(4)
  })

  it('입출고 대장은 고른 보기와 상관없이 모든 열을 받고, 맞는 줄이 없으면 받을 수 없다', async () => {
    await openPage('/admin/books?tab=ledger', ADMIN)
    await screen.findByRole('table', { name: /입출고 대장/ })
    await click('금액')
    await click('내보내기')
    expect(file!.name).toBe('입출고대장_2026-12-01_2026-12-31.csv')
    expect((await lines())[0]).toMatch(/재고량,적힌 단가.*재고액\(원\),차량번호,사용일자,입고 문서,출고 문서$/)
    await userEvent.type(screen.getByRole('searchbox', { name: '대장 찾기' }), '없는품목')
    expect(await button('내보내기')).toBeDisabled()
  })

  it('일자별 정비일지는 고른 하루만 받는다', async () => {
    await openPage('/admin/books?tab=daily', ADMIN)
    await userEvent.click(await button(/12월 9일 \(수\)/))
    await click('내보내기')
    expect(file!.name).toBe('정비일지_2026-12-09.csv')
    expect((await lines())[0]).toContain('2026년 12월 9일 수요일')
  })

  it("일자별 정비일지에서 '전체'를 고르면 기간 안 모든 날을 받는다", async () => {
    await openPage('/admin/books?tab=daily', ADMIN)
    await click(/^전체 ?\d+일$/)
    expect(new URLSearchParams(currentUrl().split('?')[1]).get('day')).toBe('all')
    // 화면은 20줄씩 나눠 보여 주지만 파일에는 모든 날이 들어감
    expect(await screen.findByRole('navigation', { name: '페이지' })).toBeInTheDocument()
    await click('내보내기')
    expect(file!.name).toBe('정비일지_2026-12-01_2026-12-31.csv')
    const csv = await lines()
    expect(csv.some((l) => l.startsWith('2026-12-09,'))).toBe(true)
    expect(csv.some((l) => l.startsWith('2026-12-10,'))).toBe(true)
  })

  it('차량별 정비일지는 차량을 골라야 받을 수 있다', async () => {
    await openPage('/admin/books?tab=vehicle', ADMIN)
    await screen.findByText(/목록에서 차량을 고르면/)
    expect(await button('내보내기')).toBeDisabled()
    await userEvent.click(await button(/제주70자1234/))
    await waitFor(async () => expect(await button('내보내기')).toBeEnabled())
    await click('내보내기')
    expect(file!.name).toBe('차량별정비일지_제주70자1234_2026-12-01_2026-12-31.csv')
  })

  it('증빙 문서는 고른 구분만 받는다', async () => {
    await openPage('/admin/books?tab=documents', ADMIN)
    await click('입고')
    await click('내보내기')
    expect(file!.name).toBe('증빙문서_입고_2026-12-01_2026-12-31.csv')
    const csv = await lines()
    // 머리줄 + 19건 + 합계
    expect(csv).toHaveLength(21)
    expect(csv.some((l) => l.includes(',출고,'))).toBe(false)
  })
})

describe('인쇄', () => {
  /** 인쇄 창이 열린 순간의 제목(PDF 파일 이름)과 인쇄 양식의 글 */
  let printed: { title: string; text: string } | null
  beforeEach(() => {
    printed = null
    window.print = () => {
      const report = document.querySelector('.ledger-report, .journal-report, .documents-report')
      printed = { title: document.title, text: report?.textContent ?? '' }
    }
  })
  const print = async () => {
    await click('인쇄')
    await waitFor(() => expect(printed).not.toBeNull())
    return printed!
  }

  it('입출고 대장은 고른 보기와 상관없이 수량·금액·사용처가 모두 나온다', async () => {
    await openPage('/admin/books?tab=ledger', ADMIN)
    await screen.findByRole('table', { name: /입출고 대장/ })
    await click('사용처')
    const { title, text } = await print()
    expect(title).toBe('입출고대장_2026-12-01_2026-12-31')
    for (const label of ['재고량', '재고액', '사용일자']) expect(text).toContain(label)
    expect(text.split('출고량')).toHaveLength(2)
  })

  it('일자별 정비일지는 고른 하루만 나온다', async () => {
    await openPage('/admin/books?tab=daily', ADMIN)
    await userEvent.click(await button(/12월 9일 \(수\)/))
    const { title, text } = await print()
    expect(title).toBe('정비일지_2026-12-09')
    expect(text).toContain('12월 9일')
    expect(text).not.toContain('12월 10일')
  })

  it("일자별 정비일지 '전체'는 하루 한 장씩 나온다", async () => {
    await openPage('/admin/books?tab=daily&day=all', ADMIN)
    // 화면은 20줄씩 나눠 보여 주지만 인쇄는 모든 날
    const days = parseInt((await button(/^전체 ?\d+일$/)).textContent!.replace('전체', ''))
    const { title, text } = await print()
    expect(title).toBe('정비일지_2026-12-01_2026-12-31')
    expect(days).toBeGreaterThan(1)
    expect(text.split('자동차 정비일지')).toHaveLength(days + 1)
  })

  it('증빙 문서는 찾은 문서만 나오고, 없으면 인쇄할 수 없다', async () => {
    await openPage('/admin/books?tab=documents', ADMIN)
    await click('입고')
    const { text } = await print()
    expect(text).toContain('승인 문서 19건 · 입고')
    expect(text).toContain('찾은 결과 합계')
    await userEvent.type(screen.getByRole('searchbox', { name: '증빙 문서 검색' }), '없는문서')
    expect(await button('인쇄')).toBeDisabled()
  })
})

it('고른 기간은 장부의 다른 하위 메뉴와 위쪽 탭으로 옮겨도 그대로다', async () => {
  const menu = async (name: string) =>
    userEvent.click(within(await screen.findByRole('list', { name: '장부 목록' })).getByRole('link', { name }))
  await openPage('/admin/books?tab=ledger', ADMIN)
  await click('이전 달')
  expect(currentUrl()).toBe('/admin/books?tab=ledger&month=2026-11')

  // 아직 열지 않은 화면
  await menu('증빙 문서')
  expect(currentUrl()).toBe('/admin/books?tab=documents&month=2026-11')

  // 직접 지정한 기간을 이미 열어 둔 화면으로
  await click('기간 직접 지정')
  await menu('입출고 대장')
  expect(currentUrl()).toBe('/admin/books?tab=ledger&month=2026-11&from=2026-11-01&to=2026-11-30')

  // 이번 달로 되돌리면 위쪽 탭의 화면도 이번 달
  await click('월 단위로 보기')
  await click('이번 달')
  const opened = within(screen.getByRole('navigation', { name: '열린 화면' }))
  await userEvent.click(opened.getByRole('link', { name: '증빙 문서' }))
  expect(currentUrl()).toBe('/admin/books?tab=documents')
})

it('옛 결산 주소는 장부로 넘기고 탭 값을 지킨다', async () => {
  await openPage('/admin/settlement?tab=documents', ADMIN)
  await waitFor(() => expect(currentUrl()).toBe('/admin/books?tab=documents'))
})
