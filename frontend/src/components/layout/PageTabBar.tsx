import styled from '@emotion/styled'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type DragEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { Icon } from '@/components/ui/Icon'
import { SCROLL_GUARD } from '@/hooks/useScrollGuard'
import { toast } from '@/components/ui/Toast'
import { IN_PANE, openWindow, sendToOther, TAB_DRAG_TYPE, tabDrag } from '@/lib/pageWindow'
import { useSplitStore } from '@/stores/useSplitStore'
import { DASHBOARD_TAB, usePageTabsStore, type PageTab } from '@/stores/usePageTabsStore'

/** 본문 위에 붙어 있는 띠. 고른 탭은 본문 바탕과 같은 색으로 이어져 보임 */
const Bar = styled.nav`
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  height: ${({ theme }) => theme.layout.pageTabsHeight};
  background: ${({ theme }) => theme.colors.background};
  box-shadow: inset 0 -1px 0 ${({ theme }) => theme.colors.border};
`

const List = styled.ul`
  display: flex;
  align-items: flex-end;
  gap: 4px;
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0 4px 0 16px;
`

const Tab = styled.li`
  display: flex;
  align-items: center;
  /* 자리가 모자라면 긴 이름부터 줄임표로 줄임. 더 모자라면 보이는 개수가 줄어듦(splitTabs) */
  flex: 0 1 auto;
  min-width: 72px;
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

/** 띠 오른쪽의 글자 버튼(더보기, 다른 탭 닫기, 모두 닫기) */
const More = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  flex-shrink: 0;

  > button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 32px;
    padding: 0 8px;
    border: none;
    border-radius: ${({ theme }) => theme.radius.sm};
    background: transparent;
    color: ${({ theme }) => theme.colors.textBody};
    ${({ theme }) => theme.typography.bodySub}
    font-weight: 600;
    white-space: nowrap;
  }

  > button:hover,
  > button[aria-expanded='true'] {
    background: ${({ theme }) => theme.colors.border};
    color: ${({ theme }) => theme.colors.text};
  }

  button:focus-visible,
  a:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: -2px;
  }
`

const MoreMenu = styled.div`
  position: absolute;
  top: calc(100% - 2px);
  right: 0;
  width: 240px;
  max-height: calc(100vh - 80px);
  overflow-y: auto;
  padding: 6px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.colors.background};
  box-shadow: ${({ theme }) => theme.shadow.raised};
  ${({ theme }) => theme.typography.body}

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  ul:not(:last-child) {
    margin-bottom: 6px;
    padding-bottom: 6px;
    border-bottom: 1px solid ${({ theme }) => theme.colors.border};
  }

  li {
    display: flex;
    align-items: center;
    border-radius: ${({ theme }) => theme.radius.sm};
  }

  li:hover,
  .command:hover {
    background: ${({ theme }) => theme.colors.primarySoft};
  }

  a {
    flex: 1;
    min-width: 0;
    padding: 0 10px;
    line-height: 36px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .command {
    display: block;
    width: 100%;
    height: 36px;
    padding: 0 10px;
    border: none;
    border-radius: ${({ theme }) => theme.radius.sm};
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
  }
`

/** 대시보드를 포함해 한 번에 보이는 탭 수 */
const MAX_VISIBLE = 5
/** 탭 하나에 필요한 폭(px). 띠가 좁으면 이 폭이 들어가는 만큼만 보임 */
const TAB_SLOT = 130
/** 더보기 버튼과 여백이 차지하는 폭(px) */
const MORE_SPACE = 108
/** 다른 탭 닫기·모두 닫기 버튼 하나가 차지하는 폭(px) */
const COMMAND_SPACE = 88
/** 가려진 탭이 없을 때, 닫기 버튼을 밖에 두려고 탭을 줄일 수 있는 폭(px) */
const TAB_SHRUNK = 90

/**
 * 띠에 보일 탭과 더보기에 넣을 탭. 앞의 탭들은 연 순서대로 자리를 지키고, 맨 끝 한 자리만 바뀜.
 * 그 자리에는 앞에 없는 탭 가운데 가장 최근에 본 것(last)을 둠
 */
function splitTabs(tabs: PageTab[], count: number, last: string | null) {
  if (tabs.length <= count) return { visible: tabs, hidden: [] }
  const head = tabs.slice(0, count - 1)
  const rest = tabs.slice(count - 1)
  const end = rest.find((t) => t.key === last) ?? rest[0]
  return { visible: [...head, end], hidden: rest.filter((t) => t !== end) }
}

