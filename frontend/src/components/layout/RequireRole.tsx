import type { ReactNode } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { LoginRequiredDialog } from '@/components/domain/LoginRequiredDialog'
import { useAuthStore } from '@/stores/useAuthStore'
import type { Role } from '@/types/domain'

/** 역할이 맞지 않으면 ‘로그인 후 이용해주세요’ 창을 띄움. 실제 권한 검사는 서버가 함 */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const user = useAuthStore((s) => s.user)
  const signedOut = useAuthStore((s) => s.signedOut)
  const location = useLocation()
  const navigate = useNavigate()
  // 로그아웃 직후에는 안내 창 없이 첫 화면으로 보냄
  if (!user && signedOut) return <Navigate to="/" replace />
  if (user?.role !== role) {
    return (
      <LoginRequiredDialog
        open
        onConfirm={() => navigate(`/login?next=${encodeURIComponent(location.pathname)}`, { replace: true })}
        onClose={() => navigate('/', { replace: true })}
      />
    )
  }
  return children
}
