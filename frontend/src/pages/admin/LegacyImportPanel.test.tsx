import { click, openPage, SERVER_ADMIN } from '@/test/app'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'

it('품명이 비어 건너뛸 줄을 고치면 그 품명으로도 후보를 만든다', async () => {
  await openPage('/admin/db?tab=import', SERVER_ADMIN)
  const file = new File(['일자,품명,규격\n1/2,시험용 고무,W-1\n1/3,,B-7\n1/4,,\n'], '대장.csv', { type: 'text/csv' })
  await userEvent.upload(await screen.findByLabelText('대장 파일'), file)

  expect(await screen.findByText(/너무 긴 줄이 2개 있습니다/)).toBeInTheDocument()
  expect(screen.queryByLabelText('3번 줄 품명')).not.toBeInTheDocument()
  await click('3번 줄 고치기')
  expect(screen.getByLabelText('3번 줄 품번')).toHaveValue('B-7')
  await userEvent.type(screen.getByLabelText('3번 줄 품명'), '시험용 패드')
  await click('고친 내용 저장')
  expect(screen.getByText(/너무 긴 줄이 1개 있습니다/)).toBeInTheDocument()

  await click('후보 만들기')
  const result = await screen.findByText(/표기 2개를 찾았습니다/)
  expect(result).toHaveTextContent('대장.csv 3줄에서')
  expect(result).toHaveTextContent('너무 긴 줄 1개 건너뜀')
})
