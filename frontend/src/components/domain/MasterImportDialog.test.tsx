import * as db from '@/mocks/data/db'
import { click, dialog, openPage, server, SERVER_ADMIN } from '@/test/app'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import { workbook } from '@/test/xlsx'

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

/** 부품·차량 창에서 부품종류·차종을 골라 파일을 올림 */
async function uploadCodes(tab: 'parts' | 'vehicles', from: string, label: string, text: string) {
  await openPage(`/admin/db?tab=${tab}`, SERVER_ADMIN)
  await click('파일로 가져오기')
  await userEvent.click((await dialog(`${from} 파일로 가져오기`)).getByRole('button', { name: label }))
  const box = await dialog(`${label} 파일로 가져오기`)
  await userEvent.upload(box.getByLabelText(`${label} 파일 고르기`), new File([text], '목록.csv', { type: 'text/csv' }))
  return box
}

it('부품종류를 파일로 추가한다. 이미 있는 것은 그대로 두고 오류 줄은 창에서 고친다', async () => {
  const [group] = db.partGroups
  const before = db.partKinds.length
  const old = db.partKinds[0]
  const box = await uploadCodes('parts', '부품', '부품종류', `부품종류,부품군\n${old.name},${old.partGroup}\n새 종류A,${group.code}\n새 종류B,없는군\n`)
  await userEvent.click(await box.findByRole('button', { name: '4번 줄 고치기' }))
  // 새로 추가하는 이름이라 등록된 것 중에 고르지 않고 직접 적음
  expect(box.getByRole('textbox', { name: '4번 줄 부품종류' })).toHaveValue('새 종류B')
  await pick('4번 줄 부품군', `${group.code} ${group.name}`)
  await userEvent.click(box.getByRole('button', { name: '고친 내용 저장' }))
  await userEvent.click(await box.findByRole('button', { name: '2건 반영' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(db.partKinds.slice(before)).toMatchObject([
    { name: '새 종류A', partGroup: group.name },
    { name: '새 종류B', partGroup: group.name },
  ])
})

it('차종을 넣다가 멈추면 몇 건 넣었는지 알리고, 다시 누르면 남은 것만 넣는다', async () => {
  const box = await uploadCodes('vehicles', '차량', '차종', '차종 코드,차종 이름,동력원,제조사,구분 (참고)\nZ1,시험차1,디젤,현대,대형\nZ2,시험차2,전기,,\n')
  const apply = await box.findByRole('button', { name: '2건 반영' })
  let calls = 0
  server.use(
    http.post('/api/master/vehicle-types', () => {
      if (++calls < 2) return undefined
      return HttpResponse.json({ code: 'ERROR', message: '서버 오류입니다.' }, { status: 500 })
    }),
  )
  await userEvent.click(apply)
  expect(await screen.findByText(/2건 중 1건을 넣고 멈췄습니다/)).toBeInTheDocument()
  const again = await box.findByRole('button', { name: '1건 반영' })
  server.resetHandlers()
  await userEvent.click(again)
  await waitFor(() => expect(db.vehicleTypes.at(-1)).toMatchObject({ code: 'Z2', powertrain: 'ELECTRIC', maker: null }))
  expect(db.vehicleTypes.at(-2)).toMatchObject({ code: 'Z1', maker: '현대', segment: '대형' })
})

it('부품종류가 없어서 난 오류면 먼저 넣게 안내하고, 넣은 뒤 원래 파일로 돌아가 다시 확인한다', async () => {
  const [group] = db.partGroups
  await openPage('/admin/db?tab=aliases', SERVER_ADMIN)
  await click('파일로 가져오기')
  let box = await dialog('별칭 파일로 가져오기')
  await userEvent.upload(
    box.getByLabelText('별칭 파일 고르기'),
    new File(['별칭,부품종류,고정코드,고정거래처,사용\n새표기1,새 종류A,,,사용\n새표기2,새 종류A,,,사용\n'], '별칭.csv', { type: 'text/csv' }),
  )
  expect(await box.findByText(/아직 등록되지 않은 부품종류가 있습니다/)).toBeInTheDocument()
  expect(box.getByText('부품종류 1개: 새 종류A')).toBeInTheDocument()
  expect(box.queryByText(/반영할 수 없습니다/)).not.toBeInTheDocument()
  expect(box.queryByRole('button', { name: '오류 줄 모두 선택' })).not.toBeInTheDocument()

  await userEvent.click(box.getByRole('button', { name: '부품종류 먼저 넣기' }))
  box = await dialog('부품종류 파일로 가져오기')
  await userEvent.upload(box.getByLabelText('부품종류 파일 고르기'), new File([`부품종류,부품군\n새 종류A,${group.name}\n`], '종류.csv', { type: 'text/csv' }))
  await userEvent.click(await box.findByRole('button', { name: '1건 반영' }))

  box = await dialog('별칭 파일로 가져오기')
  expect(await box.findByRole('button', { name: '2건 반영' })).toBeEnabled()
  expect(box.queryByText(/아직 등록되지 않은/)).not.toBeInTheDocument()
})

it('엑셀에 시트가 여러 개면 읽을 시트를 고르고, 다른 시트로 바꿀 수 있다', async () => {
  const [group] = db.partGroups
  await openPage('/admin/db?tab=parts', SERVER_ADMIN)
  await click('파일로 가져오기')
  await click('부품종류')
  const box = await dialog('부품종류 파일로 가져오기')
  const file = await workbook('목록.xlsx', [
    ['안내', [['순서'], ['1']]],
    ['부품종류', [['부품종류', '부품군'], ['시트 종류A', group.name]]],
  ])
  await userEvent.upload(box.getByLabelText('부품종류 파일 고르기'), file)

  let sheets = await dialog('읽을 시트 고르기')
  expect(sheets.getByRole('button', { name: /^부품종류 1줄/ })).toHaveTextContent('양식과 맞음')
  expect(sheets.getByRole('button', { name: /^안내 1줄/ })).not.toHaveTextContent('양식과 맞음')
  await userEvent.click(sheets.getByRole('button', { name: /^안내/ }))
  expect(await box.findByText(/열 이름이 기본 양식과 다릅니다/)).toBeInTheDocument()

  await userEvent.click(box.getByRole('button', { name: '다른 시트 고르기' }))
  sheets = await dialog('읽을 시트 고르기')
  await userEvent.click(sheets.getByRole('button', { name: /^부품종류/ }))
  expect(await box.findByRole('button', { name: '1건 반영' })).toBeEnabled()
  expect(box.getByText(/‘부품종류’ 시트/)).toBeInTheDocument()

  // 닫으면 보던 미리보기를 그대로 둠
  await userEvent.click(box.getByRole('button', { name: '다른 시트 고르기' }))
  sheets = await dialog('읽을 시트 고르기')
  await userEvent.click(sheets.getByRole('button', { name: '닫기' }))
  expect(box.getByRole('button', { name: '1건 반영' })).toBeEnabled()
})
