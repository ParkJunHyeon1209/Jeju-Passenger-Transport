import styled from '@emotion/styled'

/** 가로로 넘치면 표만 스크롤 */
export const TableWrap = styled.div`
  width: 100%;
  overflow-x: auto;
`

export const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  ${({ theme }) => theme.typography.body}

  th,
  td {
    padding: 10px 12px;
    text-align: left;
    border-bottom: 1px solid ${({ theme }) => theme.colors.border};
    vertical-align: middle;
    word-break: keep-all;
  }

  th {
    ${({ theme }) => theme.typography.tag}
    color: ${({ theme }) => theme.colors.textMuted};
    background: ${({ theme }) => theme.colors.surface};
    white-space: nowrap;
  }

  tbody tr:last-of-type td {
    border-bottom: none;
  }

  /* 숫자 열은 오른쪽 정렬 + 고정폭 숫자 */
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .center {
    text-align: center;
  }

  /* 날짜·시각처럼 끊기면 읽기 어려운 칸 */
  .nowrap {
    white-space: nowrap;
  }

  .muted {
    color: ${({ theme }) => theme.colors.textMuted};
  }

  .code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    ${({ theme }) => theme.typography.bodySub}
    white-space: nowrap;
  }

  /*
   * 좁은 화면(tablet 이하): 덜 중요한 열(.col-wide)을 숨기고,
   * 그 값은 남은 칸 아래 작은 글자(.narrow-sub)로 옮겨 옆으로 밀지 않고 보게 함
   */
  .narrow-sub {
    display: none;
  }

  ${({ theme }) => theme.breakpoints.tablet} {
    th,
    td {
      padding-left: 8px;
      padding-right: 8px;
    }

    .col-wide {
      display: none;
    }

    .narrow-sub {
      display: block;
      margin-top: 2px;
      ${({ theme }) => theme.typography.bodySub}
      font-weight: 400;
      color: ${({ theme }) => theme.colors.textMuted};
    }
  }
`

export const ClickableRow = styled.tr`
  cursor: pointer;

  /* 표 머리(surface 회색)와 구분되도록 옅은 브랜드 파랑 */
  &:hover td {
    background: ${({ theme }) => theme.colors.primarySoft};
  }

  &:focus-visible {
    outline: none;
  }

  &:focus-visible td {
    background: ${({ theme }) => theme.colors.primarySoft};
    box-shadow:
      inset 0 2px 0 ${({ theme }) => theme.colors.primary},
      inset 0 -2px 0 ${({ theme }) => theme.colors.primary};
  }
`
