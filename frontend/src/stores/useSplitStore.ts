import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { IN_PANE, sendToOther, STORAGE } from '@/lib/pageWindow'
import { useAuthStore } from '@/stores/useAuthStore'

interface SplitState {
  /** 오른쪽 화면이 보는 주소. null이면 나란히 보지 않음 */
  url: string | null
  /** 왼쪽이 차지하는 비율(0~1) */
  ratio: number
  start: (url: string) => void
  setUrl: (url: string) => void
  setRatio: (ratio: number) => void
  end: () => void
}

/** 너무 좁아 못 쓰게 되지 않도록 양쪽 모두 1/4은 남김 */
const clamp = (ratio: number) => Math.min(0.75, Math.max(0.25, ratio))

/** 나란히 보기 상태. 브라우저 탭마다 따로, 새로고침해도 유지 */
export const useSplitStore = create<SplitState>()(
  persist(
    (set) => ({
      url: null,
      ratio: 0.5,
      start: (url) => {
        // 지난번 오른쪽 화면의 탭이 되살아나지 않게
        sessionStorage.removeItem(STORAGE.paneTabs)
        set({ url })
      },
      setUrl: (url) => set((s) => (s.url === null ? s : { url })),
      setRatio: (ratio) => set({ ratio: clamp(ratio) }),
      end: () => set({ url: null }),
    }),
    {
      name: STORAGE.split,
      storage: createJSONStorage(() => sessionStorage),
      partialize: (s) => ({ url: s.url, ratio: s.ratio }),
    },
  ),
)

useAuthStore.subscribe((now, before) => {
  if (now.user?.id === before.user?.id) return
  if (!IN_PANE) useSplitStore.getState().end()
  else if (!now.user) sendToOther({ type: 'signedOut', reason: now.expired })
})
