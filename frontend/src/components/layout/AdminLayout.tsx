import { ThemeProvider } from '@emotion/react'
import styled from '@emotion/styled'
import { Link, NavLink, Outlet, ScrollRestoration } from 'react-router'
import { useDashboardQuery } from '@/api/queries'
import { Icon, type IconName } from '@/components/ui/Icon'
import { useSession } from '@/hooks/useSession'
import { adminTheme } from '@/styles/theme'

/** 관리팀 화면: PC 기준. 왼쪽 메뉴(PRD 6장: 대시보드, 검토, 재고 현황, 정비원별 현황, 장부, DB 관리, 설정) */
/** 본문 최대 폭. 넓은 화면에서는 가운데 정렬 */
const CONTENT_MAX = 1320

const Shell = styled.div`
  display: grid;
  grid-template-columns: ${({ theme }) => theme.layout.sidebarWidth} 1fr;
  min-height: 100vh;
  /* 본문 바탕은 가장 옅은 회색. 표 머리·건수 칸(surface)과 구분되게 */
  background: ${({ theme }) => theme.colors.canvas};
  /* 관리팀 화면의 기본 글씨(따로 위계를 안 준 글자)도 관리팀 본문 크기로 */
  ${({ theme }) => theme.typography.body}

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: 72px 1fr;
  }
`

const Sidebar = styled.aside`
  position: sticky;
  top: 0;
  display: flex;
  flex-direction: column;
  height: 100vh;
  padding: 16px 12px;
  background: ${({ theme }) => theme.colors.primary};
  color: ${({ theme }) => theme.colors.sidebarText};
`

/** 메뉴 위 서비스 이름: 시안처럼 로고 없이 글자만. 좁은 화면(아이콘 메뉴)에서는 버스 아이콘만 */
const BrandLink = styled(Link)`
  display: flex;
  align-items: center;
  min-height: 36px;
  padding: 4px 12px 20px;
  ${({ theme }) => theme.typography.cardTitle}
  font-weight: 800;
  letter-spacing: -0.01em;
  color: ${({ theme }) => theme.colors.sidebarText};

  .mark {
    display: none;
  }

  ${({ theme }) => theme.breakpoints.tablet} {
    justify-content: center;
    padding: 4px 0 20px;

    .label {
      display: none;
    }

    .mark {
      display: inline-flex;
    }
  }
`

const Nav = styled.nav`
  display: flex;
  flex-direction: column;
  gap: 2px;
`

const Item = styled(NavLink)`
  display: flex;
  align-items: center;
  gap: 10px;
  height: 42px;
  padding: 0 12px;
  border-radius: ${({ theme }) => theme.radius.sm};
  ${({ theme }) => theme.typography.body}
  color: rgba(255, 255, 255, 0.72);

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
  }

  &.active {
    background: ${({ theme }) => theme.colors.navActiveBg};
    color: ${({ theme }) => theme.colors.accent};
    font-weight: 700;
  }

  ${({ theme }) => theme.breakpoints.tablet} {
    justify-content: center;
    padding: 0;

    .label,
    .count {
      display: none;
    }
  }
`

const Count = styled.span`
  margin-left: auto;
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

const SidebarFoot = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
`

const LogoutButton = styled.button`
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 42px;
  padding: 0 12px;
  border: none;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: transparent;
  ${({ theme }) => theme.typography.body}
  color: rgba(255, 255, 255, 0.72);

  &:hover {
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
  }

  &:focus-visible {
    outline: 2px solid rgba(255, 255, 255, 0.6);
  }

  ${({ theme }) => theme.breakpoints.tablet} {
    justify-content: center;
    padding: 0;

    .label {
      display: none;
    }
  }
`

const Content = styled.div`
  min-width: 0;
  display: flex;
  flex-direction: column;
`

/** 메뉴 아래 로그인한 사람: 이름 굵게 + 관리팀 */
const UserLine = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 32px;
  padding: 0 12px;
  ${({ theme }) => theme.typography.body}
  color: rgba(255, 255, 255, 0.72);

  strong {
    color: ${({ theme }) => theme.colors.sidebarText};
  }

  ${({ theme }) => theme.breakpoints.tablet} {
    justify-content: center;
    padding: 0;

    .label {
      display: none;
    }
  }
`

const Main = styled.main`
  flex: 1;
  width: 100%;
  max-width: ${CONTENT_MAX}px;
  margin: 0 auto;
  padding: 28px;
`

const MENU: { to: string; label: string; icon: IconName; end?: boolean; countKey?: 'review' }[] = [
  { to: '/admin', label: '대시보드', icon: 'chart', end: true },
  { to: '/admin/review', label: '검토', icon: 'clipboard', countKey: 'review' },
  { to: '/admin/stock', label: '재고 현황', icon: 'package' },
  { to: '/admin/mechanics', label: '정비원별 현황', icon: 'users' },
  { to: '/admin/books', label: '장부', icon: 'book' },
  { to: '/admin/db', label: 'DB 관리', icon: 'database' },
  { to: '/admin/settings', label: '설정', icon: 'settings' },
]

export function AdminLayout() {
  const { user, signOut } = useSession()
  const { data } = useDashboardQuery()

  return (
    <ThemeProvider theme={adminTheme}>
      <Shell>
        <Sidebar>
          <BrandLink to="/admin" aria-label="제주여객자동차 관리팀 대시보드">
            <span className="label">제주여객자동차</span>
            <Icon className="mark" name="bus" size={22} />
          </BrandLink>
          <Nav aria-label="관리팀 메뉴">
            {MENU.map((m) => (
              <Item key={m.to} to={m.to} end={m.end} title={m.label}>
                <Icon name={m.icon} size={19} />
                <span className="label">{m.label}</span>
                {m.countKey === 'review' && data && data.reviewPending.total > 0 && (
                  <Count
                    className="count"
                    title={`검토 대기 ${data.reviewPending.total}건 (확인 필요 ${data.reviewPending.blocked}건 · 승인 가능 ${data.reviewPending.total - data.reviewPending.blocked}건)`}
                    aria-label={`검토 대기 ${data.reviewPending.total}건, 이 중 확인 필요 ${data.reviewPending.blocked}건`}
                  >
                    {data.reviewPending.total}
                  </Count>
                )}
              </Item>
            ))}
          </Nav>
          <SidebarFoot>
            <UserLine title={`${user?.name ?? ''} 관리팀`}>
              <Icon name="users" size={19} />
              <span className="label">
                <strong>{user?.name}</strong> 관리팀{user?.isServerAdmin ? ' · 서버 관리' : ''}
              </span>
            </UserLine>
            <LogoutButton type="button" onClick={signOut} title="로그아웃">
              <Icon name="logout" size={19} />
              <span className="label">로그아웃</span>
            </LogoutButton>
          </SidebarFoot>
        </Sidebar>
        <Content>
          <Main>
            <Outlet />
            <ScrollRestoration />
          </Main>
        </Content>
      </Shell>
    </ThemeProvider>
  )
}
