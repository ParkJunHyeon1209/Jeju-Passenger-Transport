import styled from '@emotion/styled'
import { NavLink, Outlet, ScrollRestoration } from 'react-router'
import { useCurrentShiftQuery } from '@/api/queries'
import { Button } from '@/components/ui/Button'
import { Icon, type IconName } from '@/components/ui/Icon'
import { useSession } from '@/hooks/useSession'
import { SHIFT_LABEL } from '@/types/domain'
import { Brand } from './Brand'

/** 정비원 화면: 휴대폰 한 손 사용 기준. PC에서는 가운데 휴대폰 폭으로 보여 줌 */
const Backdrop = styled.div`
  min-height: 100vh;
  background: ${({ theme }) => theme.colors.canvas};
`

const Phone = styled.div`
  position: relative;
  max-width: ${({ theme }) => theme.layout.mobileWidth};
  min-height: 100vh;
  margin: 0 auto;
  background: ${({ theme }) => theme.colors.surface};
  box-shadow: 0 0 0 1px ${({ theme }) => theme.colors.border};
  padding-bottom: 76px;
`

const Top = styled.header`
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 56px;
  padding: 0 12px 0 16px;
  background: ${({ theme }) => theme.colors.primary};
  color: #fff;
`

const Who = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;

  button {
    color: rgba(255, 255, 255, 0.85);
  }

  button:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.12);
    color: #fff;
  }

  /* 파랑 헤더 위에서는 흰 포커스 링 */
  button:focus-visible {
    outline-color: #fff;
    outline-offset: 1px;
  }
`

const Main = styled.main`
  padding: 16px;
`

const Tabbar = styled.nav`
  position: fixed;
  bottom: 0;
  left: 50%;
  z-index: 10;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  width: 100%;
  max-width: ${({ theme }) => theme.layout.mobileWidth};
  height: 64px;
  transform: translateX(-50%);
  background: #fff;
  border-top: 1px solid ${({ theme }) => theme.colors.border};
  padding-bottom: env(safe-area-inset-bottom);
`

const Tab = styled(NavLink)`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  font-size: 11px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.textMuted};

  &.active {
    color: ${({ theme }) => theme.colors.primary};
  }
`

const TABS: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/mechanic', label: '홈', icon: 'home', end: true },
  { to: '/mechanic/history', label: '등록 내역', icon: 'list' },
  { to: '/mechanic/closing', label: '근무조 마감', icon: 'calendarCheck' },
  { to: '/mechanic/stock', label: '부족 재고', icon: 'package' },
]

export function MechanicLayout() {
  const { user, signOut } = useSession()
  const { data: shift } = useCurrentShiftQuery()

  return (
    <Backdrop>
      <Phone>
        <Top>
          <Brand to="/mechanic" inverse compact />
          <Who>
            <span>
              {user?.name} · {shift ? SHIFT_LABEL[shift.shiftType] : ''}
            </span>
            <Button size="sm" variant="ghost" onClick={signOut} aria-label="로그아웃">
              <Icon name="logout" size={18} />
            </Button>
          </Who>
        </Top>
        <Main>
          <Outlet />
          <ScrollRestoration />
        </Main>
        <Tabbar aria-label="정비원 메뉴">
          {TABS.map((tab) => (
            <Tab key={tab.to} to={tab.to} end={tab.end}>
              <Icon name={tab.icon} size={22} />
              {tab.label}
            </Tab>
          ))}
        </Tabbar>
      </Phone>
    </Backdrop>
  )
}
