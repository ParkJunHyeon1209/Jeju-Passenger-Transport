import { css, Global, ThemeProvider, type Theme } from '@emotion/react'
import styled from '@emotion/styled'
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
} from 'react'
import { Link, Navigate, ScrollRestoration, useLocation, useMatches, useNavigate } from 'react-router'
import { useDashboardQuery } from '@/api/queries'
import { PageTabBar } from '@/components/layout/PageTabBar'
import { PageTabOutlet } from '@/components/layout/PageTabOutlet'
import { SplitPane } from '@/components/layout/SplitPane'
import { TabDropZone } from '@/components/layout/TabDropZone'
import { DeniedLabel, deniedStyle } from '@/components/ui/Denied'
import { Icon } from '@/components/ui/Icon'
import { useIsServerAdmin } from '@/hooks/useIsServerAdmin'
import { SCROLL_GUARD, useScrollGuard } from '@/hooks/useScrollGuard'
import { IdleWarningDialog } from '@/components/domain/IdleWarningDialog'
import { toastNoPermission } from '@/lib/noPermission'
import { IN_PANE, listenToOther, sendToOther, type PaneMessage } from '@/lib/pageWindow'
import { useAuthStore } from '@/stores/useAuthStore'
import { useSplitStore } from '@/stores/useSplitStore'
import { useSession } from '@/hooks/useSession'
import { useUnsavedWarning } from '@/hooks/useUnsavedWarning'
import logoUrl from '@/assets/logo.svg'
import { ADMIN_MENU, pageOf, type MenuGroup, type PageInfo } from '@/lib/adminMenu'
import { DASHBOARD_TAB, menuLink, usePageTabsStore, type PageTab } from '@/stores/usePageTabsStore'
import { adminTheme, themeForWidth } from '@/styles/theme'
import { ROLE_LABEL } from '@/types/domain'

/** 관리팀 화면: PC 기준. 왼쪽 메뉴(PRD 6장: 대시보드, 문서 검토, 재고 현황, 정비원별 현황, 장부, DB 관리, 설정) */
/** 본문 최대 폭(여백 포함 1440px). 더 넓은 화면에서는 가운데 정렬. 입력·설정처럼 읽고 쓰는 화면용 */
const CONTENT_MAX = 1440
/** 넓게 쓰는 화면(라우트 handle.wide)의 본문 좌우 여백. 재고 표처럼 여러 열을 비교하는 화면용 */
const WIDE_GUTTER = 32
/** 접은 메뉴 폭: 아이콘만 남김 */
const SIDEBAR_COLLAPSED = '72px'
/** 메뉴 접기·펼치기 움직임: 처음엔 빠르게, 끝에선 부드럽게 멈춤 */
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'
const DURATION = '320ms'
/** 접힌 상태에서 사라지는 글자(.label 등) */
const FADE = '.label, .count'

/**
 * 본문 스크롤바 자리를 늘 비워 둠. 스크롤바가 생기고 사라질 때마다 본문 폭이 바뀌면,
 * 경계 폭에서 '좁은 배치 → 스크롤바 없어짐 → 넓은 배치 → 스크롤바 생김'이 끝없이 되풀이돼 화면이 흔들림
 */
const stableScrollbar = css`
  html {
    scrollbar-gutter: stable;
  }
`

