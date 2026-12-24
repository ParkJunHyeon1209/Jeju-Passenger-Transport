import type { IconName } from '@/components/ui/Icon'

/** 메뉴 아래 목록 한 줄. 페이지 안 탭 하나(또는 딸린 화면 하나)와 같음 */
export interface MenuLeaf {
  /** 왼쪽 메뉴에 보이는 이름. 페이지 안 탭 이름과 같게 */
  label: string
  /** 위쪽 열린 탭에 보이는 이름. 메뉴 없이 봐도 어느 화면인지 알 수 있게(‘전체’ → ‘재고 전체’) */
  title: string
  to: string
  /** 주소의 탭 값(?tab=, ?view=, ?status=). 첫 줄은 값이 없을 때의 기본 탭 */
  value?: string
  /** 모두에게 보이지만 서버 관리자가 아니면 권한 안내 토스트만 뜸 */
  serverAdminOnly?: boolean
}

export interface MenuGroup {
  to: string
  label: string
  icon: IconName
  countKey?: 'review'
  serverAdminOnly?: boolean
  /** 페이지 안 탭을 정하는 주소 값 이름 */
  param?: string
  children?: MenuLeaf[]
}

/** 관리팀 왼쪽 메뉴. 페이지에 탭을 더하거나 이름을 바꾸면 여기도 같이 고침 */
export const ADMIN_MENU: MenuGroup[] = [
  { to: '/admin', label: '대시보드', icon: 'chart' },
  {
    to: '/admin/review',
    label: '검토',
    icon: 'clipboard',
    countKey: 'review',
    param: 'status',
    children: [
      { label: '검토 대기', title: '검토 대기', to: '/admin/review', value: 'REVIEW_PENDING' },
      { label: '확정', title: '확정 문서', to: '/admin/review?status=CONFIRMED', value: 'CONFIRMED' },
      { label: '반려', title: '반려 문서', to: '/admin/review?status=REJECTED', value: 'REJECTED' },
      { label: '전체', title: '전체 문서', to: '/admin/review?status=ALL', value: 'ALL' },
    ],
  },
  {
    to: '/admin/stock',
    label: '재고 현황',
    icon: 'package',
    param: 'view',
    children: [
      { label: '전체', title: '재고 전체', to: '/admin/stock', value: 'ALL' },
      { label: '부족·음수', title: '부족·음수 재고', to: '/admin/stock?view=LOW', value: 'LOW' },
      { label: '부품종류', title: '부품종류별 재고', to: '/admin/stock?view=KIND', value: 'KIND' },
      { label: '거래처별', title: '거래처별 재고', to: '/admin/stock?view=VENDOR', value: 'VENDOR' },
      { label: '차량별', title: '차량별 재고', to: '/admin/stock?view=VEHICLE', value: 'VEHICLE' },
      { label: '수정 이력', title: '재고 수정 이력', to: '/admin/stock/adjustments' },
    ],
  },
  {
    to: '/admin/mechanics',
    label: '정비원별 현황',
    icon: 'users',
    param: 'tab',
    children: [
      { label: '마감 현황', title: '마감 현황', to: '/admin/mechanics', value: 'closing' },
      { label: '정비원별 기록', title: '정비원별 기록', to: '/admin/mechanics?tab=documents', value: 'documents' },
    ],
  },
  {
    to: '/admin/books',
    label: '장부',
    icon: 'book',
    param: 'tab',
    children: [
      { label: '월 결산', title: '월 결산', to: '/admin/books', value: 'summary' },
      { label: '입출고 대장', title: '입출고 대장', to: '/admin/books?tab=ledger', value: 'ledger' },
      { label: '일자별 정비일지', title: '일자별 정비일지', to: '/admin/books?tab=daily', value: 'daily' },
      { label: '차량별 정비일지', title: '차량별 정비일지', to: '/admin/books?tab=vehicle', value: 'vehicle' },
      { label: '증빙 문서', title: '증빙 문서', to: '/admin/books?tab=documents', value: 'documents' },
    ],
  },
  {
    to: '/admin/db',
    label: 'DB 관리',
    icon: 'database',
    param: 'tab',
    children: [
      { label: '별칭', title: '별칭 관리', to: '/admin/db', value: 'aliases' },
      { label: '부품목록', title: '부품목록', to: '/admin/db?tab=parts', value: 'parts' },
      { label: '차량', title: '차량 관리', to: '/admin/db?tab=vehicles', value: 'vehicles' },
      { label: '거래처', title: '거래처 관리', to: '/admin/db?tab=vendors', value: 'vendors' },
      { label: '기존 기록 정리', title: '기존 기록 정리', to: '/admin/db?tab=import', value: 'import', serverAdminOnly: true },
    ],
  },
  {
    to: '/admin/settings',
    label: '설정',
    icon: 'settings',
    serverAdminOnly: true,
    param: 'tab',
    children: [
      { label: '계정 관리', title: '계정 관리', to: '/admin/settings', value: 'users' },
      { label: '운영 설정', title: '운영 설정', to: '/admin/settings?tab=system', value: 'system' },
    ],
  },
]

/** 메뉴에는 없고 목록에서 눌러 들어가는 상세 화면. 문서·품목마다 탭이 따로 열림. title은 이름을 불러오기 전까지만 보임 */
const DETAILS: { pattern: RegExp; group: string; title: string }[] = [
  { pattern: /^\/admin\/review\/\d+$/, group: '/admin/review', title: '문서 상세' },
  { pattern: /^\/admin\/stock\/\d+$/, group: '/admin/stock', title: '입출고 내역' },
]

export interface PageInfo {
  /** 탭을 구분하는 값. 메뉴 화면은 메뉴 주소(MenuLeaf.to), 상세는 경로. 기간·검색 같은 나머지 주소 값은 넣지 않음 */
  key: string
  /** 속한 메뉴(MenuGroup.to) */
  group: string
  title: string
  serverAdminOnly?: boolean
}

/** 주소가 어느 메뉴·탭인지. 옛 주소처럼 다른 곳으로 넘기기만 하는 화면이면 null */
export function pageOf(pathname: string, search: string): PageInfo | null {
  const path = pathname.replace(/\/+$/, '')
  const detail = DETAILS.find((d) => d.pattern.test(path))
  if (detail) return { key: path, group: detail.group, title: detail.title }

  for (const group of ADMIN_MENU) {
    if (path === group.to) {
      if (!group.children || !group.param) return { key: group.to, group: group.to, title: group.label }
      const value = new URLSearchParams(search).get(group.param)
      const leaf = group.children.find((c) => c.value !== undefined && c.value === value) ?? group.children[0]
      return { key: leaf.to, group: group.to, title: leaf.title, serverAdminOnly: leaf.serverAdminOnly }
    }
    const leaf = group.children?.find((c) => c.value === undefined && c.to === path)
    if (leaf) return { key: leaf.to, group: group.to, title: leaf.title }
  }
  return null
}
