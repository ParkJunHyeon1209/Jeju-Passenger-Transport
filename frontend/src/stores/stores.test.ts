import { beforeEach, describe, expect, it } from 'vitest'
import { user } from '@/test/fixtures'
import { useAuthStore } from './useAuthStore'
import { usePageTabsStore } from './usePageTabsStore'
import { useSplitStore } from './useSplitStore'

const tabs = () => usePageTabsStore.getState()
const tab = (key: string, url = key) => ({ key, group: '/admin/stock', title: key, url })

beforeEach(() => {
  useAuthStore.setState({ user: user('ADMIN'), signedOut: false })
  tabs().reset()
  useSplitStore.setState({ url: null, ratio: 0.5 })
})

describe('열린 탭', () => {
  it('같은 탭을 다시 열면 늘리지 않고 주소만 바꾼다', () => {
    tabs().open(tab('a'))
    tabs().open(tab('b'))
    tabs().open(tab('a', 'a?q=1'))
    expect(tabs().tabs.map((t) => t.url)).toEqual(['a?q=1', 'b'])
  })

  it('탭을 닫으면 저장 안 한 표시도 지운다', () => {
    tabs().open(tab('a'))
    tabs().setDirty('a', true)
    tabs().close(['a'])
    expect(tabs().tabs).toEqual([])
    expect(tabs().dirty.a).toBeUndefined()
  })
})

describe('사용자가 바뀔 때', () => {
  it.each([
    ['로그아웃', () => useAuthStore.getState().clear()],
    ['다른 사람 로그인', () => useAuthStore.getState().setUser(user('ADMIN', 2))],
  ])('%s: 앞사람의 탭과 나란히 보기를 지운다', (_, change) => {
    tabs().open(tab('a'))
    useSplitStore.getState().start('/admin/stock')
    change()
    expect(tabs().tabs).toEqual([])
    expect(useSplitStore.getState().url).toBeNull()
  })

  it('로그인 정보는 user만 저장한다', () => {
    useAuthStore.getState().clear()
    expect(JSON.parse(localStorage.getItem('jeju-auth')!).state).toEqual({ user: null })
  })
})

it('나란히 보기는 양쪽 모두 1/4 이상 남긴다', () => {
  useSplitStore.getState().setRatio(0.05)
  expect(useSplitStore.getState().ratio).toBe(0.25)
  useSplitStore.getState().setRatio(0.95)
  expect(useSplitStore.getState().ratio).toBe(0.75)
})
