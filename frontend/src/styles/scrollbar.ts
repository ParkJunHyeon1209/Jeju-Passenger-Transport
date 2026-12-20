import { css } from '@emotion/react'
import { theme } from '@/styles/theme'

/**
 * 얇은 스크롤바(기본 회색 막대 대신). 넘치는 표·목록 상자에 씀.
 * 크롬·사파리·엣지는 ::-webkit-scrollbar, 그 밖(파이어폭스)은 scrollbar-color.
 * 크롬은 scrollbar-color가 있으면 ::-webkit-scrollbar를 무시해서 나눠 씀
 */
export const thinScrollbar = css`
  @supports not selector(::-webkit-scrollbar) {
    scrollbar-width: thin;
    scrollbar-color: ${theme.colors.borderStrong} transparent;
  }

  &::-webkit-scrollbar {
    width: 10px;
    height: 10px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    border: 2px solid transparent;
    border-radius: 999px;
    /* 평소에도 보이게 진한 선 색을 60%로 */
    background: ${theme.colors.borderStrong}99;
    background-clip: padding-box;
  }

  &:hover::-webkit-scrollbar-thumb {
    background-color: ${theme.colors.borderStrong};
  }

  &::-webkit-scrollbar-thumb:active {
    background-color: ${theme.colors.textMuted};
  }

  &::-webkit-scrollbar-corner {
    background: transparent;
  }
`
