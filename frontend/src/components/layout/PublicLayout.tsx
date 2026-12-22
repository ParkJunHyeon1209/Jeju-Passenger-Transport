import styled from '@emotion/styled'
import { Outlet, ScrollRestoration, useLocation } from 'react-router'
import { Button, LinkButton } from '@/components/ui/Button'
import { HOME_BY_ROLE, useSession } from '@/hooks/useSession'
import { Brand } from './Brand'
import { ROLE_LABEL } from '@/types/domain'

const Shell = styled.div`
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => theme.colors.surface};
`

const Header = styled.header`
  position: sticky;
  top: 0;
  z-index: 10;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid ${({ theme }) => theme.colors.border};
`

const HeaderInner = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  max-width: ${({ theme }) => theme.layout.maxWidth};
  height: ${({ theme }) => theme.layout.headerHeight};
  margin: 0 auto;
  padding: 0 24px;

  ${({ theme }) => theme.breakpoints.mobile} {
    padding: 0 16px;
  }
`

const Right = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`

const Who = styled.span`
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};

  ${({ theme }) => theme.breakpoints.mobile} {
    display: none;
  }
`

const Main = styled.main`
  flex: 1;
  display: flex;
  flex-direction: column;
`

const Footer = styled.footer`
  padding: 20px 24px;
  text-align: center;
  ${({ theme }) => theme.typography.caption}
  color: ${({ theme }) => theme.colors.textMuted};
`

export function PublicLayout() {
  const { user, signOut } = useSession()
  const { pathname } = useLocation()

  // 헤더(로고·로그인 줄)는 로그인 화면에만. 시작 화면(/)과 404 화면에는 두지 않음
  const showHeader = pathname === '/login'

  return (
    <Shell>
      {showHeader && (
        <Header>
          <HeaderInner>
            <Brand />
            <Right>
              {user ? (
                <>
                  <Who>
                    {user.name} 님 · {user.role === 'MECHANIC' ? '정비팀' : ROLE_LABEL[user.role]}
                  </Who>
                  <LinkButton to={HOME_BY_ROLE[user.role]} size="sm">
                    내 화면
                  </LinkButton>
                  <Button size="sm" variant="ghost" icon="logout" onClick={signOut}>
                    로그아웃
                  </Button>
                </>
              ) : (
                <LinkButton to="/login" size="sm" variant="primary" icon="user">
                  로그인
                </LinkButton>
              )}
            </Right>
          </HeaderInner>
        </Header>
      )}
      <Main>
        <Outlet />
        <ScrollRestoration />
      </Main>
      {/* 시안(가상 데이터) 안내는 로그인 화면에만 */}
      {pathname === '/login' && <Footer>제주여객자동차 정비 부품 재고 관리 · 시안(가상 데이터)</Footer>}
    </Shell>
  )
}
