import styled from '@emotion/styled'

/* 문서 목록(문서 검토, 장부의 증빙 문서) 위쪽 줄. 두 화면이 같은 모양이도록 함께 씀 */

/** 구분 필터·버튼과 한 줄에 들어가도록 남는 폭만 씀. 넓은 화면에서는 480px까지 */
export const SearchBox = styled.div`
  flex: 1 1 240px;
  max-width: 480px;
  margin-right: 12px;
`

/** 오른쪽 끝 버튼 묶음. 좁은 화면에서는 버튼이 함께 다음 줄로 내려감 */
export const FilterActions = styled.div`
  display: flex;
  gap: 8px;
  margin-left: auto;
`

/** 필터와 표 사이의 건수 */
export const ListSummary = styled.p`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 12px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};

  b {
    color: ${({ theme }) => theme.colors.text};
  }

  b.alert {
    color: ${({ theme }) => theme.count.alert.bg};
  }
`
