import styled from '@emotion/styled'
import { useEffect, useEffectEvent, useRef, useState, type DragEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { Icon } from '@/components/ui/Icon'
import { SCROLL_GUARD } from '@/hooks/useScrollGuard'
import { toast } from '@/components/ui/Toast'
import { IN_PANE, openWindow, sendToOther, TAB_DRAG_TYPE, tabDrag } from '@/lib/pageWindow'
import { useSplitStore } from '@/stores/useSplitStore'
import { usePageTabsStore, type PageTab } from '@/stores/usePageTabsStore'

/** 본문 위에 붙어 있는 띠. 고른 탭은 본문 바탕과 같은 색으로 이어져 보임 */
const Bar = styled.nav`
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  height: ${({ theme }) => theme.layout.pageTabsHeight};
  background: ${({ theme }) => theme.colors.surface};
  box-shadow: inset 0 -1px 0 ${({ theme }) => theme.colors.border};
`

const List = styled.ul`
  display: flex;
  align-items: flex-end;
  gap: 4px;
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0 16px;
  overflow-x: auto;
  /* 탭을 끝까지 밀었을 때 브라우저 뒤로 가기가 되지 않게 */
  overscroll-behavior-x: contain;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
`

const Tab = styled.li`
  display: flex;
  align-items: center;
  /* 줄이면 짧은 이름까지 잘려서, 넘치면 옆으로 스크롤. 긴 품명만 줄임 */
  flex: 0 0 auto;
  max-width: 200px;
  height: 36px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => `${theme.radius.sm} ${theme.radius.sm}`} 0 0;
  background: ${({ theme }) => theme.status.neutral.bg};
  color: ${({ theme }) => theme.colors.textMuted};
  ${({ theme }) => theme.typography.body}
  transition: background-color 150ms ease;

  &:hover {
    background: ${({ theme }) => theme.colors.surfaceSoft};
  }

  &.is-active {
    background: ${({ theme }) => theme.colors.canvas};
    border-bottom-color: ${({ theme }) => theme.colors.canvas};
    color: ${({ theme }) => theme.colors.text};
    font-weight: 700;
  }

  a {
    flex: 1;
    min-width: 0;
    padding: 0 6px 0 14px;
    line-height: 34px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  a:last-child {
    padding-right: 14px;
  }

  a:focus-visible,
  button:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: -2px;
    border-radius: ${({ theme }) => theme.radius.sm};
  }
`

const Close = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  margin-right: 6px;
  padding: 0;
  border: none;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: transparent;
  color: ${({ theme }) => theme.colors.textMuted};

  &:hover {
    background: ${({ theme }) => theme.colors.border};
    color: ${({ theme }) => theme.colors.text};
  }
`

/** 띠 오른쪽 끝 버튼: 지금 보는 탭을 나란히·새 창으로 */
const Actions = styled.div`
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
  padding: 0 8px;

  button {
    width: 32px;
    height: 32px;
    margin: 0;
  }

  /* 좁은 화면은 나눠 볼 자리가 없음. 나란히 보기의 오른쪽은 좁아도 보임 */
  @media (max-width: 1023px) {
    .split-only {
      display: none;
    }
  }
`

/** Esc를 먼저 써야 하는 것이 있는지: 열린 창·드롭다운·메뉴 옆 목록 닫기, 한글 조합 취소, 검색어 지우기 */
function escapeTaken(e: KeyboardEvent) {
  if (e.isComposing) return true
  const target = e.target as HTMLElement
  if (target instanceof HTMLInputElement && target.type === 'search' && target.value) return true
  if (document.querySelector('[data-menu-flyout]')?.parentElement?.contains(target)) return true
  // 가려진 탭에 남아 있는 창은 세지 않음
  return [...document.querySelectorAll('[role="dialog"], [role="listbox"]')].some((el) => el.getClientRects().length > 0)
}

/** 열어 둔 화면 탭. 누르면 보던 상태 그대로 돌아가고, ×로 닫음. 보고 있는 탭은 Esc로도 닫음(대시보드 제외) */
export function PageTabBar({ tabs, activeKey }: { tabs: PageTab[]; activeKey: string | null }) {
  const navigate = useNavigate()
  const close = usePageTabsStore((s) => s.close)
  const dirty = usePageTabsStore((s) => s.dirty)
  const [asking, setAsking] = useState<PageTab | null>(null)
  const activeRef = useRef<HTMLLIElement>(null)

  // 탭이 많아 가려져 있으면 고른 탭이 보이게
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [activeKey, tabs.length])

  /** 보고 있던 탭을 닫으면 오른쪽(없으면 왼쪽) 탭으로, 마지막 탭이면 대시보드로 */
  const closeTab = (tab: PageTab) => {
    const index = tabs.indexOf(tab)
    const next = tabs[index + 1] ?? tabs[index - 1]
    // 나란히 보기의 오른쪽은 마지막 탭을 닫으면 화면도 닫음
    if (!next && IN_PANE) return sendToOther({ type: 'close', tabs: [] })
    if (!next && tab.key === '/admin') return
    close(tab.key)
    if (tab.key === activeKey) navigate(next?.url ?? '/admin', { state: next?.state })
  }

  /** 저장하지 않은 내용이 있으면 먼저 물어봄 */
  const requestClose = (tab: PageTab) => (dirty[tab.key] ? setAsking(tab) : closeTab(tab))

  /** 화면을 새로 그리는 이동이라 고치던 값은 따라가지 못함. 잃지 않게 저장부터 하도록 막음 */
  const canMove = (tab: PageTab) => {
    if (!dirty[tab.key]) return true
    toast('저장하지 않은 내용이 있습니다. 저장한 뒤 옮겨 주세요.', 'warning')
    return false
  }

  const splitting = useSplitStore((s) => s.url !== null)
  const startSplit = useSplitStore((s) => s.start)

  /** 왼쪽 ↔ 오른쪽 */
  const moveToOther = (tab: PageTab) => {
    if (!canMove(tab)) return
    if (IN_PANE || splitting) sendToOther({ type: 'open', tab })
    else startSplit(tab.url)
    closeTab(tab)
  }

  const moveToWindow = (tab: PageTab) => {
    if (!canMove(tab)) return
    if (openWindow(tab.url)) closeTab(tab)
    else toast('브라우저가 새 창을 막았습니다. 주소창에서 팝업을 허용해 주세요.', 'danger')
  }

  const endSplit = () => {
    if (tabs.every(canMove)) sendToOther({ type: 'close', tabs })
  }

  const onDragStart = (e: DragEvent<HTMLLIElement>, tab: PageTab) => {
    if (!canMove(tab)) return e.preventDefault()
    tabDrag.own = true
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData(TAB_DRAG_TYPE, JSON.stringify(tab))
  }

  /** 다른 화면이 받았으면 여기서는 닫고, 브라우저 밖에 놓았으면 새 창으로 */
  const onDragEnd = (e: DragEvent<HTMLLIElement>, tab: PageTab) => {
    tabDrag.own = false
    if (e.dataTransfer.dropEffect === 'move') return closeTab(tab)
    const { screenX: left, screenY: top, outerWidth, outerHeight } = window.top ?? window
    const outside = e.screenX < left || e.screenX > left + outerWidth || e.screenY < top || e.screenY > top + outerHeight
    // 끌기를 취소하면 0, 0으로 오는 브라우저가 있음
    if (outside && (e.screenX !== 0 || e.screenY !== 0)) moveToWindow(tab)
  }

  const activeTab = tabs.find((t) => t.key === activeKey)

  const onEscape = useEffectEvent((e: KeyboardEvent) => {
    // 누르고 있을 때 탭이 줄줄이 닫히지 않게 처음 한 번만
    if (e.key !== 'Escape' || e.repeat || escapeTaken(e)) return
    const tab = tabs.find((t) => t.key === activeKey)
    if (!tab || tab.key === '/admin') return
    // 방금 띄운 확인 창이 같은 Esc를 받아 바로 닫히지 않게 막음
    e.stopPropagation()
    requestClose(tab)
  })

  // 창·드롭다운이 Esc로 닫히기 전에 열려 있는지 봐야 해서 가장 먼저(window capture) 받음
  useEffect(() => {
    const handler = (e: KeyboardEvent) => onEscape(e)
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [])

  // 대시보드 하나만 남았으면 닫아도 다시 대시보드라 ×를 숨김
  const closable = IN_PANE || tabs.length > 1 || tabs[0]?.key !== '/admin'

  return (
    <>
      <Bar aria-label="열린 화면" {...SCROLL_GUARD}>
        <List
          // 휠을 위아래로 굴려도 가려진 탭을 볼 수 있게
          onWheel={(e) => {
            if (e.deltaX === 0) e.currentTarget.scrollLeft += e.deltaY
          }}
        >
          {tabs.map((tab) => {
            const active = tab.key === activeKey
            return (
              <Tab
                key={tab.key}
                ref={active ? activeRef : undefined}
                className={active ? 'is-active' : undefined}
                draggable
                onDragStart={(e) => onDragStart(e, tab)}
                onDragEnd={(e) => onDragEnd(e, tab)}
              >
                <Link draggable={false} to={tab.url} state={tab.state} title={tab.title} aria-current={active ? 'page' : undefined}>
                  {tab.title}
                </Link>
                {closable && (
                  <Close
                    type="button"
                    aria-label={`${tab.title} 탭 닫기`}
                    onClick={() => requestClose(tab)}
                  >
                    <Icon name="x" size={14} />
                  </Close>
                )}
              </Tab>
            )
          })}
        </List>
        {activeTab && (
          <Actions>
            <Close
              type="button"
              className={IN_PANE ? undefined : 'split-only'}
              title={IN_PANE ? '왼쪽으로 옮기기' : splitting ? '오른쪽으로 옮기기' : '오른쪽에 나란히 보기'}
              aria-label={`${activeTab.title} 탭을 ${IN_PANE ? '왼쪽으로 옮기기' : splitting ? '오른쪽으로 옮기기' : '오른쪽에 나란히 보기'}`}
              onClick={() => moveToOther(activeTab)}
            >
              <Icon name={IN_PANE ? 'columnLeft' : 'columnRight'} size={18} />
            </Close>
            <Close
              type="button"
              title="새 창으로 열기"
              aria-label={`${activeTab.title} 탭을 새 창으로 열기`}
              onClick={() => moveToWindow(activeTab)}
            >
              <Icon name="newWindow" size={17} />
            </Close>
            {IN_PANE && (
              <Close type="button" title="나란히 보기 끝내기" aria-label="나란히 보기 끝내기(탭은 왼쪽으로 옮김)" onClick={endSplit}>
                <Icon name="x" size={17} />
              </Close>
            )}
          </Actions>
        )}
      </Bar>
      <ConfirmDialog
        open={asking !== null}
        title="저장하지 않은 내용이 있습니다"
        confirmLabel="저장하지 않고 닫기"
        confirmVariant="danger"
        onConfirm={() => {
          if (asking) closeTab(asking)
          setAsking(null)
        }}
        onClose={() => setAsking(null)}
      >
        ‘{asking?.title}’ 탭을 닫으면 고친 내용이 사라지고 되돌릴 수 없습니다.
      </ConfirmDialog>
    </>
  )
}
