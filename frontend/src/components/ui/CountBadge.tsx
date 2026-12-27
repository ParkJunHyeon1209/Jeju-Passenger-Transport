import styled from '@emotion/styled'
import { css } from '@emotion/react'

type Tone = 'active' | 'tint' | 'alert' | 'warning'

const Pill = styled.span<{ $tone: Tone }>`
  min-width: 20px;
  height: 20px;
  padding: 0 7px;
  border-radius: 999px;
  ${({ theme }) => theme.typography.tag}
  line-height: 20px;
  text-align: center;
  ${({ theme, $tone }) => css`
    background: ${theme.count[$tone].bg};
    color: ${theme.count[$tone].fg};
  `}
  ${({ theme, $tone }) => $tone === 'tint' && `box-shadow: inset 0 0 0 1px ${theme.count.tint.border};`}
`

interface CountBadgeProps {
  count: number
  /**
   * - info: 그냥 개수(재고 전체, 증빙 문서). 고른 탭이면 파랑, 아니면 연한 파랑
   * - alert: 처리할 것이 남은 개수(부족·음수 재고, 검토 대기). 고른 탭이어도 빨강이고, 0이면 info와 같음
   * - warning: alert보다 덜 급한 개수(정비원 화면의 부족 재고). 노랑이고, 0이면 info와 같음
   */
  variant?: 'info' | 'alert' | 'warning'
  /** 지금 고른 탭·칩인지 */
  active?: boolean
}

/** 탭·칩 이름 옆의 숫자 칩 */
export function CountBadge({ count, variant = 'info', active = false }: CountBadgeProps) {
  return <Pill $tone={variant !== 'info' && count > 0 ? variant : active ? 'active' : 'tint'}>{count}</Pill>
}
