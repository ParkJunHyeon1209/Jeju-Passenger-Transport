import { createBrowserRouter, Navigate } from 'react-router'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { MechanicLayout } from '@/components/layout/MechanicLayout'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { RequireRole } from '@/components/layout/RequireRole'
import { BooksPage, SettlementRedirect } from '@/pages/admin/BooksPage'
import { DashboardPage } from '@/pages/admin/DashboardPage'
import { DbPage } from '@/pages/admin/DbPage'
import { MechanicsPage } from '@/pages/admin/MechanicsPage'
import { ReviewDetailPage } from '@/pages/admin/ReviewDetailPage'
import { ReviewListPage } from '@/pages/admin/ReviewListPage'
import { SettingsPage } from '@/pages/admin/SettingsPage'
import { StockHistoryPage } from '@/pages/admin/StockHistoryPage'
import { StockPage } from '@/pages/admin/StockPage'
import { LandingPage } from '@/pages/LandingPage'
import { LoginPage } from '@/pages/LoginPage'
import { ClosingPage } from '@/pages/mechanic/ClosingPage'
import { HistoryPage } from '@/pages/mechanic/HistoryPage'
import { MechanicDocumentPage } from '@/pages/mechanic/MechanicDocumentPage'
import { MechanicHomePage } from '@/pages/mechanic/MechanicHomePage'
import { MechanicStockPage } from '@/pages/mechanic/MechanicStockPage'
import { RegisterPage } from '@/pages/mechanic/RegisterPage'
import { NotFoundPage } from '@/pages/NotFoundPage'

export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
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
      <RequireRole role="MECHANIC">
        <MechanicLayout />
      </RequireRole>
    ),
    children: [
      { index: true, element: <MechanicHomePage /> },
      { path: 'register/:direction', element: <RegisterPage /> },
      { path: 'documents/:id', element: <MechanicDocumentPage /> },
      { path: 'closing', element: <ClosingPage /> },
      { path: 'stock', element: <MechanicStockPage /> },
      { path: 'history', element: <HistoryPage /> },
    ],
  },
  {
    // 관리팀 PC 화면(A-01~A-16)
    path: 'admin',
    element: (
      <RequireRole role="ADMIN">
        <AdminLayout />
      </RequireRole>
    ),
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'review', element: <ReviewListPage /> },
      { path: 'review/:id', element: <ReviewDetailPage /> },
      { path: 'stock', element: <StockPage /> },
      { path: 'stock/:partId', element: <StockHistoryPage /> },
      { path: 'mechanics', element: <MechanicsPage /> },
      { path: 'books', element: <BooksPage /> },
      // 옛 주소(결산·증빙). 예전 링크·즐겨찾기가 장부로 오게, 탭·차량 같은 주소 값은 그대로 넘김
      { path: 'settlement', element: <SettlementRedirect /> },
      { path: 'db', element: <DbPage /> },
      { path: 'import', element: <Navigate to="/admin/db?tab=import" replace /> },
      { path: 'settings', element: <SettingsPage /> },
    ],
  },
])
