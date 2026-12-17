import styled from '@emotion/styled'
import { formatNumber } from '@/lib/format'

/** 입고 +n / 출고 −n. 0이면 흐리게(차트와 같은 입고·출고 색) */
const MoveQty = styled.span<{ $in: boolean; $zero: boolean }>`
  font-weight: ${({ $zero }) => ($zero ? 400 : 700)};
  color: ${({ theme, $in, $zero }) => ($zero ? theme.colors.textMuted : $in ? theme.chart.in : theme.chart.out)};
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
