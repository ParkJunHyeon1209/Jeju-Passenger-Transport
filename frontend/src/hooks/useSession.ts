import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { useLoginMutation, useLogoutMutation } from '@/api/queries'
import { toast } from '@/components/ui/Toast'
import { errorMessage } from '@/components/ui/States'
import { useAuthStore } from '@/stores/useAuthStore'
import type { Role, User } from '@/types/domain'

export const HOME_BY_ROLE: Record<Role, string> = { MECHANIC: '/mechanic', ADMIN: '/admin' }

/** 시안 시연용 계정(목업 서버에 등록된 가상 이메일) */
export const DEMO_ACCOUNTS: Record<Role, { email: string; label: string }> = {
  MECHANIC: { email: 'donghyun.ko@jejubus.example', label: '정비원 고동현(주간)' },
  ADMIN: { email: 'eunji.hyun@jejubus.example', label: '관리팀 현은지' },
}

export function useSession() {
  const navigate = useNavigate()
  const client = useQueryClient()
  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)
  const clear = useAuthStore((s) => s.clear)
  const login = useLoginMutation()
  const logout = useLogoutMutation()

  const signIn = async (email: string, next?: string) => {
    const signed: User = await login.mutateAsync(email)
    client.clear()
    setUser(signed)
    navigate(next && next.startsWith(HOME_BY_ROLE[signed.role]) ? next : HOME_BY_ROLE[signed.role])
    return signed
  }

  /** 첫 화면의 정비팀·관리팀 버튼: 이미 그 역할이면 바로 이동, 아니면 시연 계정으로 로그인 */
  const enterAs = async (role: Role) => {
    if (user?.role === role) {
      navigate(HOME_BY_ROLE[role])
      return
    }
    try {
      await signIn(DEMO_ACCOUNTS[role].email)
    } catch (error) {
      toast(errorMessage(error), 'danger')
    }
  }

  const signOut = async () => {
    await logout.mutateAsync().catch(() => undefined)
    // 지우면 보호된 화면(RequireRole)이 첫 화면으로 보냄
    clear()
    client.clear()
  }

  return { user, signIn, enterAs, signOut, signingIn: login.isPending }
}
