import styled from '@emotion/styled'
import type { ReactNode } from 'react'

export const Card = styled.section`
  background: ${({ theme }) => theme.colors.background};
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};
  box-shadow: ${({ theme }) => theme.shadow.card};
  min-width: 0;
`

const Header = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px 0;
`

const TitleWrap = styled.div`
  min-width: 0;
`

const Title = styled.h2`
  margin: 0;
  font-size: 16px;
  font-weight: 700;
`

const Description = styled.p`
  margin: 2px 0 0;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.textSub};
`

const Actions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
`

export const CardBody = styled.div`
  padding: 16px 20px 20px;
`

interface CardHeaderProps {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  /** 제목 요소 id. 표·차트의 aria-labelledby로 씀 */
  id?: string
}

export function CardHeader({ title, description, actions, id }: CardHeaderProps) {
  return (
    <Header>
      <TitleWrap>
        <Title id={id}>{title}</Title>
        {description && <Description>{description}</Description>}
      </TitleWrap>
      {actions && <Actions>{actions}</Actions>}
    </Header>
  )
}

/* ---------- 페이지 머리 ---------- */

const PageHead = styled.div`
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 20px;
`

const PageTitle = styled.h1`
  margin: 0;
  font-size: 24px;
  font-weight: 800;
  letter-spacing: -0.02em;
`

const PageDescription = styled.p`
  margin: 4px 0 0;
  font-size: 14px;
  color: ${({ theme }) => theme.colors.textSub};
`

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <PageHead>
      <div>
        <PageTitle>{title}</PageTitle>
        {description && <PageDescription>{description}</PageDescription>}
      </div>
      {actions && <Actions>{actions}</Actions>}
    </PageHead>
  )
}
