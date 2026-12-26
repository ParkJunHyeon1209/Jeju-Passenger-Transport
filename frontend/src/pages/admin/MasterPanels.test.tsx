import { ADMIN, click, dialog, go, openPage, seedDoc, SERVER_ADMIN } from '@/test/app'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { aliases, partApplications, partNumbers, parts, synonyms, vehicleTypes } from '@/mocks/data/db'

const pick = async (form: Pick<ReturnType<typeof within>, 'getByRole'>, combo: string, option: string | RegExp) => {
  await userEvent.click(form.getByRole('combobox', { name: combo }))
  await userEvent.click(await screen.findByRole('option', { name: option }))
}

describe('부품 적용 조건(A-13)', () => {
  const openPart = async () => {
    await openPage('/admin/db?tab=parts', ADMIN)
    const row = await screen.findByRole('row', { name: new RegExp(parts[0].partCode) })
    await userEvent.click(within(row).getByRole('button', { name: '수정' }))
    const form = await dialog('부품 수정')
    await form.findByRole('combobox', { name: '적용범위' })
    return form
  }

  it('차종·연식을 정하면 저장되고 변경 이력에 남는다', async () => {
    const form = await openPart()
    await pick(form, '적용범위', '차종+연식')
    await userEvent.click(form.getByRole('checkbox', { name: '일반A' }))
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    expect(await screen.findByText(/적용 연식\(시작 또는 끝\)을 입력해 주세요/)).toBeInTheDocument()
    await userEvent.type(form.getByLabelText('연식 시작'), '2018')
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(partApplications).toEqual([
      {
        partId: parts[0].partId,
        application: { scope: 'TYPE_YEAR', powertrain: null, yearFrom: 2018, yearTo: null, vehicleTypeIds: [1] },
      },
    ])
    await go('/admin/db?tab=history&target=PART')
    expect(await screen.findByText('적용 조건: 공통 → 차종+연식 2018~ 일반A')).toBeInTheDocument()
  })

  it('적용 조건을 건드리지 않으면 보내지 않는다', async () => {
    const form = await openPart()
    await userEvent.clear(form.getByLabelText('안전재고'))
    await userEvent.type(form.getByLabelText('안전재고'), '9')
    await userEvent.click(form.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(parts[0].safetyStock).toBe(9))
    expect(partApplications).toEqual([])
  })
})

it('차종을 고치고 사용 중지하면 차량 추가에서 고를 수 없고, 복구할 수 있다', async () => {
  await openPage('/admin/db?tab=vehicle-types', ADMIN)
  const rowOf = (name: string) => screen.findByRole('row', { name: new RegExp(name) })
  await userEvent.click(within(await rowOf('전기C')).getByRole('button', { name: '수정' }))
  const form = await dialog('차종 수정')
  await userEvent.clear(form.getByLabelText('차종 이름'))
  await userEvent.type(form.getByLabelText('차종 이름'), '새이름버스')
  await userEvent.type(form.getByLabelText('제조사 (선택)'), '현대')
  await userEvent.click(form.getByRole('button', { name: '저장' }))
  await userEvent.click(within(await rowOf('새이름버스')).getByRole('button', { name: '사용 중지' }))
  await userEvent.click((await dialog('차종 사용 중지')).getByRole('button', { name: '사용 중지' }))
  expect(await within(await rowOf('새이름버스')).findByRole('button', { name: '복구' })).toBeInTheDocument()
  expect(vehicleTypes.find((t) => t.name === '새이름버스')).toMatchObject({ maker: '현대', active: false })

  await go('/admin/db?tab=vehicles')
  await click('차량 추가')
  await userEvent.click((await dialog('차량 추가')).getByRole('combobox', { name: '차종' }))
  expect(await screen.findByRole('option', { name: '전기B' })).toBeInTheDocument()
  expect(screen.queryByRole('option', { name: /새이름버스/ })).not.toBeInTheDocument()
})

