import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { useLoginMutation, useLogoutMutation, type LoginResult } from '@/api/queries'
import { toast } from '@/components/ui/Toast'
import { errorMessage } from '@/components/ui/States'
import { useAuthStore } from '@/stores/useAuthStore'
import type { Role, User } from '@/types/domain'

export const HOME_BY_ROLE: Record<Role, string> = { MECHANIC: '/mechanic', ADMIN: '/admin' }

/**
 * 시연용 계정. 백엔드 개발 DB의 가상 계정(backend/src/main/resources/seed/users.csv)과 같은 이메일이고,
 * 목업 서버도 같은 이메일을 씀. 개발 DB는 비밀번호 칸을 비우면 이메일만으로 들어감.
 */
export const DEMO_ACCOUNTS: Record<Role, { email: string; label: string }> = {
  MECHANIC: { email: 'mech.a@example.com', label: '정비원 mech.a(주간)' },
  ADMIN: { email: 'admin.b@example.com', label: '관리팀 admin.b' },
}

export function useSession() {
  const navigate = useNavigate()
  const client = useQueryClient()
  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)
  const clear = useAuthStore((s) => s.clear)
  const login = useLoginMutation()
  const logout = useLogoutMutation()

  /** 로그인 단계가 모두 끝났을 때(next === 'DONE') 부름 */
  const finish = (signed: User, next?: string) => {
    client.clear()
    setUser(signed)
    navigate(next && next.startsWith(HOME_BY_ROLE[signed.role]) ? next : HOME_BY_ROLE[signed.role])
  }

  /**
   * 이메일·비밀번호 로그인. 서버가 다음 단계(비밀번호 변경·인증 앱)를 요구하면 그 결과를 그대로 돌려주고,
   * 화면(LoginPage)이 단계를 이어서 진행함.
   */
  const signIn = async (email: string, password: string, next?: string): Promise<LoginResult> => {
    const result = await login.mutateAsync({ email, password })
    if (result.next === 'DONE' && result.user) finish(result.user, next)
    return result
  }

  /** 첫 화면의 정비팀·관리팀 버튼: 이미 그 역할이면 바로 이동, 아니면 시연 계정으로 로그인 */
  const enterAs = async (role: Role) => {
    if (user?.role === role) {
      navigate(HOME_BY_ROLE[role])
      return
    }
    try {
      const result = await signIn(DEMO_ACCOUNTS[role].email, '')
      if (result.next !== 'DONE') navigate(`/login?next=${HOME_BY_ROLE[role]}`)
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

  return { user, signIn, finish, enterAs, signOut, signingIn: login.isPending }
}
