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
  ${({ theme }) => theme.typography.mobileTitle}
`

export const MobileLead = styled.p`
  margin: 4px 0 0;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};
`

export const Panel = styled.section`
  padding: 16px;
  border-radius: ${({ theme }) => theme.radius.sm};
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
    ${({ theme }) => theme.typography.cardTitle}
  }

  a,
  span {
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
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
    ${({ theme }) => theme.typography.rowTitle}
    color: ${({ theme }) => theme.colors.text};
  }

  small {
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

/** 누르는 높이는 48px, 늘어난 만큼 바깥 여백을 줄여 보이는 자리는 그대로 */
export const BackLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 2px;
  min-height: 48px;
  margin: -13px 0;
  padding-right: 16px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};
`

export const Notice = styled.p<{ $tone?: 'info' | 'warning' | 'danger' | 'success' }>`
  display: flex;
  gap: 8px;
  margin: 0;
  padding: 12px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme, $tone = 'info' }) => theme.status[$tone].bg};
  color: ${({ theme, $tone = 'info' }) => theme.status[$tone].fg};
  ${({ theme }) => theme.typography.bodySub}

  svg {
    flex-shrink: 0;
    margin-top: 1px;
  }
`

/** 줄인 품명. 누르면 전체 품명으로 펼침 */
export const NameToggle = styled.button`
  display: flex;
  align-items: flex-start;
  gap: 4px;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  text-align: left;

  svg {
    flex-shrink: 0;
    margin-top: 3px;
    color: ${({ theme }) => theme.colors.textMuted};
    transition: transform 150ms ease;
  }

  &[aria-expanded='true'] svg {
    transform: rotate(180deg);
  }
`
