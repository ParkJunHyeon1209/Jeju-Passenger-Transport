import { ApiError } from '@/api/client'
import {
  useDeleteUserMutation,
  useHandOverServerAdminMutation,
  useSetUserActiveMutation,
  useUnlockUserMutation,
} from '@/api/queries'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { errorMessage } from '@/components/ui/States'
import { toast } from '@/components/ui/Toast'
import { useSession } from '@/hooks/useSession'
import type { UserAccount } from '@/types/domain'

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
        <b>{user.name}</b> 님 본인이 요청했는지 확인한 뒤 풀어 주세요. 비밀번호는 그대로이고, 잊어버렸다면 수정에서
        새 비밀번호를 정하면 잠금도 함께 풀립니다.
      </p>
    </ConfirmDialog>
  )
}

/** 사용자 삭제. 기록이 있어 지울 수 없는 사람이면 같은 창에서 사용 중지로 바꿔 물음 */
export function DeleteUserDialog({ user, onClose }: AccountDialogProps) {
  const remove = useDeleteUserMutation()
  const setActive = useSetUserActiveMutation()
  const hasRecords = remove.error instanceof ApiError && remove.error.code === 'USER_HAS_RECORDS'

  if (hasRecords) {
    return (
      <ConfirmDialog
        open
        title="삭제할 수 없습니다"
        confirmLabel={user.active ? '사용 중지' : '확인'}
        confirmVariant={user.active ? 'danger' : 'primary'}
        loading={setActive.isPending}
        onClose={onClose}
        onConfirm={() => {
          if (!user.active) return onClose()
          setActive.mutate(
            { id: user.id, active: false },
            {
              onSuccess: () => {
                toast(`${user.name} 님을 사용 중지했습니다.`, 'success')
                onClose()
              },
              onError: showError,
            },
          )
        }}
      >
        <p>
          <b>{user.name}</b> 님은 로그인했거나 등록한 기록이 있어 지울 수 없습니다. 지우면 누가 한 일인지 알 수 없게
          됩니다.
        </p>
        <p>
          {user.active
            ? '대신 사용 중지하면 바로 로그아웃되고 다시 로그인할 수 없습니다. 언제든 다시 쓰게 할 수 있습니다.'
            : '이미 사용 중지되어 로그인할 수 없는 계정입니다.'}
        </p>
      </ConfirmDialog>
    )
  }
  return (
    <ConfirmDialog
      open
      title="사용자 삭제"
      confirmLabel="삭제"
      confirmVariant="danger"
      loading={remove.isPending}
      onClose={onClose}
      onConfirm={() =>
        remove.mutate(user.id, {
          onSuccess: () => {
            toast(`${user.name} 님을 삭제했습니다.`, 'success')
            onClose()
          },
          onError: (error) => {
            if (!(error instanceof ApiError && error.code === 'USER_HAS_RECORDS')) showError(error)
          },
        })
      }
    >
      <p>
        <b>{user.name}</b>({user.email}) 님의 계정을 지웁니다. 되돌릴 수 없습니다.
      </p>
    </ConfirmDialog>
  )
}

/** 사용 중지한 사람 다시 쓰기 */
export function ReactivateDialog({ user, onClose }: AccountDialogProps) {
  const setActive = useSetUserActiveMutation()
  return (
    <ConfirmDialog
      open
      title="다시 사용"
      confirmLabel="다시 사용"
      loading={setActive.isPending}
      onClose={onClose}
      onConfirm={() =>
        setActive.mutate(
          { id: user.id, active: true },
          {
            onSuccess: () => {
              toast(`${user.name} 님이 다시 로그인할 수 있습니다.`, 'success')
              onClose()
            },
            onError: showError,
          },
        )
      }
    >
      <p>
        <b>{user.name}</b> 님이 예전 이메일과 비밀번호로 다시 로그인할 수 있게 합니다.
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
