import { ThemeProvider } from '@emotion/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router'
import { queryClient } from '@/api/queryClient'
import { TitleTooltip } from '@/components/ui/TitleTooltip'
import { Toaster } from '@/components/ui/Toast'
import { router } from '@/router'
import { GlobalStyle } from '@/styles/GlobalStyle'
import { theme } from '@/styles/theme'

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>
        <GlobalStyle />
        <RouterProvider router={router} />
        <Toaster />
        <TitleTooltip />
      </ThemeProvider>
    </QueryClientProvider>
  )
}

export default App
