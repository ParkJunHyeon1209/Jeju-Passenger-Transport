import styled from '@emotion/styled'
import { Button } from '@/components/ui/Button'
import { Icon } from '@/components/ui/Icon'
import { useIsServerAdmin } from '@/hooks/useIsServerAdmin'
import { toastNoPermission } from '@/lib/noPermission'

interface Props {
  label: string
  onClick: () => void
  disabled?: boolean
}

/** 원래 글자 위에 ‘권한 없음’을 겹쳐 두고 바꿔 보여 줌. 버튼 너비가 변하지 않고, 읽어 주는 이름도 그대로임 */
const BlockedButton = styled(Button)`
  position: relative;

  .denied {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    border-radius: inherit;
    background: ${({ theme }) => theme.status.danger.bg};
    color: ${({ theme }) => theme.status.danger.fg};
    opacity: 0;
    transition: opacity 0.15s;
  }

  &:hover:not(:disabled),
  &:focus-visible {
    border-color: ${({ theme }) => theme.status.danger.border};
    cursor: not-allowed;

    .denied {
      opacity: 1;
    }
  }
`

/** 파일 불러오기 버튼(서버 관리자만). 다른 사람에게는 마우스를 올리면 ‘권한 없음’으로 바뀌고, 누르면 토스트로 안내함 */
export function ImportButton({ label, onClick, disabled }: Props) {
  const allowed = useIsServerAdmin()
  if (allowed) {
    return (
      <Button icon="file" onClick={onClick} disabled={disabled}>
        {label}
      </Button>
    )
  }
  return (
    <BlockedButton icon="file" onClick={toastNoPermission} disabled={disabled} aria-disabled="true">
      {label}
      <span className="denied" aria-hidden="true">
        <Icon name="minusCircle" size={16} />
        권한 없음
      </span>
    </BlockedButton>
  )
}