const Shell = styled.div`
  display: grid;
  grid-template-columns: ${({ theme }) => theme.layout.sidebarWidth} minmax(0, 1fr);
  min-height: 100vh;
  /* 본문 바탕은 가장 옅은 회색. 표 머리·건수 칸(surface)과 구분되게 */
  background: ${({ theme }) => theme.colors.canvas};
  /* 관리팀 화면의 기본 글씨(따로 위계를 안 준 글자)도 관리팀 본문 크기로 */
  ${({ theme }) => theme.typography.body}
  /* 메뉴 폭이 바뀌면 본문 여백도 같은 속도로 따라 움직이게 */
  transition: grid-template-columns ${DURATION} ${EASE};

  &.is-collapsed {
    grid-template-columns: ${SIDEBAR_COLLAPSED} minmax(0, 1fr);
  }

  /* 나란히 보기: 메뉴 | 왼쪽 | 경계선 | 오른쪽. 경계선을 끌 때 늦게 따라오지 않게 움직임을 끔 */
  &.is-split {
    grid-template-columns:
      ${({ theme }) => theme.layout.sidebarWidth} calc((100% - ${({ theme }) => theme.layout.sidebarWidth} - 7px) * var(--split)) 7px minmax(0, 1fr);
    transition: none;
  }

  &.is-split.is-collapsed {
    grid-template-columns:
      ${SIDEBAR_COLLAPSED} calc((100% - ${SIDEBAR_COLLAPSED} - 7px) * var(--split)) 7px minmax(0, 1fr);
  }

  /* 나란히 보기의 오른쪽 화면 안: 메뉴 없이 본문만 */
  &.is-pane {
    grid-template-columns: minmax(0, 1fr);
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

const Sidebar = styled.aside`
  position: sticky;
  top: 0;
  /* 접은 메뉴에서 옆으로 펼치는 목록이 본문 위 탭 띠(10)보다 앞에 오게 */
  z-index: 20;
  display: flex;
  flex-direction: column;
  height: 100vh;
  padding: 16px 12px;
  overflow: hidden;
  background: ${({ theme }) => theme.colors.primary};
  color: ${({ theme }) => theme.colors.sidebarText};

  /* 글자는 메뉴가 넓어지는 중간쯤부터 나타나고, 접을 때는 먼저 빠르게 사라짐 */
  ${FADE} {
    white-space: nowrap;
    transition: opacity 200ms ease 110ms;
  }

  .is-collapsed & {
    ${FADE} {
      opacity: 0;
      pointer-events: none;
      transition: opacity 120ms ease;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    & * {
      transition: none !important;
    }
  }
`

/**
 * 메뉴 줄 공통: 아이콘 위치(왼쪽 14px)는 접든 펼치든 그대로 두고
 * 줄 폭만 줄어들게 해서 아이콘이 튀지 않음. 접은 폭(72 - 양쪽 12 = 48)의 가운데가 아이콘 자리
 */
const rowBase = `
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  height: 42px;
  padding: 0 0 0 14.5px;
  overflow: hidden;
  flex-shrink: 0;

  & > svg {
    flex-shrink: 0;
  }
`

/** 메뉴 위 서비스 이름: 로고 + 글자. 접힌 메뉴에서는 로고만(접은 폭 48px의 가운데) */
const BrandLink = styled(Link)`
  display: flex;
  align-items: center;
  gap: 10px;
  /* 메뉴를 많이 펼쳐 자리가 모자라도 로고가 눌리지 않게. 넘치는 만큼은 메뉴(Nav)가 스크롤됨 */
  flex-shrink: 0;
  height: 36px;
  margin-bottom: 16px;
  /* 로고 가운데를 아래 메뉴 아이콘 가운데(약 24px)에 맞춤 */
  padding-left: 8px;
  overflow: hidden;
  ${({ theme }) => theme.typography.cardTitle}
  font-weight: 800;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.sidebarText};

  img {
    flex-shrink: 0;
    width: 32px;
    height: 32px;
  }
`

/** 목록을 펼쳐 화면 높이를 넘으면 메뉴만 스크롤 */
const Nav = styled.nav`
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 0 1 auto;
  min-height: 0;
  margin-bottom: 12px;
  overflow: hidden auto;
  overscroll-behavior: contain;
  /* 아래에 메뉴가 더 있는 것을 알 수 있게 얇은 막대를 보임. 줄 폭이 줄지 않게 오른쪽 여백에 둠 */
  margin-right: -10px;
  padding-right: 4px;
  scrollbar-gutter: stable;

  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-thumb {
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.28);
  }
`

/** 메뉴 한 줄. 대시보드·문서 검토·재고 현황은 링크, 탭 목록이 있는 메뉴는 목록을 여닫는 버튼(접은 메뉴에서는 첫 탭으로 가는 버튼) */
const itemStyle = ({ theme }: { theme: Theme }) => css`
  ${rowBase}
  border-radius: ${theme.radius.sm};
  ${theme.typography.body}
  color: ${theme.colors.navText};
  transition:
    background-color 150ms ease,
    color 150ms ease;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
  }

  &.active {
    background: ${theme.colors.navActiveBg};
    color: ${theme.colors.sidebarText};
    font-weight: 700;
  }

  /* 아래 목록이 펼쳐져 있으면 바탕은 고른 줄에만 */
  &.is-open {
    background: transparent;
  }
`

const ItemLink = styled(Link)`
  ${itemStyle}
`

const ItemButton = styled.button`
  width: 100%;
  border: none;
  background: transparent;
  text-align: left;
  ${itemStyle}

  &:focus-visible {
    outline: 2px solid rgba(255, 255, 255, 0.6);
    outline-offset: -2px;
  }

  .chevron {
    margin-left: auto;
    margin-right: 12px;
    transition: transform 150ms ease;
  }

  &[aria-expanded='true'] .chevron {
    transform: rotate(180deg);
  }
