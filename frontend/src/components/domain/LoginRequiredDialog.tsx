import styled from '@emotion/styled'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'

// 기본 창(제목 18px·본문 14px)보다 제목을 키우고 본문과 간격을 넓혀 위계를 분명히 함
const Heading = styled.span`
  display: block;
  ${({ theme }) => theme.typography.sectionTitle}
  color: ${({ theme }) => theme.colors.text};
`

const Message = styled.p`
  margin: 10px 0 0;
  ${({ theme }) => theme.typography.bodyLarge}
  color: ${({ theme }) => theme.colors.textBody};
`

interface LoginRequiredDialogProps {
  open: boolean
  /** ‘확인’: 로그인하는 첫 화면으로 보냄 */
  onConfirm: () => void
  /** Esc·바깥 클릭으로 닫을 때 */
  onClose: () => void
}

/** 로그인하지 않은 채 정비팀·관리팀 화면에 들어가려 할 때 띄우는 안내 창 */
export function LoginRequiredDialog({ open, onConfirm, onClose }: LoginRequiredDialogProps) {
  return (
    <Dialog
      open={open}
      title={<Heading>로그인이 필요합니다</Heading>}
      onClose={onClose}
      closeOnBack={false}
      footer={
        <Button variant="primary" onClick={onConfirm}>
          확인
        </Button>
      }
    >
      <Message>로그인 후 이용해주세요.</Message>
    </Dialog>
  )
}
