import styled from '@emotion/styled'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { useNoPermissionStore } from '@/stores/useNoPermissionStore'

const Heading = styled.span`
  color: ${({ theme }) => theme.colors.danger};
`

/** 서버 관리자만 쓰는 기능을 다른 사람이 눌렀을 때 띄우는 안내 창 */
export function NoPermissionDialog() {
  const { open, close } = useNoPermissionStore()
  return (
    <Dialog
      open={open}
      title={<Heading>권한 없음</Heading>}
      onClose={close}
      footer={
        <Button variant="primary" onClick={close}>
          확인
        </Button>
      }
    >
      이 기능은 서버 관리자만 이용할 수 있습니다.
    </Dialog>
  )
}
