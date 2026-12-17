import styled from '@emotion/styled'
import type { StatusTone } from '@/styles/theme'
import { Icon, type IconName } from './Icon'

const Wrap = styled.span<{ $tone: StatusTone }>`
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid ${({ theme, $tone }) => theme.status[$tone].border};
  border-radius: 999px;
  background: ${({ theme, $tone }) => theme.status[$tone].bg};
  color: ${({ theme, $tone }) => theme.status[$tone].fg};
  cursor: help;

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }

  /* 툴팁: 마우스를 올리거나 키보드로 고르면 아이콘 아래 오른쪽 끝에 맞춰 보임 */
  [role='tooltip'] {
    position: absolute;
    top: calc(100% + 6px);
    right: -4px;
    z-index: 20;
    width: max-content;
    max-width: 240px;
    padding: 6px 10px;
    border-radius: ${({ theme }) => theme.radius.sm};
    background: ${({ theme }) => theme.colors.text};
    color: #fff;
    font-size: 12px;
    font-weight: 500;
    line-height: 1.4;
    text-align: left;
    white-space: normal;
    pointer-events: none;
    opacity: 0;
    visibility: hidden;
    transition: opacity 0.12s ease-out;
  }

  &:hover [role='tooltip'],
  &:focus-visible [role='tooltip'] {
    opacity: 1;
    visibility: visible;
  }
`

interface StatusIconProps {
  tone: StatusTone
  icon: IconName
  /** 툴팁과 화면낭독기에 쓰는 상태 이름 */
  label: string
}

/** 좁은 칸에 쓰는 상태 표시: 색 원 + 아이콘, 글자는 툴팁으로. 키보드(Tab)로도 툴팁을 볼 수 있음 */
export function StatusIcon({ tone, icon, label }: StatusIconProps) {
  return (
    <Wrap $tone={tone} tabIndex={0} role="img" aria-label={label}>
      <Icon name={icon} size={15} />
      <span role="tooltip" aria-hidden="true">
        {label}
      </span>
    </Wrap>
  )
}
