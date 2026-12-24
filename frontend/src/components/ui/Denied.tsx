import { css, type Theme } from '@emotion/react'
import { Icon } from '@/components/ui/Icon'

/** 권한이 없는 버튼·메뉴. 마우스를 올리거나 키보드로 고르면 원래 글자 위에 빨간 ‘권한 없음’(DeniedLabel)을 겹쳐 보여 줌 */
export const deniedStyle = ({ theme }: { theme: Theme }) => css`
  position: relative;

  .denied {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    border-radius: inherit;
    background: ${theme.status.danger.bg};
    color: ${theme.status.danger.fg};
    opacity: 0;
    transition: opacity 0.15s;
  }

  &:hover:not(:disabled),
  &:focus-visible {
    border-color: ${theme.status.danger.border};
    cursor: not-allowed;

    .denied {
      opacity: 1;
    }
  }
`

/** 겹쳐 두므로 너비가 변하지 않고, 읽어 주는 이름도 원래 그대로임 */
export function DeniedLabel() {
  return (
    <span className="denied" aria-hidden="true">
      <Icon name="minusCircle" size={16} />
      권한 없음
    </span>
  )
}
