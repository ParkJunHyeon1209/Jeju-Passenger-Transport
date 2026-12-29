import { ADMIN, button, click, dialog, openPage, seedDoc, server } from '@/test/app'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { partByCode, partNumbers, refreshDerived } from '@/mocks/data/db'

/** 승인할 수 있는 입고 · 확인할 줄이 2개인 입고(영수증) · 승인하면 재고가 음수가 되는 출고 */
const READY_IN = 'D261210-005'
const BLOCKED_IN = 'D261210-004'
const READY_OUT = 'D261210-006'
const CONFIRMED = 'D261210-001'

const open = (docNo: string) => openPage(`/admin/review/${seedDoc(docNo).id}`, ADMIN)
const pick = async (line: number, option: RegExp) => {
  await userEvent.click(await screen.findByRole('combobox', { name: `${line}번 줄 연결된 부품` }))
  await userEvent.click(await screen.findByRole('option', { name: option }))
}
const quantity = (line: number) => screen.findByRole('spinbutton', { name: `${line}번 줄 수량` })
const setQuantity = async (line: number, value: string) => {
  await userEvent.clear(await quantity(line))
  await userEvent.type(await quantity(line), value)
}

describe('승인', () => {
  it('입고를 승인하면 재고에 더해지고 더 고칠 수 없다', async () => {
    const before = partByCode('BRK-EA-002')!.onHand
    await open(READY_IN)
    await click('승인')
    const ask = await dialog(`${READY_IN}를 승인할까요?`)
    expect(seedDoc(READY_IN).status).toBe('REVIEW_PENDING')
    await userEvent.click(ask.getByRole('button', { name: '승인' }))
    expect(await screen.findByText(/승인했습니다. 재고에 반영됐습니다/)).toBeInTheDocument()
    expect(partByCode('BRK-EA-002')!.onHand).toBe(before + 2)
    expect(await button('승인 취소')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '저장' })).not.toBeInTheDocument()
  })

  it('출고로 재고가 음수가 되면 한 번 더 확인한 뒤에만 승인한다', async () => {
    await open(READY_OUT)
    await click('승인')
    await userEvent.click((await dialog(/승인할까요/)).getByRole('button', { name: '승인' }))
    const warn = await dialog('승인하면 재고가 음수가 됩니다')
    expect(warn.getByRole('row', { name: /BRK-NA-001/ })).toHaveTextContent('-3 개')
    expect(seedDoc(READY_OUT).status).toBe('REVIEW_PENDING')
    await userEvent.click(warn.getByRole('button', { name: '그래도 승인' }))
    await waitFor(() => expect(seedDoc(READY_OUT).status).toBe('CONFIRMED'))
  })

  it('지금 재고를 확인하지 못하면 출고를 승인하지 않는다', async () => {
    await open(READY_OUT)
    await button('승인')
    await quantity(1)
    server.use(http.get('/api/stock', () => HttpResponse.json({ message: '재고 오류' }, { status: 400 })))
    await click('승인')
    await userEvent.click((await dialog(/승인할까요/)).getByRole('button', { name: '승인' }))
    expect(await screen.findByText(/재고를 확인하지 못해 승인하지 않았습니다/)).toBeInTheDocument()
    expect(seedDoc(READY_OUT).status).toBe('REVIEW_PENDING')
  })

  it('확인할 줄이 남아 있으면 승인할 수 없다', async () => {
    await open(BLOCKED_IN)
    expect(await button('승인')).toBeDisabled()
    expect(screen.getByText('확인이 필요한 줄 2개')).toBeInTheDocument()
  })

  it('다른 사람이 먼저 고친 문서면 알리고 승인하지 않는다', async () => {
    await open(READY_IN)
    await button('승인')
    seedDoc(READY_IN).version++
    await click('승인')
    await userEvent.click((await dialog(/승인할까요/)).getByRole('button', { name: '승인' }))
    expect(await screen.findByText(/다른 사람이 먼저/)).toBeInTheDocument()
    expect(seedDoc(READY_IN).status).toBe('REVIEW_PENDING')
  })
})

describe('반려·승인 취소', () => {
  it('사유를 적어야 반려할 수 있고, 사유가 문서에 남는다', async () => {
    await open(READY_IN)
    await click('반려')
    const ask = await dialog('이 문서를 반려할까요?')
    const submit = ask.getByRole('button', { name: '반려' })
    expect(submit).toBeDisabled()
    await userEvent.type(ask.getByRole('textbox'), '단가가 안 보입니다')
    await userEvent.click(submit)
    await waitFor(() => expect(seedDoc(READY_IN)).toMatchObject({ status: 'REJECTED', rejectReason: '단가가 안 보입니다' }))
  })

  it('승인을 취소하면 재고에서 빠지고 다시 고칠 수 있다', async () => {
    const before = partByCode('FLT-IC-002')!.onHand
    await open(CONFIRMED)
    await click('승인 취소')
    const ask = await dialog('승인을 취소할까요?')
    await userEvent.type(ask.getByRole('textbox'), '수량 착오')
    await userEvent.click(ask.getByRole('button', { name: '승인 취소' }))
    expect(await button('저장')).toBeInTheDocument()
    expect(partByCode('FLT-IC-002')!.onHand).toBe(before - 4)
  })
})

