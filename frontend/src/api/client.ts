import { recordUse, takeUserActivity } from '@/lib/userActivity'

const BASE_URL = import.meta.env.VITE_API_BASE_URL

/**
 * 서버가 오류로 응답했을 때 던지는 에러. 백엔드 오류 본문은 {code, message}.
 * status 또는 code로 분기함(예: 409 STALE_VERSION 동시 수정 충돌).
 */
export class ApiError extends Error {
  readonly status: number
  readonly body: unknown
  readonly code: string | null

  constructor(status: number, body: unknown, message?: string) {
    const error = (typeof body === 'object' && body ? body : {}) as { code?: string; message?: string }
    super(message ?? error.message ?? `API 요청 실패 (${status})`)
    this.name = 'ApiError'
    this.status = status
    this.body = body
    this.code = error.code ?? null
  }
}

/** 로그인이 풀렸을 때(401) 부르는 함수. 인증 상태 저장소가 등록함 */
let onUnauthorized: ((error: ApiError) => void) | null = null
export const setUnauthorizedHandler = (handler: (error: ApiError) => void) => {
  onUnauthorized = handler
}

/** 지금 로그인한 사람에게 자동 로그아웃을 쓰는지. 인증 상태 저장소가 등록함 */
let usesIdleLogout = () => true
export const setIdleLogoutCheck = (check: () => boolean) => {
  usesIdleLogout = check
}

/* ---------- CSRF ----------
 * 백엔드(Spring Security)는 XSRF-TOKEN 쿠키를 내려주고, 쓰기 요청(POST·PUT·DELETE)마다
 * 그 값을 X-XSRF-TOKEN 헤더로 돌려받음. 쿠키가 아직 없으면 GET 한 번으로 먼저 받아 둠.
 */
const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS']

function readCsrfCookie() {
  const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : null
}

async function csrfToken() {
  const token = readCsrfCookie()
  if (token) return token
  await fetch(`${BASE_URL}/auth/login-options`, { credentials: 'include' }).catch(() => undefined)
  return readCsrfCookie()
}

type QueryValue = string | number | boolean | undefined | null

interface RequestOptions extends Omit<RequestInit, 'body'> {
  query?: Record<string, QueryValue | QueryValue[]>
  body?: unknown
  /** 사람이 시킨 것이 아닌 조회. 자동 로그아웃 시간을 늘리지 않음 */
  auto?: boolean
}

function buildUrl(path: string, query?: RequestOptions['query']) {
  const url = `${BASE_URL}${path}`
  if (!query) return url

  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    const values = Array.isArray(value) ? value : [value]
    for (const v of values) {
      if (v !== undefined && v !== null) params.append(key, String(v))
    }
  }
  const qs = params.toString()
  return qs ? `${url}?${qs}` : url
}

async function parseBody(response: Response) {
  if (response.status === 204) return undefined
  const contentType = response.headers.get('content-type') ?? ''
  return contentType.includes('application/json') ? response.json() : response.text()
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { query, body, headers, auto, ...init } = options
  const isFormData = body instanceof FormData
  const method = (init.method ?? 'GET').toUpperCase()
  const safe = SAFE_METHODS.includes(method)
  const token = safe ? null : await csrfToken()
  // 그사이 사람이 쓴 것이 없는 조회는 자동 새로고침. 서버가 "사용"으로 치지 않아야 자동 로그아웃이 됨
  const autoRefresh = (auto || !takeUserActivity()) && safe && usesIdleLogout()
  const sentAt = Date.now()

  const response = await fetch(buildUrl(path, query), {
    credentials: 'include',
    ...init,
    headers: {
      Accept: 'application/json',
      ...(body !== undefined && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(autoRefresh ? { 'X-Auto-Refresh': '1' } : {}),
      ...(token ? { 'X-XSRF-TOKEN': token } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  })

  if (!autoRefresh && response.status !== 401) recordUse(sentAt)
  const data = await parseBody(response)
  if (!response.ok) {
    const error = new ApiError(response.status, data)
    // 로그인 화면의 요청(/auth/*)은 화면이 직접 처리함
    if (error.status === 401 && !path.startsWith('/auth/')) onUnauthorized?.(error)
    throw error
  }
  return data as T
}

/**
 * 파일 내려받기(엑셀·CSV). 서버가 준 파일 이름(Content-Disposition)을 쓰고, 없으면 fallbackName.
 * a 링크로 바로 열면 목업(MSW)이 가로채지 못해서 fetch로 받아 저장함.
 */
export async function download(path: string, fallbackName: string) {
  const sentAt = Date.now()
  const response = await fetch(buildUrl(path), { credentials: 'include' })
  if (response.status !== 401) recordUse(sentAt)
  if (!response.ok) {
    const error = new ApiError(response.status, await parseBody(response))
    if (error.status === 401) onUnauthorized?.(error)
    throw error
  }
  const disposition = response.headers.get('content-disposition') ?? ''
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
  const plain = disposition.match(/filename="?([^";]+)"?/i)?.[1]
  const name = encoded ? decodeURIComponent(encoded) : (plain ?? fallbackName)
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T>(path: string, options?: RequestOptions) => request<T>(path, { ...options, method: 'DELETE' }),
}
