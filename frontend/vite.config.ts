import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// 날짜 표시는 브라우저 시간대를 따르므로, 어느 PC에서 돌려도 같은 결과가 나오게 시험은 한국 시간으로 고정
if (process.env.VITEST) process.env.TZ = 'Asia/Seoul'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react({ jsxImportSource: '@emotion/react' })],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    proxy: {
      // VITE_API_MOCKING=disabled 일 때 실제 백엔드(Spring)로 전달
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
    // .env.development는 시험에서 읽지 않으므로 API 주소를 여기서 정함
    env: { VITE_API_BASE_URL: '/api' },
    // 페이지 시험은 앱 전체를 그려서 한 건이 몇 초 걸릴 수 있음
    testTimeout: 20_000,
    restoreMocks: true,
    unstubGlobals: true,
  },
})
