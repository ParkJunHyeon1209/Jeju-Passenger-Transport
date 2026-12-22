import { Activity, useContext, useState, type ContextType, type ReactNode } from 'react'
import { UNSAFE_LocationContext as LocationContext, useOutlet } from 'react-router'
import { PageTabContext } from '@/hooks/usePageTab'
import { usePageTabsStore } from '@/stores/usePageTabsStore'

interface KeptPage {
  outlet: ReactNode
  location: ContextType<typeof LocationContext>
}

/**
 * 열어 둔 탭의 화면을 닫을 때까지 남겨 둠(검토하며 고치던 값·검색어가 탭을 옮겨도 그대로).
 * - 가려진 화면은 Activity가 숨기고 effect를 멈춤(15초마다 새로고침 같은 조회도 멈춤)
 * - 가려진 화면이 지금 주소를 자기 주소로 읽지 않게, 마지막으로 보이던 때의 주소를 넣어 줌.
 *   react-router가 이 context를 UNSAFE_ 이름으로만 내보내므로, 버전을 올릴 때 탭 전환을 확인할 것
 * - 새로고침한 뒤에는 탭을 처음 누를 때 화면을 그림
 */
export function PageTabOutlet({ activeKey }: { activeKey: string | null }) {
  const outlet = useOutlet()
  const location = useContext(LocationContext)
  const tabs = usePageTabsStore((s) => s.tabs)
  const [pages, setPages] = useState<Record<string, KeptPage>>({})

  if (activeKey && pages[activeKey]?.location !== location) {
    setPages((prev) => ({ ...prev, [activeKey]: { outlet, location } }))
  }

  // 탭이 아닌 주소(다른 곳으로 넘기는 옛 주소)는 그대로 그림
  const keys = Object.keys(pages).filter((k) => k !== activeKey && tabs.some((t) => t.key === k))
  if (activeKey) keys.push(activeKey)
  // 탭을 옮겨도 화면 순서가 바뀌지 않게(순서가 바뀌면 안쪽 스크롤 위치가 풀림)
  keys.sort()

  return (
    <>
      {!activeKey && outlet}
      {keys.map((key) => {
        const active = key === activeKey
        const page = active ? { outlet, location } : pages[key]
        return (
          <Activity key={key} mode={active ? 'visible' : 'hidden'}>
            <PageTabContext value={key}>
              <LocationContext value={page.location}>{page.outlet}</LocationContext>
            </PageTabContext>
          </Activity>
        )
      })}
    </>
  )
}
