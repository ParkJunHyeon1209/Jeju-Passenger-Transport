import styled from '@emotion/styled'

/** 나란히 붙은 버튼 중 하나 고르기(증빙 문서의 입고·출고, 대장의 보기). 고른 버튼은 aria-pressed */
export const Segmented = styled.div`
  display: inline-flex;
  padding: 3px;
  border-radius: ${({ theme }) => theme.radius.md};
  /* 흰 묶음, 고른 버튼만 파란 바탕 */
  background: #fff;
  border: 1px solid ${({ theme }) => theme.status.neutral.border};

  button {
    padding: 6px 12px;
    border: 0;
    border-radius: ${({ theme }) => theme.radius.sm};
    background: transparent;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
    cursor: pointer;

    span {
      margin-left: 6px;
      font-variant-numeric: tabular-nums;
      color: ${({ theme }) => theme.colors.textMuted};
    }
  }

  button[aria-pressed='true'] {
    background: ${({ theme }) => theme.colors.primarySoft};
    font-weight: 700;
    color: ${({ theme }) => theme.colors.primary};

    span {
      color: inherit;
    }
  }
`
