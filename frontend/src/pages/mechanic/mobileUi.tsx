import styled from '@emotion/styled'
import { Link } from 'react-router'

/** 정비원 화면 공통 조각. 장갑 낀 손으로도 누르기 쉽게 버튼·줄 높이를 48px 이상으로 둠 */

export const Stack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
`

export const MobileTitle = styled.h1`
  margin: 4px 0 0;
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.02em;
`

export const MobileLead = styled.p`
  margin: 4px 0 0;
  font-size: 14px;
  color: ${({ theme }) => theme.colors.textSub};
`

export const Panel = styled.section`
  padding: 16px;
  border-radius: ${({ theme }) => theme.radius.lg};
  background: #fff;
  border: 1px solid ${({ theme }) => theme.colors.border};
`

export const PanelHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;

  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
  }

  a,
  span {
    font-size: 13px;
    color: ${({ theme }) => theme.colors.textSub};
  }
`

export const RowLink = styled(Link)`
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 8px 0;
  border-top: 1px solid ${({ theme }) => theme.colors.border};

  &:first-of-type {
    border-top: none;
  }

  > svg {
    margin-left: auto;
    flex-shrink: 0;
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

export const RowText = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;

  strong {
    font-size: 15px;
  }

  small {
    font-size: 12px;
    color: ${({ theme }) => theme.colors.textSub};
  }
`

export const BackLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 14px;
  color: ${({ theme }) => theme.colors.textSub};
`

export const Notice = styled.p<{ $tone?: 'info' | 'warning' | 'danger' | 'success' }>`
  display: flex;
  gap: 8px;
  margin: 0;
  padding: 12px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme, $tone = 'info' }) => theme.status[$tone].bg};
  color: ${({ theme, $tone = 'info' }) => theme.status[$tone].fg};
  font-size: 13px;
  line-height: 1.5;

  svg {
    flex-shrink: 0;
    margin-top: 1px;
  }
`
