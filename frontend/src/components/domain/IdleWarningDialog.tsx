import styled from '@emotion/styled'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { useIdleWarning } from '@/hooks/useIdleWarning'

const Left = styled.strong`
  color: ${({ theme }) => theme.status.danger.fg};
  font-variant-numeric: tabular-nums;
`

const timeText = (seconds: number) => {
  const minutes = Math.floor(seconds / 60)
  return `${minutes > 0 ? `${minutes}분 ` : ''}${seconds % 60}초`
}

/** 관리팀이 오래 쓰지 않아 곧 로그아웃될 때 띄우는 경고 창. 닫으면 계속 쓰는 것으로 봄 */
export function IdleWarningDialog({ onSignOut }: { onSignOut: () => void }) {
  const { left, extend } = useIdleWarning()
  const [extending, setExtending] = useState(false)
  const keep = async () => {
    setExtending(true)
    await extend()
    setExtending(false)
  }

  return (
    <Dialog
      open={left !== null}
      title="곧 자동으로 로그아웃됩니다"
      onClose={keep}
      closeOnBack={false}
      footer={
        <>
          <Button variant="ghost" onClick={onSignOut}>
            로그아웃
          </Button>
          <Button variant="primary" loading={extending} onClick={keep}>
            계속 사용
          </Button>
        </>
      }
    >
      오랫동안 사용하지 않아 <Left>{timeText(left ?? 0)}</Left> 뒤에 로그아웃됩니다. 저장하지 않은 내용은 사라집니다.
    </Dialog>
  )
}
