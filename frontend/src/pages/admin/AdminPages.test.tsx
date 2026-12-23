import { ADMIN, button, click, currentUrl, dialog, openPage, SERVER_ADMIN } from '@/test/app'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { settings, vendors } from '@/mocks/data/db'

describe('대시보드', () => {
  it('처리할 일의 수가 검토 목록·마감 현황과 맞는다', async () => {
    await openPage('/admin', ADMIN)
    expect(await screen.findByRole('link', { name: /확인이 필요한 문서.*4 ?건/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /바로 승인할 수 있는 문서.*2 ?건/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /마감하지 않은 근무조.*2 ?건/ })).toBeInTheDocument()
  })

  it('음수 재고를 부족 재고보다 먼저 보여 준다', async () => {
    await openPage('/admin', ADMIN)
    const table = await screen.findByRole('table', { name: '재고 부족·음수 품목' })
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('음수')
  })
})

it('정비원별 현황은 미확인 근무조를 마감률에 반영한다', async () => {
  await openPage('/admin/mechanics', ADMIN)
  const table = within(await screen.findByRole('table', { name: '정비원별 마감 요약' }))
  expect(table.getByRole('row', { name: /김태훈/ })).toHaveTextContent('80%')
  expect(table.getByRole('row', { name: /고동현/ })).toHaveTextContent('100%')
})

describe('DB 관리', () => {
  it('거래처를 추가하면 목록에 나온다', async () => {
    await openPage('/admin/db?tab=vendors', ADMIN)
    await click('거래처 추가')
    const form = await dialog('거래처 추가')
    await userEvent.type(form.getAllByRole('textbox')[0], '새거래처')
    await userEvent.click(form.getByRole('button', { name: /추가|저장/ }))
    expect(await screen.findByRole('row', { name: /새거래처/ })).toBeInTheDocument()
    expect(vendors.at(-1)).toMatchObject({ name: '새거래처' })
  })

  it('차량번호를 고치면 목록에 새 번호로 나온다', async () => {
    await openPage('/admin/db?tab=vehicles', ADMIN)
    const row = await screen.findByRole('row', { name: /제주70자2203/ })
    await userEvent.click(within(row).getByRole('button', { name: '수정' }))
    const form = await dialog('차량 수정')
    const plate = form.getByLabelText('차량번호')
    await userEvent.clear(plate)
    await userEvent.type(plate, '제주70자 9999')
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    expect(await screen.findByRole('row', { name: /제주70자9999/ })).toBeInTheDocument()
    expect(screen.queryByRole('row', { name: /제주70자2203/ })).not.toBeInTheDocument()
  })

  it('검색어는 탭을 옮기면 지워진다', async () => {
    await openPage('/admin/db?tab=vendors', ADMIN)
    await userEvent.type(await screen.findByRole('searchbox', { name: '검색' }), '대성')
    expect(within(await screen.findByRole('table')).getAllByRole('row')).toHaveLength(2)
    await userEvent.click(screen.getByRole('tab', { name: /차량/ }))
    expect(await screen.findByRole('searchbox', { name: '검색' })).toHaveValue('')
  })

  it.each(['탭', '주소'])('관리팀은 %s으로 기존 기록 정리에 들어갈 수 없다', async (how) => {
    await openPage(how === '주소' ? '/admin/db?tab=import' : '/admin/db', ADMIN)
    if (how === '탭') await userEvent.click(await screen.findByRole('tab', { name: '기존 기록 정리' }))
    expect(await screen.findByRole('dialog', { name: '권한 없음' })).toBeInTheDocument()
    await click('확인')
    expect(currentUrl()).toBe('/admin/db')
    expect(screen.queryByText('대장 파일 올리기')).not.toBeInTheDocument()
  })

  it('서버 관리자는 기존 기록 정리를 열 수 있다', async () => {
    await openPage('/admin/db?tab=import', SERVER_ADMIN)
    expect(await screen.findByRole('heading', { name: '대장 파일 올리기' })).toBeInTheDocument()
  })
})

describe('설정', () => {
  it('관리팀에게는 열리지 않는다', async () => {
    await openPage('/admin/settings', ADMIN)
    await waitFor(() => expect(currentUrl()).toBe('/admin'))
    expect(screen.queryByRole('heading', { name: '설정' })).not.toBeInTheDocument()
  })

  it('운영 설정을 고치면 바뀐 값이 보인다', async () => {
    await openPage('/admin/settings?tab=system', SERVER_ADMIN)
    await click('단가 오차 기준(%) 수정')
    const form = await dialog('설정 수정')
    const input = form.getByLabelText('값')
    await userEvent.clear(input)
    await userEvent.type(input, '45')
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    expect(await screen.findByText('설정을 바꿨습니다.')).toBeInTheDocument()
    expect(settings.find((s) => s.key === 'price.tolerance_percent')?.value).toBe('45')
    expect(await screen.findByText('45')).toBeInTheDocument()
  })

  it('임시 비밀번호는 확인 창을 거쳐 발급하고, 닫으면 다시 볼 수 없다', async () => {
    await openPage('/admin/settings', SERVER_ADMIN)
    await click('고동현 임시 비밀번호 발급')
    await userEvent.click((await dialog('임시 비밀번호 발급')).getByRole('button', { name: '발급' }))
    const issued = await dialog('임시 비밀번호')
    expect(issued.getByLabelText('임시 비밀번호')).not.toBeEmptyDOMElement()
    await userEvent.click(issued.getByRole('button', { name: '전달했습니다' }))
    expect(screen.queryByLabelText('임시 비밀번호')).not.toBeInTheDocument()
    expect(await button('고동현 임시 비밀번호 발급')).toBeInTheDocument()
  })
})
