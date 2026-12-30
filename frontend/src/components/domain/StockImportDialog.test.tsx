import * as db from '@/mocks/data/db'
import { click, dialog, openPage, SERVER_ADMIN } from '@/test/app'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'

async function upload(text: string) {
  await openPage('/admin/stock', SERVER_ADMIN)
  await waitFor(async () => expect(await screen.findByRole('button', { name: '재고 불러오기' })).toBeEnabled())
  await click('재고 불러오기')
  const box = await dialog('재고 불러오기')
  await userEvent.upload(box.getByLabelText('재고 파일 고르기'), new File([text], '재고.csv', { type: 'text/csv' }))
  return box
}

const retype = async (field: HTMLElement, text: string) => {
  await userEvent.clear(field)
  await userEvent.type(field, text)
}

it('오류 줄을 고쳐 다시 확인하면 조정할 수 있고, 적어 둔 사유는 남는다', async () => {
  const [a, b] = db.parts
  const box = await upload(
    `표준코드,현재고,사유\n${a.partCode},${a.onHand + 3},\n${b.partCode},열개,실사\n없는코드,1,실사\n`,
  )
  await box.findByRole('button', { name: '3번 줄 고치기' })
  expect(box.queryByLabelText('3번 줄 수량')).not.toBeInTheDocument()

  await userEvent.click(box.getByRole('tab', { name: /차이 있음/ }))
  await userEvent.type(box.getByLabelText(`${a.partName} 사유`), '창고 확인')
  await userEvent.click(box.getByRole('tab', { name: /오류/ }))
  await userEvent.click(box.getByRole('checkbox', { name: '4번 줄 선택' }))
  await userEvent.click(box.getByRole('button', { name: '선택한 줄 빼기' }))
  await waitFor(() => expect(box.queryByText('없는코드')).not.toBeInTheDocument())
  await userEvent.click(box.getByRole('button', { name: '3번 줄 고치기' }))
  await retype(box.getByLabelText('3번 줄 수량'), String(b.onHand + 1))
  await userEvent.click(box.getByRole('button', { name: '고친 내용 저장' }))

  expect(await box.findByLabelText(`${a.partName} 사유`)).toHaveValue('창고 확인')
  expect(box.getByLabelText(`${b.partName} 사유`)).toHaveValue('실사')

  // 통과한 줄을 다시 열면, 저장하기 전에는 조정할 수 없음
  await userEvent.click(box.getByRole('button', { name: '3번 줄 고치기' }))
  expect(box.getByRole('button', { name: '2건 조정' })).toBeDisabled()
  await retype(box.getByLabelText('3번 줄 수량'), String(b.onHand + 2))
  await userEvent.click(box.getByRole('button', { name: '고친 내용 저장' }))
  await waitFor(() => expect(box.getByRole('button', { name: '2건 조정' })).toBeEnabled())

  const want = b.onHand + 2
  await userEvent.click(await box.findByRole('button', { name: '2건 조정' }))
  await waitFor(() => expect(db.parts.find((p) => p.partCode === b.partCode)?.onHand).toBe(want))
})

it('열 이름이 양식과 다르면 열을 맞춘 뒤 확인한다', async () => {
  const [a] = db.parts
  const box = await upload(`코드,실사 수량\n${a.partCode},${a.onHand + 1}\n`)
  const confirm = await box.findByRole('button', { name: '이 양식으로 확인' })
  expect(confirm).toBeDisabled()
  expect(box.getByRole('cell', { name: '표준코드 필수' })).toBeInTheDocument()
  expect(box.getByRole('cell', { name: '수량 필수' })).toBeInTheDocument()
  expect(box.getByRole('cell', { name: '사유' })).toBeInTheDocument()
  for (const [name, option] of [
    ['표준코드에 넣을 열', '코드'],
    ['수량에 넣을 열', '실사 수량'],
  ]) {
    await userEvent.click(screen.getByRole('combobox', { name }))
    await userEvent.click(await screen.findByRole('option', { name: option }))
  }
  await userEvent.click(confirm)
  expect(await box.findByRole('button', { name: '1건 조정' })).toBeEnabled()
})