`

const Group = styled.div`
  position: relative;
  flex-shrink: 0;
`

/** 메뉴 이름이 링크일 때(재고 현황), 딸린 화면 목록을 여닫는 오른쪽 화살표 */
const ToggleButton = styled.button`
  position: absolute;
  top: 0;
  right: 0;
  display: grid;
  place-items: center;
  width: 44px;
  height: 42px;
  border: none;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: transparent;
  color: ${({ theme }) => theme.colors.navText};
  cursor: pointer;

  &:hover {
    color: #fff;
  }

  &:focus-visible {
    outline: 2px solid rgba(255, 255, 255, 0.6);
    outline-offset: -2px;
  }

  svg {
    transition: transform 150ms ease;
  }

  &[aria-expanded='true'] svg {
    transform: rotate(180deg);
  }
`

/** 메뉴 아래 목록: 페이지 안 탭으로 바로 감. 글자 줄을 메뉴 이름에 맞춤 */
const SubList = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 2px 0 6px;

  a {
    display: block;
    height: 34px;
    padding: 0 12px 0 45px;
    border-radius: ${({ theme }) => theme.radius.sm};
    ${({ theme }) => theme.typography.bodySub}
    line-height: 34px;
    white-space: nowrap;
    color: ${({ theme }) => theme.colors.navText};
    transition:
      background-color 150ms ease,
      color 150ms ease;
  }

  a:hover {
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
  }

  a:focus-visible {
    outline: 2px solid rgba(255, 255, 255, 0.6);
    outline-offset: -2px;
  }

  a[aria-disabled='true'] {
    ${deniedStyle}
  }

  a.active {
    background: ${({ theme }) => theme.colors.navActiveBg};
    color: ${({ theme }) => theme.colors.sidebarText};
    font-weight: 700;
  }
`

/**
 * 접은 메뉴에서 아이콘에 마우스를 올리거나 키보드로 옮기면 옆에 뜨는 목록.
 * 아이콘과 목록 사이를 지날 때 닫히지 않게, 빈틈(왼쪽 여백)까지 이 상자에 넣음
 */
const Flyout = styled.div`
  position: fixed;
  left: 60px;
  padding-left: 20px;

  & > div {
    min-width: 184px;
    padding: 8px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: ${({ theme }) => theme.radius.md};
    background: ${({ theme }) => theme.colors.primary};
    box-shadow: ${({ theme }) => theme.shadow.raised};
  }

  strong {
    display: block;
    padding: 4px 12px 6px;
    ${({ theme }) => theme.typography.bodyStrong}
    color: ${({ theme }) => theme.colors.sidebarText};
  }

  ul {
    padding: 0;
  }

  a {
    padding: 0 12px;
  }
`

const Count = styled.span`
  margin-left: auto;
  margin-right: 12px;
  flex-shrink: 0;
  min-width: 22px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.background};
  color: ${({ theme }) => theme.colors.primary};
  ${({ theme }) => theme.typography.tag}
  line-height: 20px;
  text-align: center;
`

/** 접힌 메뉴에서 건수 대신 아이콘 오른쪽 위에 찍는 점 */
const CountDot = styled.span`
  position: absolute;
  top: 9px;
  left: 30px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ theme }) => theme.colors.background};
  box-shadow: 0 0 0 2px ${({ theme }) => theme.colors.primary};
  opacity: 0;
  transform: scale(0.4);
  transition:
    opacity 120ms ease,
    transform 120ms ease;

  .is-collapsed & {
    opacity: 1;
    transform: scale(1);
    transition:
      opacity 200ms ease 160ms,
      transform 260ms ${EASE} 160ms;
  }
`

const SidebarFoot = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
`

const FootButton = styled.button`
  ${rowBase}
  width: 100%;
  border: none;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: transparent;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.navText};
  text-align: left;
  cursor: pointer;
  transition:
    background-color 150ms ease,
    color 150ms ease;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
  }

  &:focus-visible {
    outline: 2px solid rgba(255, 255, 255, 0.6);
  }
`

/** 메뉴 접기 버튼: 접히면 화살표가 반 바퀴 돌아 펼치기 방향을 가리킴. 좁은 화면은 늘 접혀 있어 숨김 */
const CollapseButton = styled(FootButton)`
  & > svg {
    transition: transform ${DURATION} ${EASE};
  }

  .is-collapsed & > svg {
    transform: rotate(180deg);
  }

  ${({ theme }) => theme.breakpoints.tablet} {
    display: none;
  }