describe('줄 고치기', () => {
  it('후보 선택·AI 추천 승인·수량 입력을 저장하면 승인할 수 있게 된다', async () => {
    await open(BLOCKED_IN)
    await pick(1, /ELC-IC-003/)
    await pick(2, /AI 추천 1순위/)
    await pick(2, /ELC-ALL-001/)
    await setQuantity(2, '10')
    expect(screen.getByText('저장하지 않은 변경 2건')).toBeInTheDocument()
    expect(seedDoc(BLOCKED_IN).items[0].partCode).toBeNull()

    await click('저장')
    const ask = await dialog('변경 2건을 저장할까요?')
    await userEvent.click(ask.getByRole('button', { name: '저장' }))
    expect(await screen.findByText('2건을 저장했습니다.')).toBeInTheDocument()
    expect(seedDoc(BLOCKED_IN).items).toMatchObject([
      { partCode: 'ELC-IC-003', mappingMethod: 'MANAGER_SELECTED' },
      { partCode: 'ELC-ALL-001', mappingMethod: 'AI_APPROVED', quantity: 10 },
    ])
    await waitFor(async () => expect(await button('승인')).toBeEnabled())
  })

  it('부품을 고르는 목록에서 등록된 품번을 보고 품번으로도 찾는다', async () => {
    partNumbers.push(
      { id: 9101, partId: partByCode('ELC-IC-003')!.partId, partNo: '28903-82190', vendorId: null },
      { id: 9102, partId: partByCode('ELC-IC-003')!.partId, partNo: 'HL-77', vendorId: 1 },
    )
    await open(BLOCKED_IN)
    await userEvent.click(await screen.findByRole('combobox', { name: '1번 줄 연결된 부품' }))
    const option = await screen.findByRole('option', { name: /ELC-IC-003.*품번 28903-82190, HL-77 \(.+\)/ })
    expect(option).toBeInTheDocument()
    expect(screen.getAllByRole('option', { name: /등록된 품번 없음/ }).length).toBeGreaterThan(0)

    await userEvent.type(screen.getByRole('combobox', { name: /품번.*검색/ }), '82190')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    expect(screen.getByRole('option')).toHaveTextContent('ELC-IC-003')
  })

  it('저장하지 않은 변경이 있으면 승인을 막고, 초기화하면 되돌린다', async () => {
    await open(READY_IN)
    await setQuantity(1, '5')
    expect(await button('승인')).toBeDisabled()
    // 185,000 × 5 + 52,000 × 2 + 4,200 × 20
    expect(screen.getByText('1,113,000원')).toBeInTheDocument()
    await click('초기화')
    expect(await quantity(1)).toHaveValue(2)
    expect(await button('승인')).toBeEnabled()
  })

  it('부품 아님으로 표시한 줄은 합계와 재고에서 빠진다', async () => {
    await open(READY_IN)
    await click('1번 줄 판단 근거 펼치기')
    expect(screen.getByText(/서류의 품번 ‘54660-EA500’/)).toBeInTheDocument()
    await click(/부품 아님/)
    expect(await screen.findByText('188,000원')).toBeInTheDocument()
    await click('저장')
    await userEvent.click((await dialog(/저장할까요/)).getByRole('button', { name: '저장' }))
    await waitFor(() => expect(seedDoc(READY_IN).items[0].notPart).toBe(true))
  })

  it('줄 삭제는 사유가 필요하고, 저장해야 지워진다', async () => {
    await open(READY_IN)
    await click('3번 줄 판단 근거 펼치기')
    await click('줄 삭제')
    const ask = await dialog('3번 줄을 삭제할까요?')
    expect(ask.getByRole('button', { name: '삭제' })).toBeDisabled()
    await userEvent.type(ask.getByRole('textbox'), '두 번 읽힘')
    await userEvent.click(ask.getByRole('button', { name: '삭제' }))
    expect(await screen.findByText(/삭제 예정 · 사유: 두 번 읽힘/)).toBeInTheDocument()
    expect(seedDoc(READY_IN).items).toHaveLength(3)
    await click('저장')
    await userEvent.click((await dialog(/저장할까요/)).getByRole('button', { name: '저장' }))
    await waitFor(() => expect(seedDoc(READY_IN).items).toHaveLength(2))
  })

  it('차량에 맞지 않는 부품을 고르면 저장하기 전에 경고한다', async () => {
    await open(READY_OUT)
    await click('1번 줄 판단 근거 펼치기')
    await userEvent.type(screen.getByRole('searchbox', { name: '1번 줄 표준코드 직접 찾기' }), 'BRK-EA-001')
    const line = within(screen.getByRole('list', { name: '문서 품목' }))
    await userEvent.click(await line.findByRole('button', { name: /BRK-EA-001/ }))
    await click('저장')
    const ask = await dialog(/저장할까요/)
    expect(ask.getByRole('alert')).toHaveTextContent('맞지 않는 부품입니다')
    expect(ask.getByRole('button', { name: '그래도 저장' })).toBeInTheDocument()
  })
})

