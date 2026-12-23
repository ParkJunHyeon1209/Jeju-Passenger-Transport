import { ThemeProvider } from '@emotion/react'
import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { theme } from '@/styles/theme'

/** 화면 부품은 테마 색·글자 크기를 쓰므로 ThemeProvider로 감싸서 그림 */
export const renderWithTheme = (ui: ReactNode) => render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)
