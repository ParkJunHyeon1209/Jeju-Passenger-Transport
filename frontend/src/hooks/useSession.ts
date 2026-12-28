import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { useLoginMutation, useLogoutMutation, type LoginResult } from '@/api/queries'
import { useAuthStore } from '@/stores/useAuthStore'
import type { Role, User } from '@/types/domain'

export const HOME_BY_ROLE: Record<Role, string> = { MECHANIC: '/mechanic', ADMIN: '/admin', SERVER_ADMIN: '/admin' }

/**
 * 시연용 계정. 백엔드 개발 DB의 가상 계정(backend/src/main/resources/seed/users.csv)과 같은 이메일이고,
 * 목업 서버도 같은 이메일을 씀. 개발 DB는 비밀번호 칸을 비우면 이메일만으로 들어감.
 */
export const DEMO_ACCOUNTS: Record<Role, { email: string; label: string }> = {
  MECHANIC: { email: 'mech.a@example.com', label: '정비원 mech.a(주간)' },
  ADMIN: { email: 'admin.b@example.com', label: '관리팀 admin.b' },
  SERVER_ADMIN: { email: 'admin.a@example.com', label: '서버 관리자 admin.a' },
}

/** 로그인 뒤에 갈 주소. 보던 화면(next)이 자기 역할의 것이면 그리로, 아니면 역할의 첫 화면으로 */
export const pageAfterLogin = (role: Role, next?: string) => (next?.startsWith(HOME_BY_ROLE[role]) ? next : HOME_BY_ROLE[role])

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
    navigate(pageAfterLogin(signed.role, next))
  }

  /**
   * 이메일·비밀번호 로그인. 서버가 다음 단계(비밀번호 변경)를 요구하면 그 결과를 그대로 돌려주고,
   * 로그인 카드(LoginCard)가 단계를 이어서 진행함.
   */
  const signIn = async (email: string, password: string, next?: string): Promise<LoginResult> => {
    const result = await login.mutateAsync({ email, password })
    if (result.next === 'DONE' && result.user) finish(result.user, next)
    return result
  }

  const signOut = async () => {
    await logout.mutateAsync().catch(() => undefined)
    // 지우면 보호된 화면(RequireRole)이 첫 화면으로 보냄
    clear()
    client.clear()
  }

  return { user, signIn, finish, signOut, signingIn: login.isPending }
}
