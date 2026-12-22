import styled from '@emotion/styled'
import { useState, type FormEvent } from 'react'
import { useAdjustStockMutation } from '@/api/queries'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Input, Label, Textarea } from '@/components/ui/Field'
import { errorMessage } from '@/components/ui/States'
import { toast } from '@/components/ui/Toast'
import { formatNumber } from '@/lib/format'
import type { StockItem } from '@/types/domain'
import { AdjustQty } from './Move'

const Form = styled.form`
  display: grid;
  gap: 14px;
  padding-bottom: 8px;
  color: ${({ theme }) => theme.colors.text};
`

const Hint = styled.p`
  margin: 0;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textBody};
`

/** 소수 둘째 자리까지의 0 이상 숫자(서버와 같은 기준) */
const QUANTITY = /^\d+(\.\d{1,2})?$/

/** 재고 수량 수정(서버 관리자만). 숫자를 덮어쓰지 않고 차이만큼 재고 조정 한 줄이 쌓임 */
export function StockAdjustDialog({ stock, onClose }: { stock: StockItem; onClose: () => void }) {
  const adjust = useAdjustStockMutation()
  const [value, setValue] = useState('')
  const [reason, setReason] = useState('')

  const text = value.trim()
  const next = QUANTITY.test(text) ? Number(text) : null
  const diff = next == null ? null : Math.round((next - stock.onHand) * 100) / 100

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (next == null) return toast('수량은 0 이상, 소수 둘째 자리까지 입력해 주세요.', 'danger')
    if (diff === 0) return toast('지금 재고와 같은 수량입니다.', 'danger')
    if (!reason.trim()) return toast('수정하는 사유를 입력해 주세요.', 'danger')
    adjust.mutate(
      { partId: stock.partId, onHand: next, expectedOnHand: stock.onHand, reason: reason.trim() },
      {
        onSuccess: () => {
          toast(`${stock.partName} 재고를 ${formatNumber(next)}${stock.unit}(으)로 수정했습니다.`, 'success')
          onClose()
        },
        onError: (err) => toast(errorMessage(err), 'danger'),
      },
    )
  }

  return (
    <Dialog
      open
      title="재고 수량 수정"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" type="submit" form="stock-adjust" loading={adjust.isPending}>
            저장
          </Button>
        </>
      }
    >
      <Form id="stock-adjust" onSubmit={submit} noValidate>
        <div>
          <b>{stock.partName}</b>
          <Hint className="code">{stock.partCode}</Hint>
        </div>
        <Hint>
          현재고 <b>{formatNumber(stock.onHand)}</b> {stock.unit}
          {diff != null && diff !== 0 && (
            <>
              {' → '}
              <b>{formatNumber(next!)}</b> {stock.unit} (<AdjustQty value={diff} />)
            </>
          )}
        </Hint>
        <Label>
          실제 수량
          <Input
            type="number"
            min={0}
            step="any"
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
          />
        </Label>
        <Label>
          사유
          <Textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="예: 창고 실사 결과 수량이 달라 맞춤"
          />
        </Label>
        <Hint>지금부터의 재고만 바뀌고 지난 재고와 결산은 그대로입니다. 입출고 내역과 수정이력에 남습니다.</Hint>
      </Form>
    </Dialog>
  )
}
