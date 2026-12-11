import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  Alias,
  AlertsData,
  ClosingResult,
  CurrentShift,
  DashboardData,
  Direction,
  DocStatus,
  DocumentDetail,
  DocumentSummary,
  SettingItem,
  SettlementData,
  StockItem,
  StockStatus,
  User,
  Vehicle,
  Vendor,
} from '@/types/domain'
import { api } from './client'
import { REFETCH_INTERVAL } from './queryClient'

export const keys = {
  shift: ['me', 'shift'] as const,
  myDocuments: ['documents', 'mine'] as const,
  documents: (status: DocStatus | 'ALL') => ['documents', 'list', status] as const,
  document: (id: number) => ['documents', 'detail', id] as const,
  stocks: (statuses: StockStatus[], vehicle?: string) => ['stocks', statuses, vehicle ?? ''] as const,
  dashboard: ['dashboard'] as const,
  alerts: ['alerts'] as const,
  settlement: (from: string, to: string) => ['settlement', from, to] as const,
  master: (name: string) => ['master', name] as const,
}

/* ---------- 로그인 ---------- */

export const useLoginMutation = () =>
  useMutation({ mutationFn: (email: string) => api.post<User>('/auth/login', { email }) })

export const useLogoutMutation = () => useMutation({ mutationFn: () => api.post<void>('/auth/logout') })

/* ---------- 정비원 ---------- */

export const useCurrentShiftQuery = () =>
  useQuery({ queryKey: keys.shift, queryFn: () => api.get<CurrentShift>('/me/shift') })

export function useCloseShiftMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (result: ClosingResult) => api.post<CurrentShift>('/me/shift/closing', { result }),
    onSuccess: (shift) => client.setQueryData(keys.shift, shift),
  })
}

export const useMyDocumentsQuery = (limit = 15) =>
  useQuery({
    queryKey: keys.myDocuments,
    queryFn: () => api.get<DocumentSummary[]>('/documents', { query: { mine: 1, limit } }),
    // 판독 중인 문서가 있으면 3초마다 상태를 다시 읽음
    refetchInterval: (query) =>
      query.state.data?.some((d) => d.readStatus === 'WAITING' || d.readStatus === 'READING')
        ? REFETCH_INTERVAL.readingStatus
        : false,
  })

export function useRegisterDocumentMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ direction, photo }: { direction: Direction; photo: Blob | null }) => {
      const form = new FormData()
      form.append('direction', direction)
      if (photo) form.append('photo', photo, 'photo.jpg')
      return api.post<DocumentSummary>('/documents', form)
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['documents'] }),
  })
}

/* ---------- 문서 ---------- */

export const useDocumentsQuery = (status: DocStatus | 'ALL') =>
  useQuery({
    queryKey: keys.documents(status),
    queryFn: () => api.get<DocumentSummary[]>('/documents', { query: { status } }),
    refetchInterval: REFETCH_INTERVAL.reviewList,
  })

export const useDocumentQuery = (id: number) =>
  useQuery({
    queryKey: keys.document(id),
    queryFn: () => api.get<DocumentDetail>(`/documents/${id}`),
    refetchInterval: (query) => {
      const status = query.state.data?.readStatus
      return status === 'WAITING' || status === 'READING' ? REFETCH_INTERVAL.readingStatus : false
    },
  })

function useDocumentAction<TVariables>(id: number, request: (variables: TVariables) => Promise<DocumentDetail>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: (doc) => {
      client.setQueryData(keys.document(id), doc)
      client.invalidateQueries({ queryKey: ['documents', 'list'] })
      client.invalidateQueries({ queryKey: keys.myDocuments })
      client.invalidateQueries({ queryKey: keys.shift })
      client.invalidateQueries({ queryKey: keys.dashboard })
      client.invalidateQueries({ queryKey: ['stocks'] })
      client.invalidateQueries({ queryKey: keys.alerts })
    },
  })
}

export const useMechanicConfirmMutation = (id: number) =>
  useDocumentAction(id, () => api.post<DocumentDetail>(`/documents/${id}/mechanic-confirm`))

export const useMechanicCancelMutation = (id: number) =>
  useDocumentAction(id, () => api.post<DocumentDetail>(`/documents/${id}/mechanic-cancel`))

export interface ItemPatch {
  itemId: number
  partCode?: string | null
  quantity?: number | null
  unitPrice?: number | null
  notPart?: boolean
  remember?: boolean
  viaRecommendation?: boolean
}

export const useUpdateItemMutation = (id: number) =>
  useDocumentAction(id, ({ itemId, ...patch }: ItemPatch) =>
    api.patch<DocumentDetail>(`/documents/${id}/items/${itemId}`, patch),
  )

export const useApproveMutation = (id: number) =>
  useDocumentAction(id, (version: number) => api.post<DocumentDetail>(`/documents/${id}/approve`, { version }))

export const useCancelDocumentMutation = (id: number) =>
  useDocumentAction(id, (reason: string) => api.post<DocumentDetail>(`/documents/${id}/cancel`, { reason }))

/* ---------- 재고·대시보드 ---------- */

export const useStocksQuery = (statuses: StockStatus[] = [], vehicle?: string, refetchInterval?: number) =>
  useQuery({
    queryKey: keys.stocks(statuses, vehicle),
    queryFn: () => api.get<StockItem[]>('/stocks', { query: { status: statuses, vehicle } }),
    refetchInterval,
  })

export const useDashboardQuery = () =>
  useQuery({
    queryKey: keys.dashboard,
    queryFn: () => api.get<DashboardData>('/dashboard'),
    refetchInterval: REFETCH_INTERVAL.dashboard,
  })

export const useAlertsQuery = () => useQuery({ queryKey: keys.alerts, queryFn: () => api.get<AlertsData>('/alerts') })

export const useSettlementQuery = (from: string, to: string) =>
  useQuery({
    queryKey: keys.settlement(from, to),
    queryFn: () => api.get<SettlementData>('/settlement', { query: { from, to } }),
  })

/* ---------- 기준 정보 ---------- */

const useMaster = <T,>(name: string) =>
  useQuery({ queryKey: keys.master(name), queryFn: () => api.get<T>(`/${name}`), staleTime: 60_000 })

export const useVehiclesQuery = () => useMaster<Vehicle[]>('vehicles')
export const useVendorsQuery = () => useMaster<Vendor[]>('vendors')
export const useAliasesQuery = () => useMaster<Alias[]>('aliases')
export const useSettingsQuery = () => useMaster<SettingItem[]>('settings')
export const useUsersQuery = () => useMaster<User[]>('users')
