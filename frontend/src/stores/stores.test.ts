import { beforeEach, describe, expect, it } from 'vitest'
import { user } from '@/test/fixtures'
import { ApiError } from '@/api/client'
import { endSession, SESSION_OVER_MESSAGE, useAuthStore } from './useAuthStore'
import { usePageTabsStore } from './usePageTabsStore'
import { useSplitStore } from './useSplitStore'

const tabs = () => usePageTabsStore.getState()
const tab = (key: string, url = key) => ({ key, group: '/admin/stock', title: key, url })

beforeEach(() => {
  useAuthStore.setState({ user: user('ADMIN'), signedOut: false, expired: null })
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

it('여러 요청이 함께 401이면 계정이 바뀐 까닭은 늦게 와도 남긴다', () => {
  const fail = (code: string, message: string) => endSession(new ApiError(401, { code, message }))
  fail('UNAUTHORIZED', '로그인이 필요합니다.')
  expect(useAuthStore.getState()).toMatchObject({ user: null, signedOut: false, expired: SESSION_OVER_MESSAGE })
  fail('SESSION_IDLE', '30분 동안 쓰지 않음')
  expect(useAuthStore.getState().expired).toBe(SESSION_OVER_MESSAGE)
  fail('SESSION_ENDED', '계정 정보가 바뀜')
  fail('UNAUTHORIZED', '로그인이 필요합니다.')
  expect(useAuthStore.getState().expired).toBe('계정 정보가 바뀜')
})

it('나란히 보기는 양쪽 모두 1/4 이상 남긴다', () => {
  useSplitStore.getState().setRatio(0.05)
  expect(useSplitStore.getState().ratio).toBe(0.25)
  useSplitStore.getState().setRatio(0.95)
  expect(useSplitStore.getState().ratio).toBe(0.75)
})
