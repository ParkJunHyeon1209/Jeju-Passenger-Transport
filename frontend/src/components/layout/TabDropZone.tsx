import styled from '@emotion/styled'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { IN_PANE, TAB_DRAG_TYPE, tabDrag } from '@/lib/pageWindow'
import type { PageTab } from '@/stores/usePageTabsStore'
import { useSplitStore } from '@/stores/useSplitStore'

/** 본문 전체를 덮는 자리 표시. 끄는 동안에만 보이고 마우스를 막지 않음 */
const Area = styled.div`
  position: absolute;
  inset: 0;
  z-index: 12;
  pointer-events: none;
`

const Hint = styled.div`
  position: sticky;
  top: ${({ theme }) => theme.layout.pageTabsHeight};
  display: flex;
  align-items: center;
  justify-content: center;
  height: calc(100vh - ${({ theme }) => theme.layout.pageTabsHeight});
  border: 2px dashed ${({ theme }) => theme.colors.primary};
  background: ${({ theme }) => theme.colors.primarySoft}cc;
  color: ${({ theme }) => theme.colors.primary};
  ${({ theme }) => theme.typography.cardTitle}

  &.is-right {
    margin-left: 50%;
  }
`

/**
 * 끌어온 탭을 놓는 곳. 옮긴 뒤 원래 자리에서 닫는 일은 끌기를 시작한 쪽(PageTabBar)이 함
 * - 나란히 보지 않을 때: 오른쪽 절반에 놓으면 나란히 보기 시작
 * - 반대쪽 화면이나 다른 창에서 온 탭: 어디에 놓든 이 화면에 엶
 */
export function TabDropZone() {
  const navigate = useNavigate()
  const start = useSplitStore((s) => s.start)
  const canSplit = useSplitStore((s) => s.url === null) && !IN_PANE
  const areaRef = useRef<HTMLDivElement>(null)
  const [zone, setZone] = useState<'split' | 'here' | null>(null)

  const zoneOf = (e: DragEvent) => {
    if (!e.dataTransfer?.types.includes(TAB_DRAG_TYPE)) return null
    const rect = areaRef.current!.getBoundingClientRect()
    if (canSplit && e.clientX > rect.left + rect.width / 2) return 'split'
    return tabDrag.own ? null : 'here'
  }

  const onOver = useEffectEvent((e: DragEvent) => {
    const next = zoneOf(e)
    setZone(next)
    if (!next) return
    e.preventDefault()
    e.dataTransfer!.dropEffect = 'move'
  })

  const onDrop = useEffectEvent((e: DragEvent) => {
    const target = zoneOf(e)
    setZone(null)
    if (!target) return
    e.preventDefault()
    const tab = JSON.parse(e.dataTransfer!.getData(TAB_DRAG_TYPE)) as PageTab
    // 다른 창에서도 올 수 있으므로 관리팀 화면 주소만 받음
    if (!/^\/admin(?=[/?]|$)/.test(tab.url)) return
    if (target === 'split') start(tab.url)
    else navigate(tab.url, { state: tab.state })
  })

  useEffect(() => {
    const over = (e: DragEvent) => onOver(e)
    const drop = (e: DragEvent) => onDrop(e)
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setZone(null)
    }
    const end = () => setZone(null)
    document.addEventListener('dragover', over)
    document.addEventListener('drop', drop)
    document.addEventListener('dragleave', leave)
    document.addEventListener('dragend', end)
    return () => {
      document.removeEventListener('dragover', over)
      document.removeEventListener('drop', drop)
      document.removeEventListener('dragleave', leave)
      document.removeEventListener('dragend', end)
    }
  }, [])

  return (
    <Area ref={areaRef} aria-hidden="true">
      {zone && (
        <Hint className={zone === 'split' ? 'is-right' : undefined}>
          {zone === 'split' ? '여기에 놓으면 오른쪽에 나란히 봅니다' : '여기에 놓으면 이 화면에서 엽니다'}
        </Hint>
      )}
    </Area>
  )
}
