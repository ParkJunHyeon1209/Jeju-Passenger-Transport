import type { ReactNode } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { LoginRequiredDialog } from '@/components/domain/LoginRequiredDialog'
import { useAuthStore } from '@/stores/useAuthStore'
import type { Role } from '@/types/domain'

/** 역할이 맞지 않으면 ‘로그인 후 이용해주세요’ 창을 띄움. 실제 권한 검사는 서버가 함 */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const user = useAuthStore((s) => s.user)
  const signedOut = useAuthStore((s) => s.signedOut)
  const location = useLocation()
  const navigate = useNavigate()
  // 로그아웃 직후에는 안내 창 없이 첫 화면으로 보냄
  if (!user && signedOut) return <Navigate to="/" replace />
  if (!user || !roles.includes(user.role)) {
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

/** 관리팀 화면 안의 서버 관리자 전용 화면. 관리팀이 주소로 들어오면 대시보드로 보냄 */
export function ServerAdminOnly({ children }: { children: ReactNode }) {
  const role = useAuthStore((s) => s.user?.role)
  return role === 'SERVER_ADMIN' ? children : <Navigate to="/admin" replace />
}
