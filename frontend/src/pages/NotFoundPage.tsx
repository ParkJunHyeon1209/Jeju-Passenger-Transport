import styled from '@emotion/styled'
import { LinkButton } from '@/components/ui/Button'

// 헤더 아래 남은 공간 전체를 차지해 카드를 위아래·좌우 가운데에 둠
const Wrap = styled.section`
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px 20px;
`

const Panel = styled.div`
  width: 100%;
  max-width: 560px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 56px 40px;
  text-align: center;
  background: ${({ theme }) => theme.colors.background};
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.lg};
  box-shadow: ${({ theme }) => theme.shadow.raised};

  ${({ theme }) => theme.breakpoints.mobile} {
    padding: 40px 24px;
  }
`

const Code = styled.p`
  margin: 0;
  font-size: 72px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.04em;
  color: ${({ theme }) => theme.colors.primary};
`

const Title = styled.h1`
  margin: 0;
  ${({ theme }) => theme.typography.display}

  ${({ theme }) => theme.breakpoints.mobile} {
    ${({ theme }) => theme.typography.pageTitle}
  }
`

const Desc = styled.p`
  margin: 0 0 8px;
  ${({ theme }) => theme.typography.sectionTitle}
  font-weight: 400;
  color: ${({ theme }) => theme.colors.textBody};
`

export function NotFoundPage() {
  return (
    <Wrap>
      <Panel>
        <Code aria-hidden="true">404</Code>
        <Title>페이지를 찾을 수 없습니다</Title>
        <Desc>주소가 바뀌었거나 없는 화면입니다.</Desc>
        <LinkButton to="/" variant="primary" size="lg">
          첫 화면으로
        </LinkButton>
      </Panel>
    </Wrap>
  )
}
