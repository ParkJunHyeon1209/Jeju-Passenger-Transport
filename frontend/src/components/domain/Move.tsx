import styled from '@emotion/styled'
import { formatNumber } from '@/lib/format'

/** 입고 +n / 출고 −n. 0이면 흐리게. 출고 노랑은 글자로 읽기 어려워 진한 출고색(outStrong)을 씀 */
const MoveQty = styled.span<{ $in: boolean; $zero: boolean }>`
  font-weight: ${({ $zero }) => ($zero ? 400 : 700)};
  color: ${({ theme, $in, $zero }) => ($zero ? theme.colors.textMuted : $in ? theme.chart.in : theme.chart.outStrong)};
`

export function Move({ value, isIn }: { value: number; isIn: boolean }) {
  if (value === 0)
    return (
      <MoveQty $in={isIn} $zero>
        0
      </MoveQty>
    )
  return (
    <MoveQty $in={isIn} $zero={false}>
      {isIn ? '+' : '−'}
      {formatNumber(value)}
    </MoveQty>
  )
}

const Adjusted = styled.span`
  font-weight: 700;
  color: ${({ theme }) => theme.colors.text};
`

/** 재고 조정 수량. 입고·출고와 섞이지 않게 색 없이 부호만 붙임 */
export function AdjustQty({ value }: { value: number }) {
  return (
    <Adjusted>
      {value < 0 ? '−' : '+'}
      {formatNumber(Math.abs(value))}
    </Adjusted>
  )
}
