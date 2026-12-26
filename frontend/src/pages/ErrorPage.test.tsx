import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, it, vi } from 'vitest'
import { parts } from '@/mocks/data/db'
import { ADMIN, go, openPage, server } from '@/test/app'

it('화면에서 오류가 나도 메뉴와 탭은 남고, 다른 화면으로 옮길 수 있다', async () => {
  // React가 콘솔에 남기는 오류는 이 시험에서 예상한 것
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const broken = { ...parts[0], name: {} }
  server.use(http.get('/api/stock', () => HttpResponse.json([broken])))
  await openPage('/admin/stock', ADMIN)
  expect(await screen.findByRole('heading', { name: '화면을 표시하지 못했습니다' })).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: '열린 화면' })).toBeInTheDocument()

  await go('/admin/review')
  expect(await screen.findByRole('heading', { level: 1, name: '문서 검토' })).toBeInTheDocument()
})
