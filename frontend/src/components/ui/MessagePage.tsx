import styled from '@emotion/styled'
import type { ReactNode } from 'react'

// 헤더 아래 남은 공간 전체를 차지해 카드를 위아래·좌우 가운데에 둠.
// 본문이 flex가 아닌 관리팀 레이아웃은 남은 높이를 --fill-height로 알려 줌
const Wrap = styled.section`
  flex: 1;
  min-height: var(--fill-height, auto);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px 20px;
`

const Panel = styled.div`
  container-type: inline-size;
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

// 단추 폭은 모두 가장 넓은 단추에 맞춤. 카드가 좁으면(휴대폰) 위아래로 놓음
const Actions = styled.div`
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  gap: 8px;

  @container (max-width: 359px) {
    grid-auto-flow: row;
  }
`

interface MessagePageProps {
  /** 제목 위에 크게 보일 글자(404 등) */
  code?: string
  title: string
  description: string
  /** 아래에 둘 단추 */
  children: ReactNode
  /** 레이아웃 없이 이 안내만 보일 때. 화면 전체의 가운데에 둠 */
  fullScreen?: boolean
}

/** 화면 대신 안내 하나만 보여 주는 카드(없는 주소, 화면 오류) */
export function MessagePage({ code, title, description, children, fullScreen = false }: MessagePageProps) {
  return (
    <Wrap style={fullScreen ? { minHeight: '100dvh' } : undefined}>
      <Panel>
        {code && <Code aria-hidden="true">{code}</Code>}
        <Title>{title}</Title>
        <Desc>{description}</Desc>
        <Actions>{children}</Actions>
      </Panel>
    </Wrap>
  )
}