`

/**
 * 접힌 메뉴에서 아이콘에 마우스를 올리거나 키보드로 옮기면 오른쪽에 바로 뜨는 이름표.
 * 메뉴(overflow: hidden) 밖에 두고 화면 기준(fixed)으로 위치를 잡음.
 * 이미 떠 있는 상태에서 다른 줄로 옮기면 사라졌다 뜨지 않고 미끄러지듯 따라감
 */
const Tip = styled.div`
  position: fixed;
  z-index: 50;
  left: calc(${SIDEBAR_COLLAPSED} + 8px);
  padding: 6px 10px;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.colors.text};
  color: #fff;
  ${({ theme }) => theme.typography.body}
  font-weight: 600;
  white-space: nowrap;
  box-shadow: ${({ theme }) => theme.shadow.raised};
  pointer-events: none;
  opacity: 0;
  transform: translate(-4px, -50%);
  transition:
    opacity 120ms ease,
    transform 120ms ease;

  /* 이름표 왼쪽의 작은 꼬리 */
  &::before {
    content: '';
    position: absolute;
    top: 50%;
    left: -4px;
    width: 8px;
    height: 8px;
    background: inherit;
    transform: translateY(-50%) rotate(45deg);
    border-radius: 1px;
  }

  &.is-visible {
    opacity: 1;
    transform: translate(0, -50%);
  }

  &.is-gliding {
    transition:
      opacity 120ms ease,
      transform 120ms ease,
      top 160ms ${EASE};
  }

  .sub {
    margin-left: 6px;
    font-weight: 400;
    opacity: 0.72;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none !important;
  }
`

const Content = styled.div`
  position: relative;
  min-width: 0;
  display: flex;
  flex-direction: column;
`

/** 메뉴 아래 로그인한 사람: 이름 굵게 + 관리팀 */
const UserLine = styled.div`
  ${rowBase}
  height: 36px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.navText};

  strong {
    color: ${({ theme }) => theme.colors.sidebarText};
  }
`

const Main = styled.main`
  flex: 1;
  width: 100%;
  max-width: ${CONTENT_MAX}px;
  margin: 0 auto;
  padding: 28px;
  /* 탭 띠와 위아래 여백을 뺀 높이. 안내만 있는 화면(MessagePage)이 가운데에 오게 씀 */
  --fill-height: calc(100dvh - ${({ theme }) => theme.layout.pageTabsHeight} - 56px);

  &.is-wide {
    max-width: none;
    padding: 28px ${WIDE_GUTTER}px;
  }

  /* 좁은 화면(720px까지 지원): 표가 쓸 폭을 남기려고 여백을 줄임 */
  ${({ theme }) => theme.breakpoints.tablet} {
    &,
    &.is-wide {
      padding: 24px 20px;
      --fill-height: calc(100dvh - ${({ theme }) => theme.layout.pageTabsHeight} - 48px);
    }
  }

  ${({ theme }) => theme.breakpoints.mobile} {
    &,
    &.is-wide {
      padding: 20px 16px;
      --fill-height: calc(100dvh - ${({ theme }) => theme.layout.pageTabsHeight} - 40px);
    }
  }
