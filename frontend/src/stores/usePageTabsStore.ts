import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { withShared } from '@/lib/adminMenu'
import { STORAGE } from '@/lib/pageWindow'
import { useAuthStore } from '@/stores/useAuthStore'

export interface PageTab {
  /** lib/adminMenu의 PageInfo.key */
  key: string
  group: string
  title: string
  /** 그 탭에서 마지막으로 보던 주소(기간·검색 포함). 탭을 다시 누르면 여기로 감 */
  url: string
  /** 화면을 열 때 넘긴 값(돌아갈 곳 등). 새로고침 뒤 다시 열 때도 그대로 넘김 */
  state?: unknown
}

/** 늘 맨 앞에 두고 닫지 않는 탭. 나란히 보기의 오른쪽에는 두지 않음 */
export const DASHBOARD_TAB: PageTab = { key: '/admin', group: '/admin', title: '대시보드', url: '/admin' }

interface PageTabsState {
  tabs: PageTab[]
  /** 저장하지 않은 내용이 있는 탭. 새로고침하면 그 내용도 사라지므로 저장하지 않음 */
  dirty: Record<string, boolean>
  /** 없으면 맨 뒤에 열고, 있으면 마지막 주소만 바꿈. 메뉴의 공통 조건(장부의 기간)은 같은 메뉴의 다른 탭 주소에도 맞춤 */
  open: (tab: PageTab) => void
  close: (keys: string[]) => void
  setTitle: (key: string, title: string) => void
  setDirty: (key: string, dirty: boolean) => void
  reset: () => void
}

/** 관리팀 화면 위쪽에 열어 둔 탭. 브라우저 탭마다, 나란히 보기의 좌우마다 따로, 새로고침해도 유지 */
export const usePageTabsStore = create<PageTabsState>()(
  persist(
    (set) => ({
      tabs: [],
      dirty: {},
      open: (tab) =>
        set((s) => {
          const tabs = s.tabs.map((t) => {
            if (t.key === tab.key) return { ...t, url: tab.url, state: tab.state }
            return t.group === tab.group ? { ...t, url: withShared(t.group, t.url, tab.url) } : t
          })
          return { tabs: tabs.some((t) => t.key === tab.key) ? tabs : [...tabs, tab] }
        }),
      close: (keys) =>
        set((s) => ({
          tabs: s.tabs.filter((t) => !keys.includes(t.key)),
          dirty: Object.fromEntries(Object.entries(s.dirty).filter(([key]) => !keys.includes(key))),
        })),
      setTitle: (key, title) => set((s) => ({ tabs: s.tabs.map((t) => (t.key === key ? { ...t, title } : t)) })),
      setDirty: (key, dirty) => set((s) => ({ dirty: { ...s.dirty, [key]: dirty } })),
      reset: () => set({ tabs: [], dirty: {} }),
    }),
    {
      name: STORAGE.tabs,
      storage: createJSONStorage(() => sessionStorage),
      partialize: (s) => ({ tabs: s.tabs }),
      version: 3,
      // 예전에 열어 둔 탭 정리: 문서 검토의 상태별 탭과 재고 현황의 보기별 탭은 이제 없어 지우고, 남는 탭은 지금 메뉴 이름으로 바꿈
      migrate: (saved) => ({
        tabs: ((saved as { tabs?: PageTab[] } | undefined)?.tabs ?? [])
          .filter((t) => !/^\/admin\/(review|stock)\?/.test(t.key))
          .map((t) => {
            if (t.key === '/admin/review') return { ...t, title: '문서 검토' }
            return t.key === '/admin/stock' ? { ...t, title: '재고 현황' } : t
          }),
      }),
    },
  ),
)

// 로그아웃하거나 다른 사람이 로그인하면 앞사람이 열어 둔 탭을 지움
useAuthStore.subscribe((now, before) => {
  if (now.user?.id !== before.user?.id) usePageTabsStore.getState().reset()
})

/** 메뉴를 눌렀을 때 갈 곳. 이미 열린 탭이면 보던 주소(기간·검색)로, 아니면 기본 주소로. 공통 조건(장부의 기간)은 같은 메뉴에 열린 탭에서 이어받음 */
export function menuLink(tabs: PageTab[], key: string, group = key): { to: string; state?: unknown } {
  const tab = tabs.find((t) => t.key === key)
  if (tab) return { to: tab.url, state: tab.state }
  const sibling = tabs.find((t) => t.group === group)
  return { to: sibling ? withShared(group, key, sibling.url) : key }
}
