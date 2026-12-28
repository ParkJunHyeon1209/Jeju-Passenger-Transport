import { describe, expect, it } from 'vitest'
import { ADMIN_MENU, pageOf } from './adminMenu'

describe('pageOf', () => {
  it('메뉴의 모든 탭 주소가 자기 자신을 가리킨다', () => {
    for (const leaf of ADMIN_MENU.flatMap((g) => g.children ?? [])) {
      const [path, search = ''] = leaf.to.split('?')
      expect(pageOf(path, search)).toMatchObject({ key: leaf.to, title: leaf.label })
    }
  })

  it('탭 값이 없거나 모르는 값이면 첫 탭', () => {
    expect(pageOf('/admin/books/', '')?.title).toBe('월 결산')
    expect(pageOf('/admin/books', '?tab=XXX')?.title).toBe('월 결산')
  })

  it('기간·검색 같은 다른 값은 탭을 나누지 않는다', () => {
    expect(pageOf('/admin/books', '?tab=ledger&from=2026-12-01')?.key).toBe('/admin/books?tab=ledger')
  })

  it('문서 검토는 하위 메뉴가 없고, 상태를 바꿔도 같은 탭이다', () => {
    expect(ADMIN_MENU.find((g) => g.to === '/admin/review')?.children).toBeUndefined()
    for (const search of ['', '?status=CONFIRMED', '?status=REJECTED', '?status=ALL'])
      expect(pageOf('/admin/review', search)).toEqual({ key: '/admin/review', group: '/admin/review', title: '문서 검토' })
  })

  it('재고 현황은 조회 기준·상태를 바꿔도 같은 탭이고, 수정 이력만 따로 열린다', () => {
    expect(ADMIN_MENU.find((g) => g.to === '/admin/stock')?.children?.map((c) => c.label)).toEqual(['재고 수정 이력'])
    for (const search of ['', '?view=KIND', '?view=VEHICLE&status=LOW'])
      expect(pageOf('/admin/stock', search)).toEqual({ key: '/admin/stock', group: '/admin/stock', title: '재고 현황' })
    expect(pageOf('/admin/stock/adjustments', '')?.key).toBe('/admin/stock/adjustments')
  })

  it('상세 화면은 문서·차종마다 탭이 따로 열린다', () => {
    expect(pageOf('/admin/review/12', '')).toEqual({ key: '/admin/review/12', group: '/admin/review', title: '문서 상세' })
    expect(pageOf('/admin/db/vehicles/3', '')).toEqual({ key: '/admin/db/vehicles/3', group: '/admin/db', title: '차종 상세' })
  })

  it('기존 기록 정리는 서버 관리자 전용, 모르는 주소는 null', () => {
    expect(pageOf('/admin/db', '?tab=import')?.serverAdminOnly).toBe(true)
    expect(pageOf('/admin/none', '')).toBeNull()
  })
})
