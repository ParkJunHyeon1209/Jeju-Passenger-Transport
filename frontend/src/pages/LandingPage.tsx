import styled from '@emotion/styled'
import { Fragment } from 'react'
import { Navigate } from 'react-router'
import logoUrl from '@/assets/logo.svg'
import { LoginCard } from '@/components/domain/LoginCard'
import { Icon, type IconName } from '@/components/ui/Icon'
import { HOME_BY_ROLE } from '@/hooks/useSession'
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
  gap: 6px;
  margin: 0 0 16px;
  padding: 6px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  ${({ theme }) => theme.typography.label}
`

const Title = styled.h1`
  margin: 0;
  ${({ theme }) => theme.typography.display}
  /* 첫 화면 간판이라 PC에서는 큰 제목(36px)보다 더 크게. 모바일은 36px 그대로 */
  font-size: 52px;
  color: #fff;

  ${({ theme }) => theme.breakpoints.mobile} {
    font-size: ${({ theme }) => theme.typeScale.display.size}px;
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

const Flow = styled.section`
  width: 100%;
  max-width: 920px;
  margin: 56px auto 0;
  padding: 0 24px;

  ${({ theme }) => theme.breakpoints.mobile} {
    padding: 0 16px;
  }

  h2 {
    margin: 0 0 16px;
    ${({ theme }) => theme.typography.rowTitle}
    color: ${({ theme }) => theme.colors.textBody};
    text-align: center;

    ${({ theme }) => theme.breakpoints.mobile} {
      margin-bottom: 10px;
      ${({ theme }) => theme.typography.label}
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

const Steps = styled.ol`
  display: flex;
  align-items: stretch;
  gap: 8px;

  ${({ theme }) => theme.breakpoints.mobile} {
    flex-direction: column;
    gap: 4px;
  }
`

const Step = styled.li`
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 20px 16px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: #fff;
  border: 1px solid ${({ theme }) => theme.colors.border};
  ${({ theme }) => theme.typography.sectionTitle}
  color: ${({ theme }) => theme.colors.text};

  ${({ theme }) => theme.breakpoints.mobile} {
    gap: 6px;
    padding: 10px 12px;
    ${({ theme }) => theme.typography.bodyStrong}

    svg {
      width: 18px;
      height: 18px;
    }
  }
`

const Arrow = styled.li`
  display: flex;
  align-items: center;
  color: ${({ theme }) => theme.colors.textMuted};

  ${({ theme }) => theme.breakpoints.mobile} {
    justify-content: center;

    svg {
      width: 16px;
      height: 16px;
      transform: rotate(90deg);
    }
  }
`

const FLOW: { icon: IconName; title: string }[] = [
  { icon: 'camera', title: '사진 등록' },
  { icon: 'sparkle', title: 'AI 판독' },
  { icon: 'clipboard', title: '검토·승인' },
  { icon: 'package', title: '재고 반영' },
]

export function LandingPage() {
  const user = useAuthStore((s) => s.user)
  // 이미 로그인했으면 첫 화면 대신 자기 역할 화면으로
  if (user) return <Navigate to={HOME_BY_ROLE[user.role]} replace />

  return (
    <Page>
      <Hero>
        <Eyebrow>
          <img src={logoUrl} alt="" width={20} height={20} />
          버스 정비 부품 재고 관리 서비스
        </Eyebrow>
        <Title>
          제주여객자동차
          <br />
          정비고
        </Title>
      </Hero>

      <LoginSlot>
        <LoginCard />
      </LoginSlot>

      <Flow aria-labelledby="flow-title">
        <h2 id="flow-title">문서가 재고가 되기까지</h2>
        <Steps>
          {FLOW.map((step, i) => (
            <Fragment key={step.title}>
              {i > 0 && (
                <Arrow aria-hidden="true">
                  <Icon name="chevronRight" />
                </Arrow>
              )}
              <Step>
                <Icon name={step.icon} size={22} />
                {step.title}
              </Step>
            </Fragment>
          ))}
        </Steps>
      </Flow>
      <BottomSpace />

    </Page>
  )
}
