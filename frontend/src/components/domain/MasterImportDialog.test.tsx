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

it('오류 줄을 맨 위에 모으고, 골라서 빼거나 하나씩 고치면 반영할 수 있다', async () => {
  const type = db.vehicleTypes[0].name
  const box = await upload(
    `차량번호,차종코드,차종,연식,사용\n79아9900,${type},,2021,사용\n79아9901,없는차종,,2024,사용\n79아9902,${type},,이천,사용\n79아9902,${type},,2020,사용\n`,
  )
  const lines = () => box.getAllByRole('checkbox', { name: /번 줄 선택/ }).map((c) => parseInt(c.getAttribute('aria-label')!))
  await box.findByRole('button', { name: '3번 줄 고치기' })
  expect(lines()).toEqual([3, 4, 5, 2])
  // 고치기를 누르기 전에는 칸이 없음
  expect(box.queryByLabelText('3번 줄 연식')).not.toBeInTheDocument()

  // 골라서 바로 빼기, 되돌리기, 다시 빼기
  await userEvent.click(box.getByRole('checkbox', { name: '5번 줄 선택' }))
  await userEvent.click(box.getByRole('button', { name: '선택한 줄 빼기' }))
  await userEvent.click(await box.findByRole('button', { name: '뺀 줄 되돌리기' }))
  await userEvent.click(await box.findByRole('checkbox', { name: '5번 줄 선택' }))
  await userEvent.click(box.getByRole('button', { name: '선택한 줄 빼기' }))
  await waitFor(() => expect(lines()).toEqual([3, 4, 2]))

  await userEvent.click(box.getByRole('button', { name: '3번 줄 고치기' }))
  expect(box.getByRole('button', { name: '4번 줄 고치기' })).toBeDisabled()
  await pick('3번 줄 차종코드', db.vehicleTypes[0].code)
  expect(screen.getByRole('combobox', { name: '3번 줄 차종' })).toHaveTextContent(type)
  await userEvent.click(box.getByRole('button', { name: '고친 내용 저장' }))
  await waitFor(() => expect(box.queryByLabelText('3번 줄 연식')).not.toBeInTheDocument())

  // 고쳐도 오류가 남으면 창이 그대로 열려 있음
  await userEvent.click(box.getByRole('button', { name: '4번 줄 고치기' }))
  const year = box.getByLabelText('4번 줄 연식')
  expect(year).toHaveAttribute('aria-invalid', 'true')
  expect(year).toHaveFocus()
  await userEvent.clear(year)
  await userEvent.type(year, '삼천{Enter}')
  expect((await box.findAllByText(/삼천/)).length).toBeGreaterThan(0)
  await userEvent.clear(box.getByLabelText('4번 줄 연식'))
  await userEvent.type(box.getByLabelText('4번 줄 연식'), '2022{Enter}')

  const apply = await box.findByRole('button', { name: '3건 반영' })
  await waitFor(() => expect(apply).toBeEnabled())
  await userEvent.click(apply)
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

it('차종코드 칸은 코드만, 차종 칸은 이름만 보이고 서로 채운다', async () => {
  const [a, b] = db.vehicleTypes
  const box = await upload(`차량번호,차종코드,차종,연식,사용\n79아9906,${a.code},,이천,사용\n`)
  await userEvent.click(await box.findByRole('button', { name: '2번 줄 고치기' }))
  // 파일에 코드만 적었어도 이름이 함께 보임
  const code = screen.getByRole('combobox', { name: '2번 줄 차종코드' })
  const name = screen.getByRole('combobox', { name: '2번 줄 차종' })
  await waitFor(() => expect(name).toHaveTextContent(a.name))
  expect(code.textContent).toBe(a.code)

  await pick('2번 줄 차종', b.name)
  expect(code.textContent).toBe(b.code)
})
