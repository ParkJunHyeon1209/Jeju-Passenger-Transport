import { useEffect, type ReactNode } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { LoginRequiredDialog } from '@/components/domain/LoginRequiredDialog'
import { HOME_BY_ROLE } from '@/hooks/useSession'
import { toastWrongTeam } from '@/lib/noPermission'
import { useAuthStore } from '@/stores/useAuthStore'
import type { Role } from '@/types/domain'

/**
 * 로그인하지 않았으면 ‘로그인 후 이용해주세요’ 창을 띄우고, 다른 팀 화면이면 자기 첫 화면으로 보냄.
 * 실제 권한 검사는 서버가 함
 */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const user = useAuthStore((s) => s.user)
  const signedOut = useAuthStore((s) => s.signedOut)
  const expired = useAuthStore((s) => s.expired)
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  // 로그인은 첫 화면에서 함. 로그인하면 보던 주소로 돌아오게 같이 넘김
  const state = { next: pathname + search }
  if (user) return roles.includes(user.role) ? children : <WrongTeam roles={roles} home={HOME_BY_ROLE[user.role]} />
  // 로그아웃 직후에는 안내 창 없이 첫 화면으로 보냄
  if (signedOut) return <Navigate to="/" replace />
  // 쓰는 중에 로그인이 끝났으면 바로 첫 화면으로. 까닭은 로그인 카드가 보여 줌
  if (expired) return <Navigate to="/" state={state} replace />
  return (
    <LoginRequiredDialog
      open
      onConfirm={() => navigate('/', { replace: true, state })}
      onClose={() => navigate('/', { replace: true })}
    />
  )
}

function WrongTeam({ roles, home }: { roles: Role[]; home: string }) {
  const team = roles.includes('MECHANIC') ? '정비팀' : '관리팀'
  useEffect(() => toastWrongTeam(team), [team])
  return <Navigate to={home} replace />
}

/** 관리팀 화면 안의 서버 관리자 전용 화면. 관리팀이 주소로 들어오면 대시보드로 보냄 */
export function ServerAdminOnly({ children }: { children: ReactNode }) {
  const role = useAuthStore((s) => s.user?.role)
  return role === 'SERVER_ADMIN' ? children : <Navigate to="/admin" replace />
}