/** Esc를 먼저 써야 하는 것이 있는지: 열린 창·드롭다운·메뉴 옆 목록 닫기, 한글 조합 취소, 검색어 지우기 */
function escapeTaken(e: KeyboardEvent) {
  if (e.isComposing) return true
  const target = e.target as HTMLElement
  if (target instanceof HTMLInputElement && target.type === 'search' && target.value) return true
  if (document.querySelector('[data-menu-flyout]')?.parentElement?.contains(target)) return true
  // 가려진 탭에 남아 있는 창은 세지 않음
  return [...document.querySelectorAll('[role="dialog"], [role="listbox"]')].some((el) => el.getClientRects().length > 0)
}

/**
 * 열어 둔 화면 탭. 누르면 보던 상태 그대로 돌아가고, ×로 닫음. 보고 있는 탭은 Esc로도 닫음(대시보드 제외).
 * 자리에 다 들어가지 않는 탭은 닫지 않고 더보기에 모음
 */
export function PageTabBar({ tabs, activeKey }: { tabs: PageTab[]; activeKey: string | null }) {
  const navigate = useNavigate()
  const close = usePageTabsStore((s) => s.close)
  const dirty = usePageTabsStore((s) => s.dirty)
  /** 저장하지 않은 내용이 있어 닫을지 묻고 있는 탭들 */
  const [asking, setAsking] = useState<PageTab[]>([])

  const barRef = useRef<HTMLElement>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  /** 띠에서 오른쪽 아이콘 버튼을 뺀 폭(px) */
  const [room, setRoom] = useState(Infinity)
  useLayoutEffect(() => {
    const measure = () => setRoom(barRef.current!.offsetWidth - (actionsRef.current?.offsetWidth ?? 0))
    const observer = new ResizeObserver(measure)
    observer.observe(barRef.current!)
    return () => observer.disconnect()
  }, [])

  // 아무리 좁아도 대시보드와 지금 보는 탭은 보임
  const count = Math.max(2, Math.min(MAX_VISIBLE, Math.floor((room - MORE_SPACE) / TAB_SLOT)))
  const [last, setLast] = useState<string | null>(null)
  if (activeKey !== last && tabs.findIndex((t) => t.key === activeKey) >= count - 1) setLast(activeKey)
  const { visible, hidden } = splitTabs(tabs, count, last)

  const isPinned = (tab: PageTab) => !IN_PANE && tab.key === DASHBOARD_TAB.key
  const closable = tabs.filter((t) => !isPinned(t))
  const others = closable.filter((t) => t.key !== activeKey)

  /** 한꺼번에 닫는 버튼. 닫을 탭이 있는 것만 */
  const commands = [
    {
      label: '다른 탭 닫기',
      title: IN_PANE ? '지금 보는 탭만 남기고 닫습니다' : '대시보드와 지금 보는 탭만 남기고 닫습니다',
      targets: others,
    },
    {
      label: '모두 닫기',
      title: IN_PANE ? '탭을 모두 닫고 나란히 보기를 끝냅니다' : '대시보드만 남기고 모두 닫습니다',
      targets: closable,
    },
  ].filter((c) => c.targets.length > 0)
  const commandSpace = commands.length * COMMAND_SPACE
  // 자리가 있으면 밖에, 없으면 더보기 안에 둠
  const commandsOutside =
    hidden.length > 0
      ? room - MORE_SPACE - commandSpace >= TAB_SLOT * MAX_VISIBLE
      : room - commandSpace >= TAB_SHRUNK * visible.length

  /** 보고 있던 탭을 닫으면 남은 탭 가운데 오른쪽(없으면 왼쪽)으로 감 */
  const closeTabs = (targets: PageTab[]) => {
    const targetKeys = targets.filter((t) => !isPinned(t)).map((t) => t.key)
    if (targetKeys.length === 0) return
    const remains = (t: PageTab) => !targetKeys.includes(t.key)
    // 나란히 보기의 오른쪽은 마지막 탭을 닫으면 화면도 닫음
    if (!tabs.some(remains)) return sendToOther({ type: 'close', tabs: [] })
    close(targetKeys)
    if (!activeKey || !targetKeys.includes(activeKey)) return
    const index = tabs.findIndex((t) => t.key === activeKey)
    const next = tabs.slice(index).find(remains) ?? tabs.slice(0, index).findLast(remains)
    if (next) navigate(next.url, { state: next.state })
  }
  const closeTab = (tab: PageTab) => closeTabs([tab])

  /** 저장하지 않은 내용이 있으면 먼저 물어봄 */
  const requestClose = (targets: PageTab[]) => (targets.some((t) => dirty[t.key]) ? setAsking(targets) : closeTabs(targets))
  const askingDirty = asking.filter((t) => dirty[t.key])

  const [moreOpen, setMoreOpen] = useState(false)
  const moreRef = useRef<HTMLDivElement>(null)
  const moreButtonRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!moreOpen) return
    const onDown = (e: PointerEvent) => {
      if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [moreOpen])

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
    if (e.key !== 'Escape' || e.repeat) return
    if (moreOpen) {
      e.stopPropagation()
      setMoreOpen(false)
      moreButtonRef.current?.focus()
      return
    }
    if (escapeTaken(e)) return
    const tab = tabs.find((t) => t.key === activeKey)
    if (!tab || tab.key === DASHBOARD_TAB.key) return
    // 방금 띄운 확인 창이 같은 Esc를 받아 바로 닫히지 않게 막음
    e.stopPropagation()
    requestClose([tab])
  })

  // 창·드롭다운이 Esc로 닫히기 전에 열려 있는지 봐야 해서 가장 먼저(window capture) 받음
  useEffect(() => {
    const handler = (e: KeyboardEvent) => onEscape(e)
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [])

  return (
    <>
      <Bar ref={barRef} aria-label="열린 화면" {...SCROLL_GUARD}>
        <List>
          {visible.map((tab) => {
            const active = tab.key === activeKey
            return (
              <Tab
                key={tab.key}
                className={active ? 'is-active' : undefined}
                draggable={!isPinned(tab)}
                onDragStart={(e) => onDragStart(e, tab)}
                onDragEnd={(e) => onDragEnd(e, tab)}
              >
                <Link draggable={false} to={tab.url} state={tab.state} title={tab.title} aria-current={active ? 'page' : undefined}>
                  {tab.title}
                </Link>
                {!isPinned(tab) && (
                  <Close
                    type="button"
                    aria-label={`${tab.title} 탭 닫기`}
                    onClick={() => requestClose([tab])}
                  >
                    <Icon name="x" size={14} />
                  </Close>
                )}
              </Tab>
            )
          })}
        </List>
        {(hidden.length > 0 || (commands.length > 0 && !commandsOutside)) && (
          <More
            ref={moreRef}
            onBlur={(e) => {
              if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setMoreOpen(false)
            }}
          >
            <button
              ref={moreButtonRef}
              type="button"
              aria-expanded={moreOpen}
              title={hidden.length > 0 ? `가려진 탭 ${hidden.length}개` : undefined}
              onClick={() => setMoreOpen((v) => !v)}
            >
              더보기{hidden.length > 0 && ` ${hidden.length}`}
              <Icon name="chevronDown" size={14} />
            </button>
            {moreOpen && (
              <MoreMenu>
                {hidden.length > 0 && (
                  <ul aria-label="가려진 탭">
                    {hidden.map((tab) => (
                      <li key={tab.key}>
                        <Link to={tab.url} state={tab.state} title={tab.title} onClick={() => setMoreOpen(false)}>
                          {tab.title}
                        </Link>
                        <Close type="button" aria-label={`${tab.title} 탭 닫기`} onClick={() => requestClose([tab])}>
                          <Icon name="x" size={14} />
                        </Close>
                      </li>
                    ))}
                  </ul>
                )}
                {!commandsOutside &&
                  commands.map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      className="command"
                      title={c.title}
                      onClick={() => {
                        setMoreOpen(false)
                        requestClose(c.targets)
                      }}
                    >
                      {c.label}
                    </button>
                  ))}
              </MoreMenu>
            )}
          </More>
        )}
        {commandsOutside && commands.length > 0 && (
          <More>
            {commands.map((c) => (
              <button key={c.label} type="button" title={c.title} onClick={() => requestClose(c.targets)}>
                {c.label}
              </button>
            ))}
          </More>
        )}
        {activeTab && (
          <Actions ref={actionsRef}>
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
        open={asking.length > 0}
        title="저장하지 않은 내용이 있습니다"
        confirmLabel="저장하지 않고 닫기"
        confirmVariant="danger"
        onConfirm={() => {
          closeTabs(asking)
          setAsking([])
        }}
        onClose={() => setAsking([])}
      >
        {askingDirty.map((t) => `‘${t.title}’`).join(', ')} 탭을 닫으면 고친 내용이 사라지고 되돌릴 수 없습니다.
      </ConfirmDialog>
    </>
  )
}
