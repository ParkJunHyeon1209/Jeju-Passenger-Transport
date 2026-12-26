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

// 요청은 Node의 fetch가 보내므로 파일과 폼도 Node 것으로 맞춤. jsdom 것을 섞으면 Node 24부터 올린 파일의 내용이 빈 채로 나감.
// Node의 FormData는 따로 불러올 곳이 없어 응답에서 꺼냄. 그냥 대입하면 jsdom 창의 값까지 바뀌어 Vitest가 둘을 구분하지 못하므로 전역에만 새로 정의함
const { Blob, File } = await vi.importActual<Pick<typeof globalThis, 'Blob' | 'File'>>('node:buffer')
const { constructor: FormData } = await new Response(new URLSearchParams()).formData()
for (const [name, value] of Object.entries({ Blob, File, FormData }))
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })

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
