import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
})

// 목업 서버가 흉내 내는 응답 지연은 시험에서 필요 없으므로 없앰
vi.mock('msw', async (original) => ({ ...(await original<typeof import('msw')>()), delay: async () => {} }))

// jsdom에 없는 브라우저 기능. 화면 크기·스크롤은 시험하지 않으므로 넓은 PC 화면으로 보고 아무 일도 하지 않음
window.matchMedia = (query) => Object.assign(new EventTarget(), { matches: false, media: query }) as MediaQueryList
window.scrollTo = () => {}
Element.prototype.scrollTo = () => {}
Element.prototype.scrollIntoView = () => {}
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
