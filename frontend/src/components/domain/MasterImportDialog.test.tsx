import * as db from '@/mocks/data/db'
import { click, dialog, openPage, SERVER_ADMIN } from '@/test/app'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'

async function upload(text: string) {
  await openPage('/admin/db?tab=vehicles', SERVER_ADMIN)
  await click('파일로 가져오기')
  const box = await dialog('차량 파일로 가져오기')
  await userEvent.upload(box.getByLabelText('차량 파일 고르기'), new File([text], '차량.csv', { type: 'text/csv' }))
  return box
}

const pick = async (name: string, option: string) => {
  await userEvent.click(screen.getByRole('combobox', { name }))
  await userEvent.click(await screen.findByRole('option', { name: option }))
}

it('오류 줄을 창에서 고치거나 빼고 다시 확인하면 반영할 수 있다', async () => {
  const type = db.vehicleTypes[0].name
  const box = await upload(
    `차량번호,차종코드,차종,연식,사용\n79아9901,없는차종,,2024,사용\n79아9902,${type},,이천,사용\n79아9902,${type},,2020,사용\n`,
  )
  const year = await box.findByLabelText('3번 줄 연식')
  expect(year).toHaveAttribute('aria-invalid', 'true')
  expect(box.getByRole('button', { name: '고친 내용 확인' })).toBeDisabled()

  await pick('2번 줄 차종코드', `${type} · ${type}`)
  await userEvent.clear(year)
  await userEvent.type(year, '2023')
  await userEvent.click(box.getByRole('button', { name: '4번 줄 빼기' }))
  await userEvent.click(box.getByRole('button', { name: '고친 내용 확인' }))

  // 통과한 줄도 반영 전에는 다시 열어 고칠 수 있음. 고친 뒤에는 다시 확인해야 반영됨
  await box.findByRole('button', { name: '2건 반영' })
  await userEvent.click(box.getByRole('button', { name: '3번 줄 고치기' }))
  await userEvent.clear(box.getByLabelText('3번 줄 연식'))
  await userEvent.type(box.getByLabelText('3번 줄 연식'), '2022')
  expect(box.queryByRole('button', { name: '2건 반영' })).not.toBeInTheDocument()
  await userEvent.click(box.getByRole('button', { name: '고친 내용 확인' }))

  await userEvent.click(await box.findByRole('button', { name: '2건 반영' }))
  await waitFor(() => expect(db.vehicles.find((v) => v.plateNo === '79아9902')?.modelYear).toBe(2022))
  expect(db.vehicles.find((v) => v.plateNo === '79아9901')?.vehicleType).toBe(type)
})

it('열 이름이 양식과 다르면 열을 맞춘 뒤 확인한다', async () => {
  const type = db.vehicleTypes[0].name
  const box = await upload(`번호,차종명,연 식\n79아9905,${type},2021\n`)
  const confirm = await box.findByRole('button', { name: '이 양식으로 확인' })
  expect(confirm).toBeDisabled()
  expect(box.getByRole('combobox', { name: '차종에 넣을 열' })).toHaveTextContent('차종명')

  await pick('차량번호에 넣을 열', '번호')
  await userEvent.click(confirm)
  expect(await box.findByRole('button', { name: '1건 반영' })).toBeEnabled()
})