it('품번을 등록·수정하고 지울 수 있으며, 같은 품번은 거절한다', async () => {
  await openPage('/admin/db?tab=part-numbers', ADMIN)
  await click('품번 등록')
  const form = await dialog('품번 등록')
  await userEvent.type(form.getByLabelText('품번'), '59130-8A700')
  await pick(form, '부품종류', parts[0].partKind)
  await pick(form, '연결할 부품', new RegExp(parts[0].partCode))
  await userEvent.click(form.getByRole('button', { name: '등록' }))
  expect(await screen.findByText(/에 있는 품번입니다/)).toBeInTheDocument()
  await userEvent.type(form.getByLabelText('품번'), '-X')
  await userEvent.click(form.getByRole('button', { name: '등록' }))
  await click('59130-8A700-X 수정')
  const edit = await dialog('품번 수정')
  // 지금 연결된 부품이 골라진 채로 열리고, 다른 줄이 쓰는 품번으로는 못 바꿈
  await waitFor(() => expect(edit.getByRole('combobox', { name: '연결할 부품' })).toHaveTextContent(parts[0].partCode))
  const input = edit.getByLabelText('품번')
  await userEvent.clear(input)
  await userEvent.type(input, '59130-8A700')
  await userEvent.click(edit.getByRole('button', { name: '저장' }))
  await waitFor(() => expect(screen.getAllByText(/에 있는 품번입니다/).length).toBeGreaterThan(0))
  await userEvent.type(input, '-Y')
  await userEvent.click(edit.getByRole('button', { name: '저장' }))
  await waitFor(() => expect(partNumbers.at(-1)).toMatchObject({ partId: parts[0].partId, partNo: '59130-8A700-Y' }))
  await click('59130-8A700-Y 삭제')
  await userEvent.click((await dialog('품번 삭제')).getByRole('button', { name: '삭제' }))
  await waitFor(() => expect(partNumbers).toHaveLength(2))
})

it('표기 묶기 규칙을 추가·수정·삭제할 수 있다', async () => {
  await openPage('/admin/settings?tab=synonyms', SERVER_ADMIN)
  await click('규칙 추가')
  const form = await dialog('규칙 추가')
  await userEvent.type(form.getByLabelText('찾을 글자'), '밧데리')
  await userEvent.type(form.getByLabelText('바꿀 글자'), '배터리')
  await userEvent.click(form.getByRole('button', { name: '추가' }))
  await click('밧데리 수정')
  const edit = await dialog('규칙 수정')
  expect(edit.getByLabelText('순서')).toHaveValue(3)
  await userEvent.clear(edit.getByLabelText('바꿀 글자'))
  await userEvent.click(edit.getByRole('button', { name: '저장' }))
  await waitFor(() => expect(synonyms.at(-1)).toMatchObject({ fromText: '밧데리', toText: '', sortOrder: 3 }))
  await click('밧데리 삭제')
  await userEvent.click((await dialog('규칙 삭제')).getByRole('button', { name: '삭제' }))
  await waitFor(() => expect(synonyms).toHaveLength(2))
})

it('변경 이력을 대상으로 거를 수 있다', async () => {
  await openPage('/admin/db?tab=history', ADMIN)
  expect(await screen.findByRole('row', { name: /김태훈/ })).toHaveTextContent('상태: 중지 → 사용')
  await pick(screen, '대상', '별칭')
  expect(await screen.findByText('최근에 바꾼 기록이 없습니다.')).toBeInTheDocument()
  await pick(screen, '대상', '사용자')
  expect(await screen.findByRole('row', { name: /김태훈/ })).toBeInTheDocument()
})

it('서버 상태는 문제가 있는 항목을 알려 준다', async () => {
  await openPage('/admin/settings?tab=health', SERVER_ADMIN)
  expect(await screen.findByRole('row', { name: /데이터베이스/ })).toHaveTextContent('정상')
  expect(screen.getByRole('row', { name: /판독 모드/ })).toHaveTextContent('시뮬레이션')
  expect(screen.getByRole('row', { name: /AI API 키/ })).toHaveTextContent('비어 있음')
})

it('별칭에 고정 코드를 정한 뒤 코드 다시 정하기로 검토 대기 문서에 반영한다', async () => {
  const doc = seedDoc('D261210-004')
  const item = doc.items.find((i) => !i.partCode && !i.notPart)!
  const part = parts.find((p) => p.partKind === item.partKind) ?? parts[0]
  aliases.push({
    id: 9_999,
    alias: item.rawName,
    partKind: part.partKind,
    fixedCode: part.partCode,
    fixedVendor: null,
    source: 'OPERATION',
    active: true,
  })
  await openPage(`/admin/review/${doc.id}`, ADMIN)
  await click('코드 다시 정하기')
  await userEvent.click((await dialog('품목의 코드를 다시 정할까요?')).getByRole('button', { name: '다시 정하기' }))
  expect(await screen.findByText('품목 1줄의 연결이 바뀌었습니다.')).toBeInTheDocument()
  expect(item.partCode).toBe(part.partCode)
})
