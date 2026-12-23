import { vi } from 'vitest'

/**
 * 가짜 서버는 '오늘'을 기준으로 문서를 만들고 마감 시간도 지금 시각으로 정하므로, 시각을 고정함.
 * 타이머(setTimeout)는 그대로 두고 Date만 바꿈. 가짜 서버 데이터보다 먼저 불러와야 함.
 */
export const NOW = '2026-12-10T13:30:00+09:00'
export const setNow = (time: string) => vi.setSystemTime(new Date(time))

vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) })