`

/** 지금 화면의 라우트가 handle: { wide: true }면 본문을 화면 폭대로 넓게 씀 */
function useWideContent() {
  return useMatches().some((m) => (m.handle as { wide?: boolean } | undefined)?.wide)
}

const COLLAPSE_KEY = 'jeju.admin.sidebarCollapsed'
const NARROW_QUERY = '(max-width: 1023px)'

/** 좁은 화면(태블릿 이하) 여부. 첫 화면부터 맞는 값으로 그려서 깜빡임 없음 */
function useNarrow() {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(NARROW_QUERY)
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    },
    () => window.matchMedia(NARROW_QUERY).matches,
  )
}

/** 사용자가 접어 둔 상태는 새로고침해도 유지 */
function useCollapsedPreference() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === '1'
    } catch {
      return false
    }
  })
  const toggle = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0')
      } catch {
        /* 저장 못 해도 이번 화면에서는 동작 */
      }
      return next
    })
  }, [])
  return [collapsed, toggle] as const
}

const OPEN_GROUPS_KEY = 'jeju.admin.openMenus'

/** 펼쳐 둔 메뉴(MenuGroup.to). 새로고침해도 유지 */
function useOpenGroups() {
  const [groups, setGroups] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(OPEN_GROUPS_KEY) ?? '[]')
      return Array.isArray(saved) ? saved.filter((v) => typeof v === 'string') : []
    } catch {
      return []
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(groups))
    } catch {
      /* 저장 못 해도 이번 화면에서는 동작 */
    }
  }, [groups])
  const setOpen = useCallback((group: string, open: boolean) => {
    setGroups((prev) => (prev.includes(group) === open ? prev : open ? [...prev, group] : prev.filter((g) => g !== group)))
  }, [])
  return [groups, setOpen] as const
}

interface TipState {
  text: string
  sub?: string
  y: number
  visible: boolean
  gliding: boolean
}

/**
 * 접힌 메뉴 이름표 상태. 숨길 때도 글자·위치는 남겨 두어 사라지는 동안 내용이 바뀌지 않게.
 * 줄 사이를 옮겨 다닐 때 떠났다가 바로 들어오므로, 숨기기는 잠깐 미뤄서 그 사이 들어오면 미끄러지게 함
 */
const TIP_HIDE_DELAY = 80

function useSidebarTip(enabled: boolean) {
  const [tip, setTip] = useState<TipState>({ text: '', y: 0, visible: false, gliding: false })
  const hideTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(hideTimer.current), [])
  const show = useCallback(
    (text: string, sub?: string) => (e: { currentTarget: HTMLElement }) => {
      if (!enabled) return
      window.clearTimeout(hideTimer.current)
      const r = e.currentTarget.getBoundingClientRect()
      const y = r.top + r.height / 2
      setTip((prev) => ({ text, sub, y, visible: true, gliding: prev.visible }))
    },
    [enabled],
  )
  const hide = useCallback(() => {
    window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => {
      setTip((prev) => (prev.visible ? { ...prev, visible: false, gliding: false } : prev))
    }, TIP_HIDE_DELAY)
  }, [])
  return { tip: { ...tip, visible: tip.visible && enabled }, show, hide }
}

/** 접은 메뉴에서 마우스가 벗어난 뒤 옆 목록을 닫기까지 기다리는 시간(ms) */
const FLYOUT_HIDE_DELAY = 160

/** 옆 목록이 화면 아래로 넘치지 않게 위치를 정할 때 쓰는 어림 높이: 제목·여백 + 줄 수 */
const flyoutHeight = (rows: number) => 52 + rows * 36

/** 지금 주소의 탭과 열어 둔 탭들. 들어온 화면은 탭으로 엶 */
function usePages() {
  const isServerAdmin = useIsServerAdmin()
  const location = useLocation()
  const page = pageOf(location.pathname, location.search)
  const canOpen = (p: PageInfo | null) => p !== null && (isServerAdmin || !p.serverAdminOnly)
  // 서버 관리자를 넘겨주면 볼 수 없게 된 화면의 탭도 숨김
  const opened = usePageTabsStore((s) => s.tabs).filter((t) => {
    const [path, search = ''] = t.key.split('?')
    return canOpen(pageOf(path, search))
  })
  // 대시보드는 열지 않았어도 맨 앞에 고정. 오른쪽 화면은 옮겨 온 탭만 둠
  const tabs = IN_PANE ? opened : [DASHBOARD_TAB, ...opened.filter((t) => t.key !== DASHBOARD_TAB.key)]
  const allowed = canOpen(page)
  const activeKey = allowed && page ? page.key : null
  const activeGroup = allowed && page ? page.group : null

  // 들어온 화면을 탭으로 열고, 그 안에서 바뀐 기간·검색 주소를 탭에 기억함
  const openTab = usePageTabsStore((s) => s.open)
  const { pathname, search, state } = location
  useLayoutEffect(() => {
    const info = pageOf(pathname, search)
    if (activeKey && info) openTab({ ...info, url: pathname + search, state })
  }, [activeKey, pathname, search, state, openTab])

  return { tabs, activeKey, activeGroup }
}

/** 탭 띠와 본문. 왼쪽(전체) 화면과 나란히 보기의 오른쪽 화면이 같이 씀 */
function PageArea({ tabs, activeKey }: { tabs: PageTab[]; activeKey: string | null }) {
  const wide = useWideContent()
  const splitting = useSplitStore((s) => s.url !== null) && !IN_PANE
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(Infinity)
  useScrollGuard()
  useUnsavedWarning()

  useLayoutEffect(() => {
    if (!splitting) return
    const measure = () => setWidth(ref.current!.offsetWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [splitting])

  // 폭이 1px 바뀔 때마다 모든 화면을 다시 그리지 않게, 배치가 바뀌는 폭을 넘을 때만 테마를 바꿈
  const step = !splitting ? Infinity : ([719, 767, 960, 1023].find((w) => width <= w) ?? Infinity)
  const contentTheme = useMemo(() => themeForWidth(step), [step])

  return (
    <ThemeProvider theme={contentTheme}>
      <Content ref={ref}>
        <PageTabBar tabs={tabs} activeKey={activeKey} />
        <Main className={wide ? 'is-wide' : undefined}>
          <PageTabOutlet activeKey={activeKey} />
          {/* 탭마다 주소가 달라, 주소별로 기억하면 탭을 옮겨도 보던 높이로 돌아감 */}
          <ScrollRestoration getKey={(l) => l.pathname + l.search} />
        </Main>
        <TabDropZone />
      </Content>
    </ThemeProvider>
  )
}

export function AdminLayout() {
  const { pathname, search } = useLocation()
  const page = pageOf(pathname, search)
  const blocked = !useIsServerAdmin() && !!page?.serverAdminOnly
  return (
    <ThemeProvider theme={adminTheme}>
      <Global styles={stableScrollbar} />
      {blocked ? <BlockedPage group={page.group} /> : IN_PANE ? <PaneLayout /> : <FullLayout />}
    </ThemeProvider>
  )
}

/** 권한이 없는 화면에 주소로 들어오면 그 메뉴의 첫 화면으로(메뉴 전체가 전용이면 대시보드로) 보내고 권한이 없다고 토스트로 안내함 */
function BlockedPage({ group }: { group: string }) {
  useEffect(() => toastNoPermission(), [])
  const wholeGroup = ADMIN_MENU.find((m) => m.to === group)?.serverAdminOnly
  return <Navigate to={wholeGroup ? '/admin' : group} replace />
}

/** 나란히 보기의 오른쪽 화면(iframe 안). 메뉴는 왼쪽에만 있음 */
function PaneLayout() {
  const { tabs, activeKey } = usePages()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()

  useEffect(() => sendToOther({ type: 'at', url: pathname + search }), [pathname, search])
  const onMessage = useEffectEvent((m: PaneMessage) => {
    if (m.type === 'open') navigate(m.tab.url, { state: m.tab.state })
  })
  useEffect(() => listenToOther((m) => onMessage(m)), [])

  return (
    <Shell className="is-pane">
      <PageArea tabs={tabs} activeKey={activeKey} />
    </Shell>
  )
}

function FullLayout() {
  const { user, signOut } = useSession()
  const { data } = useDashboardQuery()
  const narrow = useNarrow()
  const [collapsedPref, toggleCollapsed] = useCollapsedPreference()
  const collapsed = narrow || collapsedPref
  const { tabs, activeKey, activeGroup } = usePages()
  const isServerAdmin = useIsServerAdmin()

  // 나란히 보기의 오른쪽 화면이 보내는 말
  const navigate = useNavigate()
  const split = useSplitStore()
  const splitting = split.url !== null
  const openTab = usePageTabsStore((s) => s.open)
  const clearUser = useAuthStore((s) => s.clear)
  const expireUser = useAuthStore((s) => s.expire)
  const onMessage = useEffectEvent((m: PaneMessage) => {
    if (m.type === 'open') navigate(m.tab.url, { state: m.tab.state })
    if (m.type === 'at') split.setUrl(m.url)
    if (m.type === 'close') {
      m.tabs.forEach(openTab)
      split.end()
    }
    if (m.type === 'signedOut') {
      if (m.reason) expireUser(m.reason)
      else clearUser()
    }
  })
  useEffect(() => listenToOther((m) => onMessage(m)), [])

  /** 권한이 없는 메뉴도 숨기지 않고, 마우스를 올리면 ‘권한 없음’으로 바꿔 보여 줌 */
  const isBlocked = (item: { serverAdminOnly?: boolean }) => !!item.serverAdminOnly && !isServerAdmin
  const linkTo = (key: string, group = key) => menuLink(tabs, key, group)

  // 메뉴 목록은 여러 개를 함께 펼쳐 둘 수 있음. 다른 메뉴로 옮기면 그 메뉴도 펼치고, 펼쳐 둔 것은 그대로 둠
  const [openGroups, setGroupOpen] = useOpenGroups()
  const [openedFor, setOpenedFor] = useState<string | null>(null)
  if (openedFor !== activeGroup) {
    setOpenedFor(activeGroup)
    if (activeGroup) setGroupOpen(activeGroup, true)
  }

  // 펼친 목록이 길어 메뉴가 스크롤될 때, 고른 줄이 보이게
  const navRef = useRef<HTMLElement>(null)
  useEffect(() => {
    navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' })
  }, [activeKey])

  // 직접 펼친 목록이 메뉴 아래로 넘치면, 목록 끝까지 보이게 메뉴를 내림. 목록이 메뉴보다 길면 메뉴 이름이 맨 위에 오는 데까지만
  const justOpened = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const nav = navRef.current
    const group = justOpened.current
    justOpened.current = null
    if (!nav || !group) return
    const n = nav.getBoundingClientRect()
    const g = group.getBoundingClientRect()
    const above = g.top - n.top
    const delta = above < 0 ? above : Math.max(0, Math.min(above, g.bottom - n.bottom))
    if (delta === 0) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    nav.scrollBy({ top: delta, behavior: reduced ? 'auto' : 'smooth' })
  }, [openGroups])

  /** 접은 메뉴에서 옆에 뜬 목록 */
  const [flyout, setFlyout] = useState<{ group: string; top: number } | null>(null)
  const flyoutTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(flyoutTimer.current), [])
  const openFlyout = (m: MenuGroup) => (e: { currentTarget: HTMLElement }) => {
    window.clearTimeout(flyoutTimer.current)
    const top = e.currentTarget.getBoundingClientRect().top
    const height = flyoutHeight(m.children?.length ?? 0)
    setFlyout({ group: m.to, top: Math.max(8, Math.min(top, window.innerHeight - height - 8)) })
  }
  /** 접은 메뉴에서 아이콘을 누르면 첫 탭으로 감. 마우스를 올릴 수 없는 태블릿에서도 다른 탭을 고를 수 있게 옆 목록은 띄워 둠 */
  const goToFirstTab = (m: MenuGroup) => (e: { currentTarget: HTMLElement }) => {
    openFlyout(m)(e)
    const first = m.children?.[0]
    if (!first || first.to === activeKey) return
    if (isBlocked(m)) return toastNoPermission()
    const { to, state } = linkTo(first.to, m.to)
    navigate(to, { state })
  }
  const flyoutProps = (m: MenuGroup) => {
    if (!collapsed || !m.children) return {}
    const open = openFlyout(m)
    return {
      onMouseEnter: open,
      onFocus: open,
      // 목록으로 옮겨 가다 잠깐 벗어나도 닫히지 않게 조금 기다림
      onMouseLeave: () => {
        window.clearTimeout(flyoutTimer.current)
        flyoutTimer.current = window.setTimeout(() => setFlyout(null), FLYOUT_HIDE_DELAY)
      },
      onBlur: (e: FocusEvent<HTMLElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFlyout(null)
      },
      onKeyDown: (e: KeyboardEvent) => {
        if (e.key === 'Escape') setFlyout(null)
      },
    }
  }

  const subList = (m: MenuGroup) => (
    <SubList aria-label={`${m.label} 목록`}>
      {m.children?.map((c) => {
        const denied = isBlocked(m) || isBlocked(c)
        return (
          <li key={c.to}>
            <Link
              {...linkTo(c.to, m.to)}
              className={c.to === activeKey ? 'active' : undefined}
              aria-current={c.to === activeKey ? 'page' : undefined}
              aria-disabled={denied || undefined}
              onClick={(e) => {
                setFlyout(null)
                if (!denied) return
                e.preventDefault()
                toastNoPermission()
              }}
            >
              {c.label}
              {denied && <DeniedLabel />}
            </Link>
          </li>
        )
      })}
    </SubList>
  )

  const reviewTotal = data?.reviewPending.total ?? 0
  const { tip, show, hide } = useSidebarTip(collapsed)
  /** 이름표를 띄우는 줄에 붙이는 이벤트: 마우스와 키보드 둘 다 */
  const tipProps = (text: string, sub?: string) => ({
    onMouseEnter: show(text, sub),
    onFocus: show(text, sub),
    onMouseLeave: hide,
    onBlur: hide,
  })

  return (
    <Shell
      className={[collapsed && 'is-collapsed', splitting && 'is-split'].filter(Boolean).join(' ') || undefined}
      style={splitting ? ({ '--split': split.ratio } as CSSProperties) : undefined}
    >
      <Sidebar id="admin-sidebar" {...SCROLL_GUARD}>
        <BrandLink to="/admin" aria-label="제주여객자동차 관리팀 대시보드">
          <img src={logoUrl} alt="" />
          <span className="label">제주여객자동차</span>
        </BrandLink>
        <Nav ref={navRef} aria-label="관리팀 메뉴">
          {ADMIN_MENU.map((m) => {
            const active = m.to === activeGroup
            const open = !collapsed && !!m.children && openGroups.includes(m.to)
            const toggle = (e: { currentTarget: HTMLElement }) => {
              justOpened.current = open ? null : e.currentTarget.parentElement
              setGroupOpen(m.to, !open)
            }
            return (
              <Group key={m.to} {...flyoutProps(m)}>
                {m.children && m.param ? (
                  <ItemButton
                    type="button"
                    className={[active && 'active', open && 'is-open'].filter(Boolean).join(' ') || undefined}
                    aria-expanded={open || (collapsed && flyout?.group === m.to)}
                    onClick={(e) => {
                      if (collapsed) goToFirstTab(m)(e)
                      else toggle(e)
                    }}
                  >
                    <Icon name={m.icon} size={19} />
                    <span className="label">{m.label}</span>
                    {!collapsed && <Icon name="chevronDown" size={16} className="chevron" />}
                  </ItemButton>
                ) : (
                  <ItemLink
                    {...linkTo(m.to)}
                    // 딸린 화면을 보고 있고 목록이 펼쳐져 있으면 바탕은 그 줄에만
                    className={[active && 'active', open && activeKey !== m.to && 'is-open'].filter(Boolean).join(' ') || undefined}
                    aria-current={activeKey === m.to || (active && !m.children) ? 'page' : undefined}
                    onClick={(e) => {
                      if (!m.children) return
                      // 접은 메뉴: 마우스를 올릴 수 없는 태블릿에서도 딸린 화면을 고를 수 있게 옆 목록을 띄움
                      if (collapsed) openFlyout(m)(e)
                      else setGroupOpen(m.to, true)
                    }}
                    {...(m.children ? {} : tipProps(m.label, m.countKey === 'review' && reviewTotal > 0 ? `대기 ${reviewTotal}건` : undefined))}
                  >
                    <Icon name={m.icon} size={19} />
                    <span className="label">{m.label}</span>
                    {m.countKey === 'review' && data && reviewTotal > 0 && (
                      <>
                        <Count
                          className="count"
                          title={`검토 대기 ${reviewTotal}건 (확인 필요 ${data.reviewPending.blocked}건 · 승인 가능 ${reviewTotal - data.reviewPending.blocked}건)`}
                          aria-label={`검토 대기 ${reviewTotal}건, 이 중 확인 필요 ${data.reviewPending.blocked}건`}
                        >
                          {reviewTotal}
                        </Count>
                        <CountDot aria-hidden="true" />
                      </>
                    )}
                  </ItemLink>
                )}
                {m.children && !m.param && !collapsed && (
                  <ToggleButton type="button" aria-label={`${m.label} 목록`} aria-expanded={open} onClick={toggle}>
                    <Icon name="chevronDown" size={16} />
                  </ToggleButton>
                )}
                {open && subList(m)}
                {collapsed && flyout?.group === m.to && (
                  <Flyout data-menu-flyout style={{ top: flyout.top }}>
                    <div>
                      <strong>{m.label}</strong>
                      {subList(m)}
                    </div>
                  </Flyout>
                )}
              </Group>
            )
          })}
        </Nav>
        <SidebarFoot>
          <CollapseButton
            type="button"
            onClick={toggleCollapsed}
            aria-controls="admin-sidebar"
            aria-expanded={!collapsed}
            aria-label={collapsed ? '메뉴 펼치기' : '메뉴 접기'}
            {...tipProps('메뉴 펼치기')}
          >
            <Icon name="chevronsLeft" size={19} />
            <span className="label">메뉴 접기</span>
          </CollapseButton>
          <UserLine {...tipProps(user?.name ?? '', user ? ROLE_LABEL[user.role] : '')}>
            <Icon name="users" size={19} />
            <span className="label">
              <strong>{user?.name}</strong> {user && ROLE_LABEL[user.role]}
            </span>
          </UserLine>
          <FootButton type="button" onClick={signOut} {...tipProps('로그아웃')}>
            <Icon name="logout" size={19} />
            <span className="label">로그아웃</span>
          </FootButton>
        </SidebarFoot>
      </Sidebar>
      <Tip
        aria-hidden="true"
        className={[tip.visible && 'is-visible', tip.gliding && 'is-gliding'].filter(Boolean).join(' ') || undefined}
        style={{ top: tip.y }}
      >
        {tip.text}
        {tip.sub && <span className="sub">{tip.sub}</span>}
      </Tip>
      <PageArea tabs={tabs} activeKey={activeKey} />
      {splitting && <SplitPane />}
      <IdleWarningDialog onSignOut={signOut} />
    </Shell>
  )
}