describe('단위 고르기', () => {
  /** 1번 줄을 SET당 7개인 부품으로 바꿈(서류에는 단위 없이 1, 330,000원) */
  const makeSetLine = () => {
    const doc = seedDoc(READY_IN)
    Object.assign(doc.items[0], { quantity: 1, unitPrice: 330_000, unitsPerSet: 7, unit: null })
    doc.items.splice(1)
    refreshDerived(doc)
  }
  const save = async () => {
    await click('저장')
    await screen.findByText('1건을 저장했습니다.')
  }

  it('단위를 모르면 승인이 막히고, SET를 골라 저장하면 낱개로 바뀌어 승인할 수 있다', async () => {
    makeSetLine()
    await open(READY_IN)
    expect(await button('승인')).toBeDisabled()
    await click('1번 줄 판단 근거 펼치기')
    expect(screen.getByText(/SET인지 낱개인지 알 수 없어요/)).toBeInTheDocument()
    await click('SET')
    expect(await quantity(1)).toHaveValue(7)
    expect(screen.getByText('1 SET = 7개')).toBeInTheDocument()
    // 47,142.86원 × 7이 아니라 적힌 금액 그대로
    expect(screen.getByText('330,000원')).toBeInTheDocument()
    expect(seedDoc(READY_IN).items[0].unit).toBeNull()

    await save()
    expect(seedDoc(READY_IN).items[0]).toMatchObject({ unit: 'SET', quantity: 7, unitPrice: 47_142.86, amount: 330_000 })
    await waitFor(async () => expect(await button('승인')).toBeEnabled())
  })

  it('수량을 고친 뒤 단위를 고르면 고친 수량을 환산해 저장한다', async () => {
    makeSetLine()
    await open(READY_IN)
    await setQuantity(1, '2')
    await click('1번 줄 판단 근거 펼치기')
    await click('SET')
    expect(await quantity(1)).toHaveValue(14)
    await click('낱개')
    expect(await quantity(1)).toHaveValue(2)
    await click('SET')
    await save()
    expect(seedDoc(READY_IN).items[0]).toMatchObject({ unit: 'SET', quantity: 14, unitPrice: 47_142.86, amount: 660_000 })
  })
})

describe('오일류 단위 고르기', () => {
  /** 1번 줄을 1드럼 200L인 부품으로 바꿈 */
  const makeOilLine = (over: object) => {
    const doc = seedDoc(READY_IN)
    Object.assign(partByCode(doc.items[0].partCode!)!, { containerCapacity: 200, containerUnit: '드럼' })
    Object.assign(doc.items[0], {
      quantity: 1,
      unitPrice: 663_636,
      stockUnit: 'L',
      unitChoices: ['L', 'CONTAINER'],
      containerCapacity: 200,
      ...over,
    })
    doc.items.splice(1)
    refreshDerived(doc)
  }

  it('통·드럼을 고르면 L로 환산해 보여 주고 저장하면 승인할 수 있다', async () => {
    makeOilLine({})
    await open(READY_IN)
    expect(await button('승인')).toBeDisabled()
    await click('1번 줄 판단 근거 펼치기')
    expect(screen.queryByText(/null/)).not.toBeInTheDocument()
    expect(await button('통·드럼')).toHaveAttribute('aria-pressed', 'false')
    await waitFor(async () => expect(await button('통·드럼')).toBeEnabled())
    await click('통·드럼')
    expect(await quantity(1)).toHaveValue(200)
    expect(screen.getByText('1 드럼 = 200L')).toBeInTheDocument()
    expect(screen.getByText('663,636원')).toBeInTheDocument()
    await click('저장')
    await screen.findByText('1건을 저장했습니다.')
    expect(seedDoc(READY_IN).items[0]).toMatchObject({ unit: 'CONTAINER', quantity: 200, unitPrice: 3_318.18, amount: 663_636 })
    await waitFor(async () => expect(await button('승인')).toBeEnabled())
  })

  it('숫자는 맞고 단위만 없는 줄은 L만 골라 저장할 수 있다', async () => {
    makeOilLine({ quantity: 17 })
    await open(READY_IN)
    await click('1번 줄 판단 근거 펼치기')
    await click('L')
    expect(await quantity(1)).toHaveValue(17)
    await click('저장')
    await screen.findByText('1건을 저장했습니다.')
    expect(seedDoc(READY_IN).items[0]).toMatchObject({ unit: 'L', quantity: 17 })
  })
})

describe('사진 크게 보기', () => {
  it('돌려 둔 각도 그대로 크게 보여 준다', async () => {
    await open(READY_IN)
    const panel = within(await screen.findByRole('region', { name: '원본 사진' }))
    await click('사진 돌리기')
    await userEvent.click(panel.getByRole('img'))
    expect((await dialog(/원본 사진/)).getByRole('img').style.transform).toContain('rotate(90deg)')
  })
})
