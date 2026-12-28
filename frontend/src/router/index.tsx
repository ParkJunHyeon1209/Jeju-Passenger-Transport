import type { ComponentType } from 'react'
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { RequireRole, ServerAdminOnly } from '@/components/layout/RequireRole'
import { Loading } from '@/components/ui/States'
import { ErrorPage } from '@/pages/ErrorPage'
import { LandingPage } from '@/pages/LandingPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { connectDialogHistory } from '@/lib/dialogHistory'

/**
 * 관리팀·정비원 화면은 첫 로딩에서 빼고 화면마다 따로 받음(정비원 휴대폰이 관리팀 화면까지 받지 않게).
 * 새 화면을 추가할 때도 위에서 import하지 말고 여기에 넣을 것
 */
const ADMIN_PAGES = {
  dashboard: () => import('@/pages/admin/DashboardPage'),
  reviewList: () => import('@/pages/admin/ReviewListPage'),
  reviewDetail: () => import('@/pages/admin/ReviewDetailPage'),
  stock: () => import('@/pages/admin/StockPage'),
  stockAdjustments: () => import('@/pages/admin/StockAdjustmentsPage'),
  stockHistory: () => import('@/pages/admin/StockHistoryPage'),
  mechanics: () => import('@/pages/admin/MechanicsPage'),
  books: () => import('@/pages/admin/BooksPage'),
  db: () => import('@/pages/admin/DbPage'),
  vehicleType: () => import('@/pages/admin/VehiclesPanel'),
  settings: () => import('@/pages/admin/SettingsPage'),
}

const MECHANIC_PAGES = {
  home: () => import('@/pages/mechanic/MechanicHomePage'),
  register: () => import('@/pages/mechanic/RegisterPage'),
  document: () => import('@/pages/mechanic/MechanicDocumentPage'),
  closing: () => import('@/pages/mechanic/ClosingPage'),
  stock: () => import('@/pages/mechanic/MechanicStockPage'),
  history: () => import('@/pages/mechanic/HistoryPage'),
}

/** 받은 파일에서 그 이름의 화면을 꺼내 라우트에 넣음 */
const page =
  <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  async () => ({ Component: (await load())[name] })

/**
 * 첫 화면이 뜬 뒤 같은 영역의 나머지 화면을 미리 받아 둠. 메뉴를 옮길 때 기다리지 않고,
 * 열어 둔 사이 새 버전이 배포돼 예전 파일이 없어져도 쓰던 화면을 계속 옮겨 다닐 수 있음
 */
const preload = (pages: Record<string, () => Promise<unknown>>) => {
  if (!import.meta.env.PROD) return
  setTimeout(() => {
    // 못 받으면 그 화면을 열 때 다시 받으므로 넘어감
    for (const load of Object.values(pages)) load().catch(() => {})
  }, 2000)
}

/**
 * 여러 열·품목을 비교하는 관리팀 화면(대시보드·목록·표·장부)과 서류 사진을 보며 줄을 대조하는 검토 상세:
 * 큰 모니터에서 본문 최대 폭 없이 좌우 32px 여백만 둠. 설정 화면은 1440px 그대로
 */
const WIDE = { wide: true }

/**
 * 화면에서 오류가 나면 메뉴와 탭은 두고 본문만 안내로 바꿈. 메뉴까지 깨지면 바깥 errorElement가 화면 전체를 대신함.
 */
const guarded = (children: RouteObject[]): RouteObject[] => [{ errorElement: <ErrorPage />, children }]

export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    errorElement: <ErrorPage fullScreen />,
    children: [
      { index: true, element: <LandingPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    // 정비원 모바일 화면(M-01~M-07)
    path: 'mechanic',
    lazy: async () => {
      const { MechanicLayout } = await import('@/components/layout/MechanicLayout')
      preload(MECHANIC_PAGES)
      return {
        element: (
          <RequireRole roles={['MECHANIC']}>
            <MechanicLayout />
          </RequireRole>
        ),
      }
    },
    hydrateFallbackElement: <Loading />,
    errorElement: <ErrorPage fullScreen />,
    children: guarded([
      { index: true, lazy: page(MECHANIC_PAGES.home, 'MechanicHomePage') },
      { path: 'register/:direction', lazy: page(MECHANIC_PAGES.register, 'RegisterPage') },
      { path: 'documents/:id', lazy: page(MECHANIC_PAGES.document, 'MechanicDocumentPage') },
      { path: 'closing', lazy: page(MECHANIC_PAGES.closing, 'ClosingPage') },
      { path: 'stock', lazy: page(MECHANIC_PAGES.stock, 'MechanicStockPage') },
      { path: 'history', lazy: page(MECHANIC_PAGES.history, 'HistoryPage') },
    ]),
  },
  {
    // 관리팀 PC 화면(A-01~A-16)
    path: 'admin',
    lazy: async () => {
      const { AdminLayout } = await import('@/components/layout/AdminLayout')
      preload(ADMIN_PAGES)
      return {
        element: (
          <RequireRole roles={['ADMIN', 'SERVER_ADMIN']}>
            <AdminLayout />
          </RequireRole>
        ),
      }
    },
    hydrateFallbackElement: <Loading />,
    errorElement: <ErrorPage fullScreen />,
    children: guarded([
      { index: true, lazy: page(ADMIN_PAGES.dashboard, 'DashboardPage'), handle: WIDE },
      { path: 'review', lazy: page(ADMIN_PAGES.reviewList, 'ReviewListPage'), handle: WIDE },
      { path: 'review/:id', lazy: page(ADMIN_PAGES.reviewDetail, 'ReviewDetailPage'), handle: WIDE },
      { path: 'stock', lazy: page(ADMIN_PAGES.stock, 'StockPage'), handle: WIDE },
      { path: 'stock/adjustments', lazy: page(ADMIN_PAGES.stockAdjustments, 'StockAdjustmentsPage'), handle: WIDE },
      { path: 'stock/:partId', lazy: page(ADMIN_PAGES.stockHistory, 'StockHistoryPage'), handle: WIDE },
      { path: 'mechanics', lazy: page(ADMIN_PAGES.mechanics, 'MechanicsPage'), handle: WIDE },
      { path: 'books', lazy: page(ADMIN_PAGES.books, 'BooksPage'), handle: WIDE },
      // 옛 주소(결산·증빙). 예전 링크·즐겨찾기가 장부로 오게, 탭·차량 같은 주소 값은 그대로 넘김
      { path: 'settlement', lazy: page(ADMIN_PAGES.books, 'SettlementRedirect') },
      { path: 'db', lazy: page(ADMIN_PAGES.db, 'DbPage'), handle: WIDE },
      { path: 'db/vehicles/:typeId', lazy: page(ADMIN_PAGES.vehicleType, 'VehicleTypePage'), handle: WIDE },
      { path: 'import', element: <Navigate to="/admin/db?tab=import" replace /> },
      {
        path: 'settings',
        lazy: async () => {
          const { SettingsPage } = await ADMIN_PAGES.settings()
          return { element: <ServerAdminOnly><SettingsPage /></ServerAdminOnly> }
        },
      },
    ]),
  },
])

connectDialogHistory(router)
