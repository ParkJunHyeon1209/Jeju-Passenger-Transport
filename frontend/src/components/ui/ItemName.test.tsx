import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { ITEM_NAME_MAX } from '@/lib/itemName'
import { ItemName } from './ItemName'

it('·가 없고 기준 글자 수까지면 그대로 보여 준다', () => {
  const name = '가'.repeat(ITEM_NAME_MAX)
  render(<ItemName name={name} />)
  expect(screen.getByText(name)).not.toHaveAttribute('title')
})

it('첫 · 뒤를 말줄임표로 줄이고 전체 품명을 title로 남긴다', () => {
  const name = '에어스프링 일렉시티Ⅱ EV·뉴 E-화이버드 EV·스마트 110 EV'
  render(<ItemName name={name} />)
  expect(screen.getByText('에어스프링 일렉시티Ⅱ EV…')).toHaveAttribute('title', name)
})

it('·가 없어도 기준 글자 수를 넘으면 줄인다', () => {
  const name = '가'.repeat(ITEM_NAME_MAX + 1)
  render(<ItemName name={name} />)
  expect(screen.getByText(`${'가'.repeat(ITEM_NAME_MAX)}…`)).toHaveAttribute('title', name)
})
