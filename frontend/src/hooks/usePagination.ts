import { useState } from 'react'
import { lastPageOf, PAGE_SIZE } from '@/lib/pagination'

export interface Pagination<T> {
  /** 지금 쪽의 줄 */
  items: T[]
  /** 0부터 */
  page: number
  total: number
  setPage: (page: number) => void
}

/**
 * 이미 다 받아 둔 목록을 20개씩 나눔. resetKey(검색어·탭 등)가 바뀌면 첫 쪽으로 돌아가고,
 * 자동 갱신·삭제로 줄이 줄어 지금 쪽이 없어지면 마지막 쪽을 보여 줌
 */
export function usePagination<T>(all: T[], resetKey = ''): Pagination<T> {
  const [at, setAt] = useState({ key: resetKey, page: 0 })
  const page = at.key === resetKey ? Math.min(at.page, lastPageOf(all.length)) : 0
  return {
    items: all.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    page,
    total: all.length,
    setPage: (next) => setAt({ key: resetKey, page: next }),
  }
}
