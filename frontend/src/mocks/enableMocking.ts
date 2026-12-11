/** VITE_API_MOCKING=enabled 인 개발 환경에서만 MSW를 켬. 운영 빌드에는 포함되지 않음 */
export async function enableMocking() {
  if (!import.meta.env.DEV || import.meta.env.VITE_API_MOCKING !== 'enabled') return

  const { worker } = await import('./browser')
  await worker.start({
    // 핸들러가 없는 API 요청만 콘솔에 경고. 화면 파일(JS·이미지 등) 요청은 그대로 통과
    onUnhandledFrame({ frame, defaults }) {
      const data = frame.data as { request?: Request }
      if (!data.request) return
      if (new URL(data.request.url).pathname.startsWith(import.meta.env.VITE_API_BASE_URL)) {
        defaults.warn()
      }
    },
  })
}
