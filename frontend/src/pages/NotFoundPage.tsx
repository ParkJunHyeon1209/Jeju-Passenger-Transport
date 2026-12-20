import styled from '@emotion/styled'
import { LinkButton } from '@/components/ui/Button'

const Wrap = styled.section`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 80px 20px;
  text-align: center;

  h1 {
    margin: 0;
    ${({ theme }) => theme.typography.pageTitle}
  }

  p {
    margin: 0;
    color: ${({ theme }) => theme.colors.textBody};
  }
`

export function NotFoundPage() {
  return (
    <Wrap>
      <h1>페이지를 찾을 수 없습니다</h1>
      <p>주소가 바뀌었거나 없는 화면입니다.</p>
      <LinkButton to="/" variant="primary">
        첫 화면으로
      </LinkButton>
    </Wrap>
  )
}
