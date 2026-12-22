import styled from '@emotion/styled'
import { useHandOverServerAdminMutation, useIssueTemporaryPasswordMutation, useUnlockUserMutation } from '@/api/queries'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { errorMessage } from '@/components/ui/States'
import { toast } from '@/components/ui/Toast'
import { useSession } from '@/hooks/useSession'
import { formatDateTime } from '@/lib/format'
import type { UserAccount } from '@/types/domain'

const Password = styled.output`
  display: block;
  margin: 12px 0;
  padding: 14px 16px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.colors.surface};
  color: ${({ theme }) => theme.colors.text};
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 22px;
  font-weight: 700;
  text-align: center;
  user-select: all;
`

interface AccountDialogProps {
  user: UserAccount
  onClose: () => void
}

const showError = (error: unknown) => toast(errorMessage(error), 'danger')

/** 잠긴 계정 풀기 */
export function UnlockDialog({ user, onClose }: AccountDialogProps) {
  const unlock = useUnlockUserMutation()
  return (
    <ConfirmDialog
      open
      title="잠금 해제"
      confirmLabel="잠금 해제"
      loading={unlock.isPending}
      onClose={onClose}
      onConfirm={() =>
        unlock.mutate(user.id, {
          onSuccess: () => {
            toast(`${user.name} 님의 잠금을 풀었습니다.`, 'success')
            onClose()
          },
          onError: showError,
        })
      }
    >
      <p>
        <b>{user.name}</b> 님 본인이 요청했는지 확인한 뒤 풀어 주세요. 비밀번호는 그대로이고, 잊어버렸다면 임시
        비밀번호를 발급하면 잠금도 함께 풀립니다.
      </p>
    </ConfirmDialog>
  )
}

/** 임시 비밀번호 발급. 발급된 값은 이 창에서 한 번만 보임 */
export function TemporaryPasswordDialog({ user, onClose }: AccountDialogProps) {
  const issue = useIssueTemporaryPasswordMutation()

  if (issue.data) {
    return (
      <Dialog
        open
        title="임시 비밀번호"
        onClose={onClose}
        footer={
          <Button variant="primary" onClick={onClose}>
            전달했습니다
          </Button>
        }
      >
        <p>
          <b>{user.name}</b> 님에게 직접 알려 주세요. 창을 닫으면 다시 볼 수 없습니다.
        </p>
        <Password aria-label="임시 비밀번호">{issue.data.temporaryPassword}</Password>
        <p>{formatDateTime(issue.data.expiresAt)}까지 쓸 수 있고, 로그인하면 새 비밀번호를 정하게 됩니다.</p>
      </Dialog>
    )
  }
  return (
    <ConfirmDialog
      open
      title="임시 비밀번호 발급"
      confirmLabel="발급"
      loading={issue.isPending}
      onClose={onClose}
      onConfirm={() => issue.mutate(user.id, { onError: showError })}
    >
      <p>
        <b>{user.name}</b> 님의 임시 비밀번호를 새로 만듭니다.
        {user.passwordSet && ' 지금 비밀번호는 바로 쓸 수 없게 됩니다.'}
        {user.locked && ' 잠금도 함께 풀립니다.'}
      </p>
    </ConfirmDialog>
  )
}

/** 서버 관리자 넘기기. 서버 관리자는 1명이라 넘기면 자기는 관리팀이 되고 바로 로그아웃됨 */
export function HandOverDialog({ user, onClose }: AccountDialogProps) {
  const handOver = useHandOverServerAdminMutation()
  const { signOut } = useSession()
  return (
    <ConfirmDialog
      open
      title="서버 관리자 넘기기"
      confirmLabel="넘기기"
      confirmVariant="danger"
      loading={handOver.isPending}
      onClose={onClose}
      onConfirm={() =>
        handOver.mutate(user, {
          onSuccess: () => {
            toast(`${user.name} 님이 서버 관리자가 되었습니다. 다시 로그인해 주세요.`, 'success')
            void signOut()
          },
          onError: showError,
        })
      }
    >
      <p>
        <b>{user.name}</b> 님을 서버 관리자로 정합니다. 서버 관리자는 1명이라 나는 관리팀으로 바뀌고, 설정과 재고 수량
        수정을 쓸 수 없게 됩니다. 되돌리려면 {user.name} 님이 다시 넘겨 줘야 합니다.
      </p>
      <p>두 사람 모두 로그아웃되어 다시 로그인해야 합니다.</p>
    </ConfirmDialog>
  )
}
