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
  ${({ theme }) => theme.typography.cardTitle}
`

const Description = styled.p`
  margin: 2px 0 0;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textBody};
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

/** 좁은 화면에서 버튼이 화면 밖으로 나가지 않게 아랫줄로 넘김 */
const PageActions = styled(Actions)`
  flex-shrink: 1;
  flex-wrap: wrap;
`

const PageTitle = styled.h1`
  margin: 0;
  ${({ theme }) => theme.typography.pageTitle}
`

const PageDescription = styled.p`
  margin: 4px 0 0;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};
`

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <PageHead>
      <div>
        <PageTitle>{title}</PageTitle>
        {description && <PageDescription>{description}</PageDescription>}
      </div>
      {actions && <PageActions>{actions}</PageActions>}
    </PageHead>
  )
}
