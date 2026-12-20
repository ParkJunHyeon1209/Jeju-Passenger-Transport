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
          color: ${theme.colors.text};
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
