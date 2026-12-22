import { ThemeProvider } from '@emotion/react'
import styled from '@emotion/styled'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, NavLink, Outlet, ScrollRestoration, useMatches } from 'react-router'
import { useDashboardQuery } from '@/api/queries'
import { Icon, type IconName } from '@/components/ui/Icon'
import { useSession } from '@/hooks/useSession'
import logoUrl from '@/assets/logo.svg'
import { adminTheme } from '@/styles/theme'
import { ROLE_LABEL } from '@/types/domain'

/** 관리팀 화면: PC 기준. 왼쪽 메뉴(PRD 6장: 대시보드, 검토, 재고 현황, 정비원별 현황, 장부, DB 관리, 설정) */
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

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`

const Sidebar = styled.aside`
  position: sticky;
  top: 0;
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

const Nav = styled.nav`
  display: flex;
  flex-direction: column;
  gap: 2px;
`

const Item = styled(NavLink)`
  ${rowBase}
  border-radius: ${({ theme }) => theme.radius.sm};
  ${({ theme }) => theme.typography.body}
  color: rgba(255, 255, 255, 0.72);
  transition:
    background-color 150ms ease,
    color 150ms ease;

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
  }

  &.active {
    background: ${({ theme }) => theme.colors.navActiveBg};
    color: ${({ theme }) => theme.colors.accent};
    font-weight: 700;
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
  color: ${({ theme }) => theme.colors.text};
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
  color: rgba(255, 255, 255, 0.72);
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
  min-width: 0;
  display: flex;
  flex-direction: column;
`

/** 메뉴 아래 로그인한 사람: 이름 굵게 + 관리팀 */
const UserLine = styled.div`
  ${rowBase}
  height: 36px;
  ${({ theme }) => theme.typography.body}
  color: rgba(255, 255, 255, 0.72);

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

  &.is-wide {
    max-width: none;
    padding: 28px ${WIDE_GUTTER}px;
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

const MENU: { to: string; label: string; icon: IconName; end?: boolean; countKey?: 'review'; serverAdminOnly?: boolean }[] = [
  { to: '/admin', label: '대시보드', icon: 'chart', end: true },
  { to: '/admin/review', label: '검토', icon: 'clipboard', countKey: 'review' },
  { to: '/admin/stock', label: '재고 현황', icon: 'package' },
  { to: '/admin/mechanics', label: '정비원별 현황', icon: 'users' },
  { to: '/admin/books', label: '장부', icon: 'book' },
  { to: '/admin/db', label: 'DB 관리', icon: 'database' },
  { to: '/admin/settings', label: '설정', icon: 'settings', serverAdminOnly: true },
]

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

export function AdminLayout() {
  const { user, signOut } = useSession()
  const { data } = useDashboardQuery()
  const narrow = useNarrow()
  const wide = useWideContent()
  const [collapsedPref, toggleCollapsed] = useCollapsedPreference()
  const collapsed = narrow || collapsedPref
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
    <ThemeProvider theme={adminTheme}>
      <Shell className={collapsed ? 'is-collapsed' : undefined}>
        <Sidebar id="admin-sidebar">
          <BrandLink to="/admin" aria-label="제주여객자동차 관리팀 대시보드">
            <img src={logoUrl} alt="" />
            <span className="label">제주여객자동차</span>
          </BrandLink>
          <Nav aria-label="관리팀 메뉴">
            {MENU.filter((m) => !m.serverAdminOnly || user?.role === 'SERVER_ADMIN').map((m) => (
              <Item
                key={m.to}
                to={m.to}
                end={m.end}
                {...tipProps(m.label, m.countKey === 'review' && reviewTotal > 0 ? `대기 ${reviewTotal}건` : undefined)}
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
              </Item>
            ))}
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
        <Content>
          <Main className={wide ? 'is-wide' : undefined}>
            <Outlet />
            <ScrollRestoration />
          </Main>
        </Content>
      </Shell>
    </ThemeProvider>
  )
}
