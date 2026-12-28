import styled from '@emotion/styled'
import { Navigate, useLocation } from 'react-router'
import logoUrl from '@/assets/logo.svg'
import { LoginCard } from '@/components/domain/LoginCard'
import { pageAfterLogin } from '@/hooks/useSession'
import { useAuthStore } from '@/stores/useAuthStore'

// 위·아래 여백을 같게: 화면이 남으면 위(파란 영역)와 아래(BottomSpace)가 똑같이 늘어남
const Page = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
`

const Hero = styled.section`
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  padding: 64px 24px 120px;
  background: linear-gradient(160deg, #0067b1 0%, #004f88 60%, #0f2a43 100%);
  color: #fff;
  text-align: center;

  ${({ theme }) => theme.breakpoints.mobile} {
    padding: 40px 16px 96px;
  }
`

const Eyebrow = styled.p`
  display: inline-flex;
  align-self: center;
  align-items: center;
  gap: 10px;
  margin: 0 0 20px;
  padding: 10px 20px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  ${({ theme }) => theme.typography.label}
  font-size: 22px;

  img {
    width: 28px;
    height: 28px;
  }

  ${({ theme }) => theme.breakpoints.mobile} {
    gap: 8px;
    margin-bottom: 16px;
    padding: 8px 16px;
    font-size: 16px;

    img {
      width: 22px;
      height: 22px;
    }
  }
`

const Title = styled.h1`
  margin: 0;
  ${({ theme }) => theme.typography.display}
  /* 첫 화면 간판이라 PC에서는 큰 제목(36px)보다 더 크게. 모바일은 36px까지, 좁으면 한 줄에 들어가게 줄임 */
  font-size: 52px;
  white-space: nowrap;
  color: #fff;

  ${({ theme }) => theme.breakpoints.mobile} {
    font-size: min(${({ theme }) => theme.typeScale.display.size}px, 10vw);
  }
`

// 파란 영역에 걸쳐 올라오는 로그인 카드
const LoginSlot = styled.div`
  display: flex;
  justify-content: center;
  width: 100%;
  margin: -80px auto 0;
  padding: 0 24px;

  form {
    max-width: 440px;
    border: none;
    box-shadow: ${({ theme }) => theme.shadow.raised};
  }

  ${({ theme }) => theme.breakpoints.mobile} {
    padding: 0 16px;

    form {
      padding: 24px;
    }
  }
`

const BottomSpace = styled.div`
  flex: 1;
  padding-bottom: 64px;

  ${({ theme }) => theme.breakpoints.mobile} {
    padding-bottom: 40px;
  }
`

/** 보호된 화면에서 넘어올 때 가져오는 값. next는 로그인 뒤 돌아갈 주소 */
export type LandingState = { next?: string } | null

export function LandingPage() {
  const user = useAuthStore((s) => s.user)
  const next = (useLocation().state as LandingState)?.next
  // 이미 로그인했으면 첫 화면 대신 자기 역할 화면으로
  if (user) return <Navigate to={pageAfterLogin(user.role, next)} replace />

  return (
    <Page>
      <Hero>
        <Eyebrow>
          <img src={logoUrl} alt="" />
          버스 정비 부품 재고 관리 서비스
        </Eyebrow>
        <Title>제주여객자동차 정비고</Title>
      </Hero>

      <LoginSlot>
        <LoginCard next={next} />
      </LoginSlot>

      <BottomSpace />
    </Page>
  )
}
