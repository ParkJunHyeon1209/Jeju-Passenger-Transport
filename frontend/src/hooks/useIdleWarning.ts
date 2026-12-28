import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from '@/api/client'
import type { MyInfoResponse } from '@/api/dto'
import { lastUsedAt, markUsed } from '@/lib/userActivity'
import { endSession } from '@/stores/useAuthStore'

/** 로그아웃되기 얼마 전부터 알릴지(초). 설정한 시간이 10분보다 짧으면 그 절반부터 */
const WARN_SECONDS = 5 * 60
/** 시간이 다 된 뒤 서버에 물어보기까지(초). 서버는 요청을 받은 때부터 세므로 화면보다 조금 늦음 */
const GRACE_SECONDS = 2
/** 서버 관리자가 바꾼 시간을 다시 읽는 주기(ms) */
const LIMIT_REFETCH = 60_000

/** 내 정보. auto면 쓴 것으로 치지 않음. /auth/* 요청의 401은 공통으로 처리하지 않으므로 여기서 로그인을 끝냄 */
async function fetchMe(auto: boolean) {
  try {
    return await api.get<MyInfoResponse>('/auth/me', { auto })
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) endSession(error)
    throw error
  }
}

/**
 * 자동 로그아웃까지 남은 초. 알릴 때가 아니면 null. 로그아웃 시간은 서버 설정(login.idle_minutes_admin)을 따름.
 * 다른 창에서 쓴 것도 함께 세고, 시간이 다 되면 정말 끝났는지는 서버가 정함
 */
export function useIdleWarning() {
  const { data: limit, refetch } = useQuery({
    queryKey: ['me', 'idle'],
    queryFn: () => fetchMe(true),
    select: (me) => me.idleMinutes * 60,
    refetchInterval: LIMIT_REFETCH,
  })
  const [left, setLeft] = useState<number | null>(null)
  /** 시간이 다 돼 서버에 물어본 마지막 사용 시각. 같은 시각으로 매초 다시 묻지 않게 */
  const asked = useRef<number | null>(null)

  const tick = useCallback(() => {
    if (!limit) return
    const last = lastUsedAt()
    const seconds = Math.ceil((last - Date.now()) / 1000) + limit
    if (seconds > Math.min(WARN_SECONDS, limit / 2)) return setLeft(null)
    if (seconds > 0) return setLeft(seconds)
    if (asked.current === last) return setLeft(null)
    setLeft((shown) => (shown === null ? null : 0))
    if (seconds > -GRACE_SECONDS) return
    asked.current = last
    void refetch()
  }, [limit, refetch])

  useEffect(() => {
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [tick])

  const extend = async () => {
    markUsed()
    // 서버에 닿지 못하면 창을 그대로 두어 다시 누를 수 있게 함
    await fetchMe(false).catch(() => undefined)
    tick()
  }

  return { left, extend }
}
