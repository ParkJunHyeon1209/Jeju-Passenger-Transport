import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuthStore } from '@/stores/useAuthStore'
import type { Role } from '@/types/domain'

/** 역할이 맞지 않으면 로그인 화면으로 보냄. 실제 권한 검사는 서버가 함 */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const user = useAuthStore((s) => s.user)
  const signedOut = useAuthStore((s) => s.signedOut)
  const location = useLocation()
  // 로그아웃 직후에는 로그인 화면이 아니라 첫 화면으로 보냄
  if (!user && signedOut) return <Navigate to="/" replace />
  if (user?.role !== role) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />
  }
  return children
}
