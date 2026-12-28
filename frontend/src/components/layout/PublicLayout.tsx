import styled from '@emotion/styled'
import { Outlet, ScrollRestoration } from 'react-router'

const Main = styled.main`
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => theme.colors.surface};
`

/** 로그인하지 않아도 보이는 화면(첫 화면·404) */
export function PublicLayout() {
  return (
    <Main>
      <Outlet />
      <ScrollRestoration />
    </Main>
  )
}
