import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { setIdleLogoutCheck, setUnauthorizedHandler, type ApiError } from '@/api/client'
import type { User } from '@/types/domain'

interface AuthState {
  user: User | null
  /** 방금 로그아웃함. 보호된 화면이 안내 창 없이 첫 화면으로 보내는 데 씀(저장하지 않음) */
  signedOut: boolean
  /** 쓰는 중에 로그인이 끝난 까닭. 첫 화면의 로그인 카드가 보여 줌(저장하지 않음) */
  expired: string | null
  setUser: (user: User) => void
  /** 스스로 로그아웃 */
  clear: () => void
  /** 서버가 로그인을 끝냄 */
  expire: (reason: string) => void
}

/** 로그인한 사용자. 실제 인증은 서버 세션 쿠키가 하고, 여기는 화면 표시·라우팅용으로만 씀 */
export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      signedOut: false,
      expired: null,
      setUser: (user) => set({ user, signedOut: false, expired: null }),
      clear: () => set({ user: null, signedOut: true, expired: null }),
      expire: (reason) => set({ user: null, signedOut: false, expired: reason }),
    }),
    { name: 'jeju-auth', partialize: (state) => ({ user: state.user }) },
  ),
)

export const SESSION_OVER_MESSAGE = '로그인 세션이 만료되어 로그아웃되었습니다.\n다시 로그인해 주세요.'

/**
 * 세션이 끝나 서버가 401을 주면 화면의 로그인 상태도 지움(보호된 화면이 첫 화면으로 보냄).
 * 계정이 바뀌거나 중지돼 끝난 것은 만료가 아니므로 서버의 안내를 그대로 보여 줌. 여러 요청이 함께 거절되면
 * 그 안내는 그중 하나에만 오므로, 늦게 와도 바꿈
 */
export function endSession(error: ApiError) {
  const { user, expired, expire } = useAuthStore.getState()
  const reason = error.code === 'SESSION_ENDED' ? error.message : null
  if (user) expire(reason ?? SESSION_OVER_MESSAGE)
  else if (expired && reason) expire(reason)
}

setUnauthorizedHandler(endSession)

// 정비원은 현장에서 휴대폰을 켜 두고 쓰므로 자동 로그아웃을 쓰지 않음
setIdleLogoutCheck(() => useAuthStore.getState().user?.role !== 'MECHANIC')
