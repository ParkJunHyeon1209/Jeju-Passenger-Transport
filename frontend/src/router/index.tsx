import { createBrowserRouter, Navigate, type RouteObject } from 'react-router'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { MechanicLayout } from '@/components/layout/MechanicLayout'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { RequireRole, ServerAdminOnly } from '@/components/layout/RequireRole'
import { BooksPage, SettlementRedirect } from '@/pages/admin/BooksPage'
import { DashboardPage } from '@/pages/admin/DashboardPage'
import { DbPage } from '@/pages/admin/DbPage'
import { MechanicsPage } from '@/pages/admin/MechanicsPage'
import { ReviewDetailPage } from '@/pages/admin/ReviewDetailPage'
import { ReviewListPage } from '@/pages/admin/ReviewListPage'
import { SettingsPage } from '@/pages/admin/SettingsPage'
import { StockAdjustmentsPage } from '@/pages/admin/StockAdjustmentsPage'
import { StockHistoryPage } from '@/pages/admin/StockHistoryPage'
import { StockPage } from '@/pages/admin/StockPage'
import { ErrorPage } from '@/pages/ErrorPage'
import { LandingPage } from '@/pages/LandingPage'
import { LoginPage } from '@/pages/LoginPage'
import { ClosingPage } from '@/pages/mechanic/ClosingPage'
import { HistoryPage } from '@/pages/mechanic/HistoryPage'
import { MechanicDocumentPage } from '@/pages/mechanic/MechanicDocumentPage'
import { MechanicHomePage } from '@/pages/mechanic/MechanicHomePage'
import { MechanicStockPage } from '@/pages/mechanic/MechanicStockPage'
import { RegisterPage } from '@/pages/mechanic/RegisterPage'
import { NotFoundPage } from '@/pages/NotFoundPage'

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
      { path: 'login', element: <LoginPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    // 정비원 모바일 화면(M-01~M-07)
    path: 'mechanic',
    element: (
      <RequireRole roles={['MECHANIC']}>
        <MechanicLayout />
      </RequireRole>
    ),
    errorElement: <ErrorPage fullScreen />,
    children: guarded([
      { index: true, element: <MechanicHomePage /> },
      { path: 'register/:direction', element: <RegisterPage /> },
      { path: 'documents/:id', element: <MechanicDocumentPage /> },
      { path: 'closing', element: <ClosingPage /> },
      { path: 'stock', element: <MechanicStockPage /> },
      { path: 'history', element: <HistoryPage /> },
    ]),
  },
  {
    // 관리팀 PC 화면(A-01~A-16)
    path: 'admin',
    element: (
      <RequireRole roles={['ADMIN', 'SERVER_ADMIN']}>
        <AdminLayout />
      </RequireRole>
    ),
    errorElement: <ErrorPage fullScreen />,
    children: guarded([
      { index: true, element: <DashboardPage />, handle: WIDE },
      { path: 'review', element: <ReviewListPage />, handle: WIDE },
      { path: 'review/:id', element: <ReviewDetailPage />, handle: WIDE },
      { path: 'stock', element: <StockPage />, handle: WIDE },
      { path: 'stock/adjustments', element: <StockAdjustmentsPage />, handle: WIDE },
      { path: 'stock/:partId', element: <StockHistoryPage />, handle: WIDE },
      { path: 'mechanics', element: <MechanicsPage />, handle: WIDE },
      { path: 'books', element: <BooksPage />, handle: WIDE },
      // 옛 주소(결산·증빙). 예전 링크·즐겨찾기가 장부로 오게, 탭·차량 같은 주소 값은 그대로 넘김
      { path: 'settlement', element: <SettlementRedirect /> },
      { path: 'db', element: <DbPage />, handle: WIDE },
      { path: 'import', element: <Navigate to="/admin/db?tab=import" replace /> },
      { path: 'settings', element: <ServerAdminOnly><SettingsPage /></ServerAdminOnly> },
    ]),
  },
])
