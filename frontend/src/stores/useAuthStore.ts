import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { setUnauthorizedHandler } from '@/api/client'
import type { User } from '@/types/domain'

interface AuthState {
  user: User | null
  /** 방금 로그아웃함. 보호된 화면이 로그인 화면 대신 첫 화면으로 보내는 데 씀(저장하지 않음) */
  signedOut: boolean
  setUser: (user: User) => void
  clear: () => void
}

/** 로그인한 사용자. 실제 인증은 서버 세션 쿠키가 하고, 여기는 화면 표시·라우팅용으로만 씀 */
export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      signedOut: false,
      setUser: (user) => set({ user, signedOut: false }),
      clear: () => set({ user: null, signedOut: true }),
    }),
    { name: 'jeju-auth', partialize: (state) => ({ user: state.user }) },
  ),
)

// 세션이 끝나 서버가 401을 주면 화면의 로그인 상태도 지움(보호된 화면이 첫 화면으로 보냄)
setUnauthorizedHandler(() => {
  if (useAuthStore.getState().user) useAuthStore.getState().clear()
})
