import styled from '@emotion/styled'
import { Fragment, useState } from 'react'
import { Icon, type IconName } from '@/components/ui/Icon'
import { LoginRequiredDialog } from '@/components/domain/LoginRequiredDialog'
import { useSession } from '@/hooks/useSession'
import type { Role } from '@/types/domain'

const Hero = styled.section`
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
  color: #fff;

  ${({ theme }) => theme.breakpoints.mobile} {
    ${({ theme }) => theme.typography.pageTitle}
  }
`

const Lead = styled.p`
  max-width: 620px;
  margin: 16px auto 0;
  ${({ theme }) => theme.typography.bodyLarge}
  color: rgba(255, 255, 255, 0.82);

  ${({ theme }) => theme.breakpoints.mobile} {
    ${({ theme }) => theme.typography.bodyLarge}
  }
`

const Choices = styled.div`
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 24px;
  max-width: 920px;
  margin: -80px auto 0;
  padding: 0 24px;

  ${({ theme }) => theme.breakpoints.mobile} {
    grid-template-columns: 1fr;
    gap: 16px;
    padding: 0 16px;
  }
`

const Choice = styled.button<{ $tone: 'mechanic' | 'admin' }>`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 14px;
  padding: 32px;
  border: 2px solid transparent;
  border-radius: 18px;
  background: #fff;
  box-shadow: ${({ theme }) => theme.shadow.raised};
  text-align: left;
  transition:
    transform 0.15s,
    border-color 0.15s;

  &:hover {
    transform: translateY(-3px);
    border-color: ${({ theme, $tone }) => ($tone === 'mechanic' ? theme.chart.out : theme.colors.primary)};
  }

  &:focus-visible {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary};
  }

  &:disabled {
    cursor: progress;
  }

  ${({ theme }) => theme.breakpoints.mobile} {
    padding: 24px;
  }
`

const ChoiceIcon = styled.span<{ $tone: 'mechanic' | 'admin' }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  border-radius: 18px;
  background: ${({ $tone }) => ($tone === 'mechanic' ? '#fff1e8' : '#e7f1fa')};
  color: ${({ $tone }) => ($tone === 'mechanic' ? '#c2531b' : '#0067b1')};
`

const ChoiceTitle = styled.span`
  display: flex;
  align-items: baseline;
  gap: 10px;
  ${({ theme }) => theme.typography.pageTitle}
  color: ${({ theme }) => theme.colors.text};

  small {
    ${({ theme }) => theme.typography.label}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

const ChoiceText = styled.span`
  ${({ theme }) => theme.typography.bodyLarge}
  color: ${({ theme }) => theme.colors.textBody};
`

const Chips = styled.span`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`

const Chip = styled.span`
  padding: 4px 10px;
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.surface};
  border: 1px solid ${({ theme }) => theme.colors.border};
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.text};
`

const Go = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  ${({ theme }) => theme.typography.rowTitle}
  color: ${({ theme }) => theme.colors.primary};
`

const Flow = styled.section`
  max-width: 920px;
  margin: 56px auto 24px;
  padding: 0 24px;

  h2 {
    margin: 0 0 16px;
    ${({ theme }) => theme.typography.rowTitle}
    color: ${({ theme }) => theme.colors.textBody};
    text-align: center;
  }
`

const Steps = styled.ol`
  display: flex;
  align-items: stretch;
  gap: 8px;

  ${({ theme }) => theme.breakpoints.mobile} {
    flex-direction: column;
  }
`

const Step = styled.li`
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 16px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: #fff;
  border: 1px solid ${({ theme }) => theme.colors.border};

  strong {
    display: flex;
    align-items: center;
    gap: 6px;
    ${({ theme }) => theme.typography.rowTitle}
    color: ${({ theme }) => theme.colors.text};
  }

  span {
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
  }
`

const Arrow = styled.li`
  display: flex;
  align-items: center;
  color: ${({ theme }) => theme.colors.textMuted};

  ${({ theme }) => theme.breakpoints.mobile} {
    justify-content: center;
    transform: rotate(90deg);
  }
`

const CHOICES: {
  role: Role
  tone: 'mechanic' | 'admin'
  icon: IconName
  title: string
  device: string
  text: string
  features: string[]
}[] = [
  {
    role: 'MECHANIC',
    tone: 'mechanic',
    icon: 'wrench',
    title: '정비팀',
    device: '휴대폰 화면',
    text: '입고·출고 서류를 사진으로 찍어 등록하고, 근무조를 마감합니다.',
    features: ['입고 등록', '출고 등록', '근무조 마감', '부족·음수 재고'],
  },
  {
    role: 'ADMIN',
    tone: 'admin',
    icon: 'chart',
    title: '관리팀',
    device: 'PC 화면',
    text: 'AI가 읽은 문서를 검토·승인하고, 재고와 결산을 관리합니다.',
    features: ['대시보드', '문서 검토·승인', '재고 현황', '정비원별 현황', '결산·증빙'],
  },
]

const FLOW: { icon: IconName; title: string; text: string }[] = [
  { icon: 'camera', title: '사진 등록', text: '정비원이 서류를 찍어 올림' },
  { icon: 'sparkle', title: 'AI 판독', text: '품목·수량·단가를 읽고 표준 코드에 연결' },
  { icon: 'clipboard', title: '검토·승인', text: '관리팀이 확인이 필요한 줄을 고친 뒤 승인' },
  { icon: 'package', title: '재고 반영', text: '승인한 문서만 재고에 들어감' },
]

export function LandingPage() {
  const { enterAs, goLogin } = useSession()
  // 로그인하지 않고 고른 역할. 있으면 ‘로그인 후 이용해주세요’ 창을 띄움
  const [pendingRole, setPendingRole] = useState<Role | null>(null)

  return (
    <>
      <Hero>
        <Eyebrow>
          <Icon name="bus" size={16} />
          버스 정비 부품 재고 관리 서비스
        </Eyebrow>
        <Title>
          제주여객자동차
          <br />
          정비 부품 재고 관리
        </Title>
        <Lead>서류 사진 한 장으로 입고·출고를 등록하고, 관리팀이 승인한 문서만 재고에 반영합니다.</Lead>
      </Hero>

      <Choices>
        {CHOICES.map((c) => (
          <Choice key={c.role} $tone={c.tone} onClick={() => enterAs(c.role) || setPendingRole(c.role)}>
            <ChoiceIcon $tone={c.tone}>
              <Icon name={c.icon} size={32} />
            </ChoiceIcon>
            <ChoiceTitle>
              {c.title}
              <small>{c.device}</small>
            </ChoiceTitle>
            <ChoiceText>{c.text}</ChoiceText>
            <Chips>
              {c.features.map((f) => (
                <Chip key={f}>{f}</Chip>
              ))}
            </Chips>
            <Go>
              {c.title} 화면으로
              <Icon name="chevronRight" size={18} />
            </Go>
          </Choice>
        ))}
      </Choices>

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
                <strong>
                  <Icon name={step.icon} size={18} />
                  {step.title}
                </strong>
                <span>{step.text}</span>
              </Step>
            </Fragment>
          ))}
        </Steps>
      </Flow>

      <LoginRequiredDialog
        open={pendingRole !== null}
        onConfirm={() => pendingRole && goLogin(pendingRole)}
        onClose={() => setPendingRole(null)}
      />
    </>
  )
}
