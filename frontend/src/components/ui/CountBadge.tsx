import styled from '@emotion/styled'
import { css } from '@emotion/react'

type Tone = 'active' | 'tint' | 'alert' | 'alertTint' | 'warning' | 'warningTint'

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
  ${({ theme, $tone }) => {
    const color = theme.count[$tone]
    return 'border' in color && `box-shadow: inset 0 0 0 1px ${color.border};`
  }}
`

interface CountBadgeProps {
  count: number
  /**
   * 고른 탭이면 색을 채우고, 아니면 같은 계열의 연한 색
   * - info: 그냥 개수(재고 전체, 증빙 문서). 파랑
   * - alert: 처리할 것이 남은 개수(부족·음수 재고, 검토 대기). 빨강이고, 0이면 info와 같음
   * - warning: alert보다 덜 급한 개수(정비원 화면의 부족 재고). 노랑이고, 0이면 info와 같음
   */
  variant?: 'info' | 'alert' | 'warning'
  /** 지금 고른 탭·칩인지 */
  active?: boolean
}

/** 탭·칩 이름 옆의 숫자 칩 */
export function CountBadge({ count, variant = 'info', active = false }: CountBadgeProps) {
  const tone: Tone =
    variant === 'info' || count === 0 ? (active ? 'active' : 'tint') : active ? variant : `${variant}Tint`
  return <Pill $tone={tone}>{count}</Pill>
}
