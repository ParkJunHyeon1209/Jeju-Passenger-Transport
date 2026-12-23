import { NOW, setNow } from './clock'
import { act, cleanup, configure, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupServer } from 'msw/node'
import { createElement } from 'react'
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest'
import App from '@/App'
import { api } from '@/api/client'
import type { LoginResponse } from '@/api/dto'
import { queryClient } from '@/api/queryClient'
import { DEMO_ACCOUNTS } from '@/hooks/useSession'
import * as db from '@/mocks/data/db'
import { handlers } from '@/mocks/handlers'
import { router } from '@/router'
import { useToastStore } from '@/components/ui/Toast'
import { useAuthStore } from '@/stores/useAuthStore'
import { useNoPermissionStore } from '@/stores/useNoPermissionStore'
import type { User } from '@/types/domain'

/**
 * 페이지 시험 도구. 실제 App(라우터·레이아웃·권한 확인 포함)을 그대로 그리고,
 * 서버만 목업 서버(src/mocks/handlers.ts)로 대신함. 시험마다 데이터는 처음 상태로 돌아감.
 */
export const server = setupServer(...handlers)

// 화면이 여러 번 조회한 뒤에야 다 그려지므로 기본값(1초)보다 넉넉히 기다림
configure({ asyncUtilTimeout: 5_000 })

const TABLES = [db.docs, db.parts, db.aliases, db.vendors, db.vehicles, db.vehicleTypes, db.users, db.settings, db.stockAdjustments] as unknown[][]
const initial = TABLES.map((rows) => structuredClone(rows))
const initialClosings = [...db.closings]

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterAll(() => server.close())

beforeEach(() => {
  setNow(NOW)
  TABLES.forEach((rows, i) => rows.splice(0, rows.length, ...structuredClone(initial[i])))
  db.closings.clear()
  for (const [key, value] of initialClosings) db.closings.set(key, value)
})

afterEach(async () => {
  cleanup()
  server.resetHandlers()
  queryClient.clear()
  useNoPermissionStore.setState({ open: false })
  useToastStore.setState({ items: [] })
  useAuthStore.setState({ user: null, signedOut: false })
  await router.navigate('/')
})

export const MECHANIC = DEMO_ACCOUNTS.MECHANIC.email
export const ADMIN = DEMO_ACCOUNTS.ADMIN.email
export const SERVER_ADMIN = DEMO_ACCOUNTS.SERVER_ADMIN.email

/** 그 사람으로 로그인한 채 주소를 엶. email이 없으면 로그인하지 않음 */
export async function openPage(path: string, email?: string) {
  if (email) {
    const { user } = await api.post<LoginResponse>('/auth/login', { email, password: '' })
    useAuthStore.setState({ user: user as User, signedOut: false })
  }
  await router.navigate(path)
  render(createElement(App))
}

/** 문서번호로 시드 문서를 찾음(번호는 등록한 날과 순서로 정해져 늘 같음) */
export const seedDoc = (docNo: string) => db.docs.find((d) => d.docNo === docNo)!

export const go = (path: string) => act(() => router.navigate(path))
export const currentUrl = () => router.state.location.pathname + router.state.location.search

/** 이름으로 떠 있는 창을 찾음 */
export const dialog = async (name: string | RegExp) => within(await screen.findByRole('dialog', { name }))

export const button = (name: string | RegExp) => screen.findByRole('button', { name })
export const click = async (name: string | RegExp) => userEvent.click(await button(name))
