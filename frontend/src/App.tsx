import { ThemeProvider } from '@emotion/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router'
import { queryClient } from '@/api/queryClient'
import { TitleTooltip } from '@/components/ui/TitleTooltip'
import { Toaster } from '@/components/ui/Toast'
import { router } from '@/router'
import { GlobalStyle } from '@/styles/GlobalStyle'
import { theme } from '@/styles/theme'
import { useAuthStore } from '@/stores/useAuthStore'

function App() {
  const expired = useAuthStore((s) => s.expired)
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>
        <GlobalStyle />
        <RouterProvider router={router} />
        {/* 로그인이 끝난 안내는 첫 화면의 문구로 하므로, 그때 실패한 요청의 오류 토스트는 띄우지 않음 */}
        {!expired && <Toaster />}
        <TitleTooltip />
      </ThemeProvider>
    </QueryClientProvider>
  )
}

export default App
