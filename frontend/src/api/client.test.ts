import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, download, setIdleLogoutCheck, setUnauthorizedHandler } from './client'

const fetchMock = vi.fn<typeof fetch>()
const json = (body: unknown, status = 200) => Response.json(body, { status })
const lastCall = () => {
  const [url, init] = fetchMock.mock.calls.at(-1)!
  return { url, init: init!, headers: new Headers(init!.headers) }
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  document.cookie = 'XSRF-TOKEN=; max-age=0'
})

describe('요청 만들기', () => {
  it('빈 조건은 빼고 여러 값은 반복해서 붙인다', async () => {
    fetchMock.mockResolvedValue(json([]))
    await api.get('/documents', { query: { status: ['A', 'B'], page: 0, vendor: undefined, plate: null } })
    expect(lastCall().url).toBe('/api/documents?status=A&status=B&page=0')
    expect(lastCall().headers.has('X-XSRF-TOKEN')).toBe(false)
  })

  it('쓰기 요청에는 CSRF 쿠키 값을 헤더로 보낸다', async () => {
    document.cookie = `XSRF-TOKEN=${encodeURIComponent('a+b=')}`
    fetchMock.mockResolvedValue(json({}))
    await api.post('/documents', { id: 1 })
    const { init, headers } = lastCall()
    expect(headers.get('X-XSRF-TOKEN')).toBe('a+b=')
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(init).toMatchObject({ method: 'POST', credentials: 'include', body: '{"id":1}' })
  })

  it('CSRF 쿠키가 없으면 GET 한 번으로 먼저 받아 온다', async () => {
    fetchMock.mockImplementation(async () => {
      document.cookie = 'XSRF-TOKEN=fresh'
      return json({})
    })
    await api.delete('/documents/1')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/auth/login-options')
    expect(lastCall().headers.get('X-XSRF-TOKEN')).toBe('fresh')
  })

  it('사진(FormData)은 Content-Type을 정하지 않고 그대로 보낸다', async () => {
    document.cookie = 'XSRF-TOKEN=t'
    fetchMock.mockResolvedValue(json({}))
    const form = new FormData()
    await api.post('/photos', form)
    expect(lastCall().init.body).toBe(form)
    expect(lastCall().headers.has('Content-Type')).toBe(false)
  })

  it('사진은 이름과 내용이 그대로 실린다', async () => {
    const form = new FormData()
    form.append('photo', new File(['사진 내용'], 'paper.jpg', { type: 'image/jpeg' }))
    const sent = await new Request('http://localhost/photos', { method: 'POST', body: form }).formData()
    const photo = sent.get('photo') as File
    expect(photo.name).toBe('paper.jpg')
    expect(await photo.text()).toBe('사진 내용')
  })
})

describe('자동 새로고침 표시', () => {
  const marked = () => lastCall().headers.has('X-Auto-Refresh')

  it('사람이 쓴 뒤의 첫 조회만 쓴 것으로 치고, 그다음 조회부터는 자동 새로고침으로 표시한다', async () => {
    fetchMock.mockImplementation(async () => json([]))
    for (const type of ['pointerdown', 'keydown', 'wheel', 'touchmove']) {
      window.dispatchEvent(new Event(type))
      await api.get('/report/dashboard')
      expect(marked()).toBe(false)
      await api.get('/report/dashboard')
      expect(marked()).toBe(true)
    }
  })

  it('자동 로그아웃을 쓰지 않는 사람(정비원)의 조회에는 붙이지 않는다', async () => {
    fetchMock.mockImplementation(async () => json([]))
    setIdleLogoutCheck(() => false)
    await api.get('/documents/mine')
    await api.get('/documents/mine')
    expect(marked()).toBe(false)
    setIdleLogoutCheck(() => true)
  })

  it('저장 요청에는 붙이지 않는다', async () => {
    document.cookie = 'XSRF-TOKEN=t'
    fetchMock.mockImplementation(async () => json({}))
    await api.get('/stock')
    await api.post('/documents', {})
    expect(marked()).toBe(false)
  })
})

describe('응답 처리', () => {
  it('204는 undefined', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    await expect(api.get('/x')).resolves.toBeUndefined()
  })

  it('오류 본문의 code·message를 담아 던진다', async () => {
    fetchMock.mockResolvedValue(json({ code: 'STALE_VERSION', message: '다른 사람이 먼저 고쳤습니다.' }, 409))
    const error = await api.get('/x').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 409, code: 'STALE_VERSION', message: '다른 사람이 먼저 고쳤습니다.' })
  })

  it('401이면 로그인을 풀지만, 로그인 화면의 요청은 제외한다', async () => {
    const onUnauthorized = vi.fn()
    setUnauthorizedHandler(onUnauthorized)
    fetchMock.mockImplementation(async () => json({}, 401))
    await expect(api.get('/auth/me')).rejects.toThrow(ApiError)
    expect(onUnauthorized).not.toHaveBeenCalled()
    await expect(api.get('/stock')).rejects.toThrow(ApiError)
    expect(onUnauthorized).toHaveBeenCalledOnce()
  })

  it('파일을 받다가 401이어도 로그인을 푼다', async () => {
    const onUnauthorized = vi.fn()
    setUnauthorizedHandler(onUnauthorized)
    fetchMock.mockResolvedValue(json({ code: 'SESSION_IDLE', message: '오래 쓰지 않음' }, 401))
    await expect(download('/stock/excel', 'a.xlsx')).rejects.toThrow('오래 쓰지 않음')
    expect(onUnauthorized).toHaveBeenCalledWith(expect.objectContaining({ code: 'SESSION_IDLE' }))
  })
})
