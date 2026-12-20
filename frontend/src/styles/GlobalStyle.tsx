import { css, Global, useTheme } from '@emotion/react'

export function GlobalStyle() {
  const theme = useTheme()

  return (
    <Global
      styles={css`
        *,
        *::before,
        *::after {
          box-sizing: border-box;
        }

        html,
        body {
          margin: 0;
          padding: 0;
        }

        body {
          font-family:
            'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo',
            'Malgun Gothic', sans-serif;
          ${theme.typography.body}
          color: ${theme.colors.textBody};
          background: ${theme.colors.background};
          -webkit-font-smoothing: antialiased;
          /* 한글도 단어(띄어쓰기) 단위로 줄바꿈. 칸보다 긴 단어(이메일·부품번호 등)만 중간에서 끊음 */
          word-break: keep-all;
          overflow-wrap: break-word;
        }

        a {
          color: inherit;
          text-decoration: none;
        }

        /* 제목은 1단계(가장 진한) 색. 색이 있는 바탕 위 제목은 각 화면에서 따로 덮어씀 */
        h1,
        h2,
        h3,
        h4 {
          color: ${theme.colors.text};
        }

        button {
          font: inherit;
          cursor: pointer;
        }

        /* 모든 textarea 크기 조절 끔 */
        textarea {
          resize: none;
        }

        .sr-only {
          position: absolute;
          width: 1px;
          height: 1px;
          padding: 0;
          margin: -1px;
          overflow: hidden;
          clip: rect(0, 0, 0, 0);
          white-space: nowrap;
          border: 0;
        }


        ul,
        ol {
          margin: 0;
          padding: 0;
          list-style: none;
        }
      `}
    />
  )
}
