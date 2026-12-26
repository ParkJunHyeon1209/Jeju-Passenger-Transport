import { useEffect } from 'react'
import { usePageTabsStore } from '@/stores/usePageTabsStore'

/**
 * 저장하지 않은 내용이 있는 탭이 하나라도 있으면 새로고침·창 닫기 전에 브라우저가 묻게 함.
 * 가려진 탭의 화면은 effect가 멈추므로, 화면마다 하지 않고 늘 떠 있는 레이아웃에서 한 번만 함.
 */
export function useUnsavedWarning() {
  const unsaved = usePageTabsStore((s) => Object.values(s.dirty).some(Boolean))

  useEffect(() => {
    if (!unsaved) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [unsaved])
}
