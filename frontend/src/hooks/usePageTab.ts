import { createContext, useContext, useEffect } from 'react'
import { usePageTabsStore } from '@/stores/usePageTabsStore'

/** 이 화면이 들어 있는 탭의 key. PageTabOutlet이 넣어 줌 */
export const PageTabContext = createContext<string | null>(null)

/** 상세 화면이 자기 탭의 이름(문서번호·품명)과 저장 안 한 내용이 있는지를 알림 */
export function usePageTab({ title, dirty = false }: { title?: string; dirty?: boolean }) {
  const key = useContext(PageTabContext)
  const setTitle = usePageTabsStore((s) => s.setTitle)
  const setDirty = usePageTabsStore((s) => s.setDirty)

  useEffect(() => {
    if (key && title) setTitle(key, title)
  }, [key, title, setTitle])

  // 다른 탭으로 옮겨도 고치던 내용은 남아 있으므로, 화면이 가려질 때 되돌리지 않음(탭을 닫으면 store가 지움)
  useEffect(() => {
    if (key) setDirty(key, dirty)
  }, [key, dirty, setDirty])
}
