/**
 * 화면이 쓰는 API 훅. 주소·요청 모양은 백엔드(docs/api.md) 그대로이고,
 * 응답은 adapters.ts로 화면 타입으로 바꿔서 돌려줌. 목업(MSW)도 같은 주소·모양으로 응답함.
 */
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type {
  ClosingResult,
  Direction,
  DocStatus,
  PartApplication,
  PartNumber,
  Role,
  ShiftType,
  Synonym,
  User,
  UserAccount,
} from '@/types/domain'
import { ALL_DOC_STATUSES } from '@/types/domain'
import type { Packaging } from '@/lib/partPackaging'
import {
  checkPartKinds,
  checkVehicleTypes,
  CODE_COLUMNS,
  CODE_REQUIRED,
  kindRows,
  typeRows,
  type CodeCheck,
  type CodeImportType,
  type PartKindCreate,
  type VehicleTypeCreate,
} from '@/lib/codeImport'
import { toYmd } from '@/lib/format'
import { guessColumns, toFixRows } from '@/lib/importFix'
import { saveCsv } from '@/lib/stock'
import { readTable, toCsv } from '@/lib/tableFile'
import { api, ApiError, download } from './client'
import {
  toAlias,
  toCheckReasonCounts,
  toCurrentShift,
  toDashboard,
  toDocumentDetail,
  toDocumentSummary,
  toMechanicDocument,
  toPart,
  toPartKind,
  toSetting,
  toSettlement,
  toShift,
  toStockItem,
  toStockHistory,
  toUser,
  toUserAccount,
  toVehicle,
  toVehicleType,
  toVendor,
} from './adapters'
import type {
  AdminDocumentDetail,
  AuditLogView,
  AliasView,
  CandidateCreateResult,
  CandidateGroup,
  CandidateStatus,
  Dashboard,
  DocumentPageDto,
  DocumentSummaryDto,
  HealthView,
  LoginResponse,
  LoginStep,
  MechanicDocumentView,
  PartGroupView,
  PartKindView,
  PartView,
  SettingView,
  Settlement,
  ShiftStatusView,
  StockAlertDetail,
  StockRow,
  StockHistoryDto,
  StockAdjustmentPage,
  StockImportPreview,
  FilePreview,
  ImportResult,
  MasterCsvType,
  SuggestResult,
  UserResponse,
  VehicleView,
  VehicleTypeView,
  VendorView,
} from './dto'
import { endSession, useAuthStore } from '@/stores/useAuthStore'
import { PAGE_SIZE } from '@/lib/pagination'
import { hasChosung, includesKeyword } from '@/lib/search'
import type { UnitKind } from '@/lib/units'
import { REFETCH_INTERVAL } from './queryClient'

export const keys = {
  shift: ['me', 'shift'] as const,
  myDocuments: ['documents', 'mine'] as const,
  myDocument: (id: number) => ['documents', 'mine', id] as const,
  documents: (status: DocStatus | 'ALL') => ['documents', 'list', status] as const,
  document: (id: number) => ['documents', 'detail', id] as const,
  stocks: (vehicleId?: number) => ['stocks', vehicleId ?? 'all'] as const,
  stockAlerts: ['stocks', 'alerts'] as const,
  stockAlert: (partId: number) => ['stocks', 'alerts', partId] as const,
  stockHistory: (partId: number, query: StockHistoryParams) => ['stocks', 'history', partId, query] as const,
  dashboard: ['dashboard'] as const,
  mechanicDocuments: (mechanicId: number | null, direction: Direction | 'ALL', from: string, to: string) =>
    ['documents', 'list', 'mechanic', mechanicId ?? 'all', direction, from, to] as const,
  stockAdjustments: (query: StockAdjustmentsParams) => ['stocks', 'adjustments', query] as const,
  settlement: (from: string, to: string) => ['settlement', from, to] as const,
  master: (name: string) => ['master', name] as const,
  auditLogs: ['audit-logs'] as const,
  health: ['health'] as const,
}

const isReading = (doc: { readStatus: string } | undefined) =>
  doc?.readStatus === 'WAITING' || doc?.readStatus === 'READING'

/* ---------- 로그인 ---------- */

export interface LoginResult {
  /** 다음 단계. DONE이면 로그인 끝 */
  next: LoginStep
  user: User | null
}

const toLoginResult = (r: LoginResponse): LoginResult => ({
  next: r.next,
  user: r.user ? toUser(r.user) : null,
})

export const useLoginMutation = () =>
  useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) =>
      api.post<LoginResponse>('/auth/login', { email, password }).then(toLoginResult),
  })

/** 임시 비밀번호로 들어왔을 때(서버를 처음 배포한 서버 관리자) 새 비밀번호 정하기 */
export const useFirstPasswordMutation = () =>
  useMutation({
    mutationFn: (newPassword: string) =>
      api.post<LoginResponse>('/auth/password/first', { newPassword }).then(toLoginResult),
  })

/** 로그인한 사람이 자기 비밀번호 바꾸기. 다른 기기의 로그인은 끝나고 지금 로그인은 이어짐. 백엔드 POST /auth/password/change */
export const useChangeMyPasswordMutation = () =>
  useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) =>
      api.post<LoginResponse>('/auth/password/change', body).then(toLoginResult),
    onError: (error) => {
      // /auth/* 요청의 401은 공통으로 처리하지 않음. 지금 비밀번호가 틀린 것이 아니면 로그인이 끝난 것
      if (error instanceof ApiError && error.status === 401 && error.code !== 'LOGIN_FAILED')
        endSession(error)
    },
  })

export const useLogoutMutation = () => useMutation({ mutationFn: () => api.post<void>('/auth/logout') })

/* ---------- 정비원: 근무조 ---------- */

export const useCurrentShiftQuery = () =>
  useQuery({
    queryKey: keys.shift,
    queryFn: () => api.get<ShiftStatusView[]>('/shift/mine'),
    select: (list) => toCurrentShift(list),
  })

export function useCloseShiftMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ shiftDate, result }: { shiftDate: string; result: ClosingResult }) =>
      api.post<ShiftStatusView>('/shift/mine', { shiftDate, result, note: null }).then(toShift),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: keys.shift })
      client.invalidateQueries({ queryKey: keys.dashboard })
    },
  })
}

/* ---------- 정비원: 내 문서 ---------- */

/** 최근 등록 15건(서버가 정함) */
export const useMyDocumentsQuery = () =>
  useQuery({
    queryKey: keys.myDocuments,
    queryFn: () => api.get<MechanicDocumentView[]>('/documents/mine').then((list) => list.map(toMechanicDocument)),
    // 판독 중인 문서가 있으면 3초마다 상태를 다시 읽음
    refetchInterval: (query) => (query.state.data?.some(isReading) ? REFETCH_INTERVAL.readingStatus : false),
  })

/**
 * 다시 찍어야 할 문서: 처리하지 않은 반려 문서 + AI 판독이 재촬영을 요구한 문서(retakeReason 있음).
 * 둘 다 정비원이 다시 찍거나 등록 취소해야 함
 */
export const useMyRejectedQuery = () =>
  useQuery({
    queryKey: [...keys.myDocuments, 'rejected'] as const,
    queryFn: () =>
      api.get<MechanicDocumentView[]>('/documents/mine/rejected').then((list) => list.map(toMechanicDocument)),
    refetchInterval: REFETCH_INTERVAL.mechanicRejected,
  })

export const useMyDocumentQuery = (id: number) =>
  useQuery({
    queryKey: keys.myDocument(id),
    queryFn: () => api.get<MechanicDocumentView>(`/documents/mine/${id}`).then(toMechanicDocument),
    // 판독 중이면 3초, 확인 대기면 10초마다(기한이 지나면 관리팀으로 자동으로 넘어감)
    refetchInterval: (query) => {
      const doc = query.state.data
      if (isReading(doc)) return REFETCH_INTERVAL.readingStatus
      return doc?.status === 'MECHANIC_PENDING' ? REFETCH_INTERVAL.mechanicConfirm : false
    },
  })

function invalidateAfterDocumentChange(client: QueryClient) {
  client.invalidateQueries({ queryKey: ['documents'] })
  client.invalidateQueries({ queryKey: keys.shift })
  client.invalidateQueries({ queryKey: keys.dashboard })
  client.invalidateQueries({ queryKey: ['stocks'] })
  client.invalidateQueries({ queryKey: ['settlement'] })
}

function useMyDocumentAction<TVariables>(id: number, request: (variables: TVariables) => Promise<MechanicDocumentView>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (variables: TVariables) => request(variables).then(toMechanicDocument),
    onSuccess: (doc) => {
      client.setQueryData(keys.myDocument(id), doc)
      invalidateAfterDocumentChange(client)
    },
  })
}

export const useMechanicConfirmMutation = (id: number) =>
  useMyDocumentAction(id, () => api.post<MechanicDocumentView>(`/documents/mine/${id}/confirm`))

export const useMechanicCancelMutation = (id: number) =>
  useMyDocumentAction(id, () => api.post<MechanicDocumentView>(`/documents/mine/${id}/cancel`, { reason: null }))

/**
 * 같은 사진에서 나온 다른 차량 서류처럼, 화면 주소와 다른 서류를 확인·취소할 때(id를 변수로 받음).
 * 취소는 그 서류 한 건만, 확인은 같은 사진의 확인 대기 서류를 모두 함께 넘김(서버)
 */
export function useMechanicActionByIdMutation(action: 'confirm' | 'cancel') {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: number) =>
      api
        .post<MechanicDocumentView>(`/documents/mine/${id}/${action}`, action === 'cancel' ? { reason: null } : undefined)
        .then(toMechanicDocument),
    onSuccess: (doc) => {
      client.setQueryData(keys.myDocument(doc.id), doc)
      invalidateAfterDocumentChange(client)
    },
  })
}

/** 정비원 구분 변경(입고↔출고). 판독이 끝났으면 서버가 모든 줄을 처음부터 다시 정함(M-05) */
export const useMechanicDirectionMutation = (id: number) =>
  useMyDocumentAction(id, (direction: Direction) =>
    api.post<MechanicDocumentView>(`/documents/mine/${id}/direction`, { direction }),
  )

/**
 * 정비원 재판독: 취소하지 않고 이미 찍은 사진을 AI가 다시 읽게 함(판독 중으로 돌아감).
 * 확인 기한은 서버가 비웠다가 판독이 끝나면 다시 정함.
 */
export const useMechanicRereadMutation = (id: number) =>
  useMyDocumentAction(id, () => api.post<MechanicDocumentView>(`/documents/mine/${id}/reread`))

/**
 * 다시 찍은 문서를 취소한 뒤, 원래 반려 문서가 다시 열렸는지(반려 미처리) 확인.
 * 열려 있으면 그 문서를, 아니면 null을 돌려준다(다시 찍기를 원래 문서와 이을지 정할 때 씀).
 */
export const fetchOpenRejectedOriginal = (id: number) =>
  api
    .get<MechanicDocumentView>(`/documents/mine/${id}`)
    .then(toMechanicDocument)
    .then((doc) => (doc.status === 'REJECTED' && !doc.rejectResolution ? doc : null))
    .catch(() => null)

/** 반려 문서·재촬영 요구 문서 등록 취소 */
export const useWithdrawMutation = (id: number) =>
  useMyDocumentAction(id, () => api.post<MechanicDocumentView>(`/documents/mine/${id}/withdraw`))

/** photo는 줄인 사진(판독·화면용), original은 찍은 그대로의 원본(증빙 보관용) */
const photoForm = (photo: Blob, original: File, direction?: Direction) => {
  const form = new FormData()
  if (direction) form.append('direction', direction)
  form.append('photo', photo, 'photo.jpg')
  form.append('original', original, original.name)
  return form
}

export function useRegisterDocumentMutation() {
  const client = useQueryClient()
  return useMutation({
    /** reshootOf가 있으면 반려·재촬영 요구 문서를 다시 찍음(구분은 원래 문서와 같음). 응답은 새 문서 */
    mutationFn: ({ direction, photo, original, reshootOf }: { direction: Direction; photo: Blob; original: File; reshootOf?: number }) =>
      (reshootOf
        ? api.post<MechanicDocumentView>(`/documents/mine/${reshootOf}/reshoot`, photoForm(photo, original))
        : api.post<MechanicDocumentView>('/documents/mine', photoForm(photo, original, direction))
      ).then(toMechanicDocument),
    onSuccess: () => invalidateAfterDocumentChange(client),
  })
}

/* ---------- 관리팀: 문서 ---------- */

const statusParam = (status: DocStatus | 'ALL') => (status === 'ALL' ? ALL_DOC_STATUSES : [status])

/** 상태별 문서 전체(최근 500건까지). 건수를 세거나 새 문서를 알아챌 때 씀. 목록 화면은 useDocumentPageQuery */
export const useDocumentsQuery = (status: DocStatus | 'ALL') =>
  useQuery({
    queryKey: keys.documents(status),
    queryFn: () =>
      api
        .get<DocumentSummaryDto[]>('/documents', { query: { status: statusParam(status), limit: 500 } })
        .then((list) => list.map(toDocumentSummary)),
    refetchInterval: REFETCH_INTERVAL.reviewList,
  })

export interface DocumentPageParams {
  status: DocStatus | 'ALL'
  direction: Direction | 'ALL'
  /** 문서번호·서류·거래처·차량번호·등록자. 비우면 전체 */
  keyword: string
  /** 0부터 */
  page: number
}

/** 쪽으로 나눠 주는 API가 한 번에 주는 최대 건수 */
const MAX_PAGE_SIZE = 200
/** 초성으로 검색하는 동안 다시 받지 않고 쓰는 시간(ms). 글자를 이어 치거나 쪽을 넘길 때 전체를 또 받지 않게 함 */
const CHOSUNG_LIST_STALE = 5_000

/** 모든 쪽을 받아 하나로 이음. 받는 사이 새 기록이 들어와 밀린 줄은 id로 한 번만 남김 */
async function fetchAllPages<T extends { id: number }>(
  fetchPage: (page: number, size: number) => Promise<{ totalCount: number; entries: T[] }>,
) {
  const first = await fetchPage(0, MAX_PAGE_SIZE)
  const pages = Math.ceil(first.totalCount / MAX_PAGE_SIZE)
  const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => fetchPage(i + 1, MAX_PAGE_SIZE)))
  return [...new Map([first, ...rest].flatMap((p) => p.entries).map((e) => [e.id, e])).values()]
}

/** 화면에서 거른 목록을 서버가 주는 한 쪽과 같은 모양으로 */
const pageOf = <T>(found: T[], page: number, size: number) => ({
  totalCount: found.length,
  page,
  size,
  entries: found.slice(page * size, (page + 1) * size),
})

/**
 * 검토 목록의 한 페이지. 거르기·검색도 서버가 하므로 문서가 많아져도 빠지지 않음.
 * 단, 서버는 초성을 몰라서 검색어에 초성이 있으면 조건에 맞는 문서를 모두 받아 화면에서 찾음
 */
export const useDocumentPageQuery = ({ status, direction, keyword, page }: DocumentPageParams) =>
  useQuery({
    queryKey: [...keys.documents(status), 'page', { direction, keyword, page }] as const,
    queryFn: async ({ client }) => {
      const fetchPage = (word: string, at: number, size: number) =>
        api
          .get<DocumentPageDto>('/documents/page', {
            query: {
              status: statusParam(status),
              direction: direction === 'ALL' ? undefined : direction,
              keyword: word,
              page: at,
              size,
            },
          })
          .then((p) => ({ ...p, entries: p.entries.map(toDocumentSummary) }))
      if (!hasChosung(keyword)) return fetchPage(keyword, page, PAGE_SIZE)
      const all = await client.fetchQuery({
        queryKey: [...keys.documents(status), 'all', direction],
        queryFn: () => fetchAllPages((at, size) => fetchPage('', at, size)),
        staleTime: CHOSUNG_LIST_STALE,
      })
      const found = all.filter((d) => includesKeyword(keyword, d.docNo, d.docType, d.vendorName, d.plateNo, d.registeredBy))
      return pageOf(found, page, PAGE_SIZE)
    },
    refetchInterval: REFETCH_INTERVAL.reviewList,
    // 쪽을 넘기거나 검색하는 동안 이전 표를 보여 줌(다른 상태 탭 것은 안 씀)
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[2] === status ? prev : undefined),
  })

/** 문서 목록 API가 한 번에 주는 최대 건수 */
const DOCUMENTS_LIMIT = 500

/**
 * 기간(등록일, 양 끝 포함) 안 문서를 모두 받음. 서버는 최근 등록부터 500건까지만 주므로,
 * 꽉 차서 오면 받은 것 중 가장 오래된 날까지로 끝일을 당겨 이어 받음(겹치는 날은 id로 한 번만 남김).
 */
async function fetchDocumentsInPeriod(
  mechanicId: number | null,
  direction: Direction | 'ALL',
  from: string,
  to: string,
) {
  const found = new Map<number, ReturnType<typeof toDocumentSummary>>()
  let until = to
  for (;;) {
    const list = await api.get<DocumentSummaryDto[]>('/documents', {
      query: {
        status: ALL_DOC_STATUSES,
        direction: direction === 'ALL' ? undefined : direction,
        registeredBy: mechanicId ?? undefined,
        from,
        to: until,
        limit: DOCUMENTS_LIMIT,
      },
    })
    const page = list.map(toDocumentSummary)
    page.forEach((d) => found.set(d.id, d))
    if (page.length < DOCUMENTS_LIMIT) break
    const oldest = toYmd(new Date(page[page.length - 1].registeredAt))
    // 하루에 500건이 넘으면 더 당길 수 없음
    if (oldest >= until) break
    until = oldest
  }
  return [...found.values()]
}

/** 정비원이 기간(등록일) 안에 등록한 입출고 문서. mechanicId가 null이면 전체 정비원 */
export const useMechanicDocumentsQuery = (
  mechanicId: number | null,
  direction: Direction | 'ALL',
  from: string,
  to: string,
) =>
  useQuery({
    queryKey: keys.mechanicDocuments(mechanicId, direction, from, to),
    queryFn: () => fetchDocumentsInPeriod(mechanicId, direction, from, to),
  })

export const useDocumentQuery = (id: number) =>
  useQuery({
    queryKey: keys.document(id),
    queryFn: () => api.get<AdminDocumentDetail>(`/documents/${id}`).then(toDocumentDetail),
    refetchInterval: (query) => (isReading(query.state.data) ? REFETCH_INTERVAL.readingStatus : false),
  })

/** 문서 수정이력(최근 것부터). 창을 열 때만 부름 */
export const useDocumentAuditQuery = (id: number, enabled: boolean) =>
  useQuery({
    queryKey: [...keys.document(id), 'audit'],
    queryFn: () => api.get<AuditLogView[]>(`/documents/${id}/audit-logs`),
    enabled,
  })

/** 여러 문서 상세를 한 번에(결산의 차량별 부품 집계). 문서 상세와 같은 캐시를 씀 */
export const useDocumentDetailsQuery = (ids: number[]) =>
  useQueries({
    queries: ids.map((id) => ({
      queryKey: keys.document(id),
      queryFn: () => api.get<AdminDocumentDetail>(`/documents/${id}`).then(toDocumentDetail),
    })),
    combine: (results) => ({
      data: results.every((r) => r.data) ? results.map((r) => r.data!) : undefined,
      isPending: results.some((r) => r.isPending),
      error: results.find((r) => r.error)?.error ?? null,
    }),
  })

function useDocumentAction<TVariables>(id: number, request: (variables: TVariables) => Promise<AdminDocumentDetail>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (variables: TVariables) => request(variables).then(toDocumentDetail),
    onSuccess: (doc) => {
      client.setQueryData(keys.document(id), doc)
      invalidateAfterDocumentChange(client)
    },
  })
}

/**
 * 품목 한 줄 고치기. 백엔드는 바꿀 것마다 주소가 따로라 순서대로 부르고,
 * 매번 돌아온 version을 다음 요청에 씀(어긋나면 409 STALE_VERSION).
 */
export interface ItemPatch {
  itemId: number
  version: number
  notPart?: boolean
  /** AI 추천 부품종류 승인 */
  recommendedKind?: string
  /** 부품종류 직접 선택 */
  partKindId?: number
  partId?: number
  /** 이 표기를 별칭으로 기억 */
  remember?: boolean
  /** 단위 고르기. SET로 관리하는 부품만(아니면 400 NOT_SET_PART). 수량·단가가 서버에서 다시 환산됨 */
  unit?: UnitKind
  values?: { quantity: number | null; unitPrice: number | null }
}

async function patchItem(id: number, patch: ItemPatch) {
  const base = `/documents/${id}/items/${patch.itemId}`
  let version = patch.version
  let doc: AdminDocumentDetail | null = null
  const run = async (call: (v: number) => Promise<AdminDocumentDetail>) => {
    doc = await call(version)
    version = doc.version
  }
  if (patch.notPart !== undefined) {
    await run((v) => api.put(`${base}/not-part`, { version: v, notPart: patch.notPart }))
  }
  // 부품이 바뀌면 서버가 SET당 개수로 수량·단가를 다시 환산하므로, 화면에서 본 부품 기준으로 고친 단위·수량을 먼저 보냄
  if (patch.unit) {
    await run((v) => api.put(`${base}/unit`, { version: v, unit: patch.unit }))
  }
  if (patch.values) {
    await run((v) => api.put(`${base}/values`, { version: v, ...patch.values }))
  }
  if (patch.recommendedKind) {
    await run((v) => api.post(`${base}/recommendation`, { version: v, kindName: patch.recommendedKind }))
  }
  if (patch.partKindId != null) {
    await run((v) =>
      api.put(`${base}/kind`, { version: v, partKindId: patch.partKindId, remember: patch.remember ?? false }),
    )
  }
  if (patch.partId != null) {
    await run((v) => api.put(`${base}/part`, { version: v, partId: patch.partId, remember: patch.remember ?? false }))
  }
  return doc ?? api.get<AdminDocumentDetail>(`/documents/${id}`)
}

export const useUpdateItemMutation = (id: number) => useDocumentAction(id, (patch: ItemPatch) => patchItem(id, patch))

export const useApproveMutation = (id: number) =>
  useDocumentAction(id, (version: number) => api.post<AdminDocumentDetail>(`/documents/${id}/approve`, { version }))

/** AI 재판독: 사진을 다시 읽음. 판독이 끝나면 지금 줄은 새로 읽은 줄로 바뀜(지운 줄은 수정이력에 남음) */
export const useRereadMutation = (id: number) =>
  useDocumentAction(id, (version: number) => api.post<AdminDocumentDetail>(`/documents/${id}/reread`, { version }))

/** 코드 다시 정하기: 별칭·품번·적용 조건을 고친 뒤 이 문서에 반영함. 사람이 고르거나 승인한 줄은 서버가 그대로 둠 */
export const useReresolveMutation = (id: number) =>
  useDocumentAction(id, (version: number) => api.post<AdminDocumentDetail>(`/documents/${id}/reresolve`, { version }))

/** 반려: 정비원에게 사유와 함께 돌려보냄(정비원이 다시 촬영하거나 등록을 취소함) */
export const useRejectMutation = (id: number) =>
  useDocumentAction(id, ({ version, reason }: { version: number; reason: string }) =>
    api.post<AdminDocumentDetail>(`/documents/${id}/reject`, { version, reason }),
  )

/** 승인 취소: 재고에서 빠지고 검토 대기로 돌아감(사유 필수) */
export const useUnapproveMutation = (id: number) =>
  useDocumentAction(id, ({ version, reason }: { version: number; reason: string }) =>
    api.post<AdminDocumentDetail>(`/documents/${id}/unapprove`, { version, reason }),
  )

export interface NewItem {
  version: number
  rawName: string
  rawPartNo: string | null
  quantity: number | null
  unitPrice: number | null
  /** 추가하면서 바로 지정할 표준코드(없으면 서버가 별칭·품번으로 찾은 결과 그대로) */
  partId?: number | null
  /** 이 표기를 별칭으로 기억 */
  remember?: boolean
}

/**
 * 줄 추가: 서류에 있는데 AI가 못 읽은 줄을 관리팀이 직접 넣음.
 * 백엔드 줄 추가 API는 표준코드를 받지 않아서, 추가한 뒤 그 줄에 표준코드 지정을 이어서 부름.
 */
async function addItem(id: number, { partId, remember, ...body }: NewItem) {
  const doc = await api.post<AdminDocumentDetail>(`/documents/${id}/items`, body)
  // 새 줄은 id가 가장 큼
  const added = doc.items.reduce<(typeof doc.items)[number] | null>((max, i) => (!max || i.id > max.id ? i : max), null)
  if (partId == null || !added || added.part?.id === partId) return doc
  return api.put<AdminDocumentDetail>(`/documents/${id}/items/${added.id}/part`, {
    version: doc.version,
    partId,
    remember: remember ?? false,
  })
}

/** 문서 머리 정보 고치기. 바뀐 것만 보냄 */
export interface HeaderPatch {
  version: number
  /** 구분을 바꾸면 모든 줄의 코드를 처음부터 다시 정함(먼저 보냄) */
  direction?: Direction
  /** 차량(출고). 바꾸면 차량이 필요한 줄의 코드를 다시 정함 */
  vehicleId?: number
  /** 서류 일자와 거래처는 백엔드가 한 요청으로 받음. 둘 중 하나만 바꿔도 지금 값을 같이 보냄 */
  header?: { docDate: string | null; vendorId: number | null }
}

/** 구분 → 차량 → 일자·거래처 순서로 부르고, 매번 돌아온 version을 다음 요청에 씀 */
async function patchHeader(id: number, patch: HeaderPatch) {
  const base = `/documents/${id}`
  let version = patch.version
  let doc: AdminDocumentDetail | null = null
  const run = async (call: (v: number) => Promise<AdminDocumentDetail>) => {
    doc = await call(version)
    version = doc.version
  }
  if (patch.direction) await run((v) => api.put(`${base}/direction`, { version: v, direction: patch.direction }))
  if (patch.vehicleId != null) await run((v) => api.put(`${base}/vehicle`, { version: v, vehicleId: patch.vehicleId }))
  if (patch.header) await run((v) => api.put(`${base}/header`, { version: v, ...patch.header }))
  if (!doc) throw new Error('바뀐 내용이 없습니다.')
  return doc as AdminDocumentDetail
}

export const useUpdateHeaderMutation = (id: number) => useDocumentAction(id, (patch: HeaderPatch) => patchHeader(id, patch))

export const useAddItemMutation = (id: number) => useDocumentAction(id, (body: NewItem) => addItem(id, body))

/** 줄 삭제: 잘못 읽힌 줄을 지움(사유 필수, 수정이력에 남음) */
export const useRemoveItemMutation = (id: number) =>
  useDocumentAction(id, ({ itemId, version, reason }: { itemId: number; version: number; reason: string }) =>
    api.post<AdminDocumentDetail>(`/documents/${id}/items/${itemId}/remove`, { version, reason }),
  )

/* ---------- 재고·대시보드 ---------- */

/** 관리팀 재고 현황. vehicleId를 주면 그 차량에 맞는 부품만 */
export const useStocksQuery = (vehicleId?: number) =>
  useQuery({
    queryKey: keys.stocks(vehicleId),
    queryFn: () => api.get<StockRow[]>('/stock', { query: { vehicleId } }).then((list) => list.map(toStockItem)),
  })

/** 승인 직전 재고 확인용: 캐시를 쓰지 않고 지금 재고를 새로 받음 */
export const useLatestStocksMutation = () =>
  useMutation({
    mutationFn: () => api.get<StockRow[]>('/stock').then((list) => list.map(toStockItem)),
  })

/**
 * 차량마다 맞는 부품 id(재고 현황 차량별 탭). 서버의 차량 조건은 차종·연식뿐이라(동력원은 차종에서),
 * 차종·연식이 같은 차량은 한 대만 물어보고 결과를 같이 씀. 차량 하나 조회와 같은 캐시(keys.stocks)
 */
export const useVehicleFitsQuery = (vehicles: { id: number; typeId: number; modelYear: number }[]) => {
  const reps = new Map<string, number>()
  for (const v of vehicles) {
    const k = `${v.typeId}-${v.modelYear}`
    if (!reps.has(k)) reps.set(k, v.id)
  }
  const repIds = [...reps.values()]
  return useQueries({
    queries: repIds.map((id) => ({
      queryKey: keys.stocks(id),
      queryFn: () => api.get<StockRow[]>('/stock', { query: { vehicleId: id } }).then((list) => list.map(toStockItem)),
    })),
    combine: (results) => {
      const done = results.every((r) => r.data)
      const byRep = new Map(repIds.map((id, i) => [id, new Set((results[i].data ?? []).map((s) => s.partId))]))
      return {
        /** 차량 id → 맞는 부품 id */
        data: done
          ? new Map(vehicles.map((v) => [v.id, byRep.get(reps.get(`${v.typeId}-${v.modelYear}`)!)!]))
          : undefined,
        isPending: results.some((r) => r.isPending),
        error: results.find((r) => r.error)?.error ?? null,
        refetch: () => results.forEach((r) => r.refetch()),
      }
    },
  })
}

/**
 * 승인된 입고 문서 목록(재고 현황 거래처별 탭). 재고 API에는 거래처가 없어서,
 * 이 문서들의 상세(useDocumentDetailsQuery)에서 거래처가 납품한 부품을 모음
 */
export const useConfirmedInDocumentsQuery = () =>
  useQuery({
    queryKey: [...keys.documents('CONFIRMED'), 'IN'] as const,
    queryFn: () =>
      api
        .get<DocumentSummaryDto[]>('/documents', { query: { status: ['CONFIRMED'], direction: 'IN', limit: 500 } })
        .then((list) => list.map(toDocumentSummary).filter((d) => d.direction === 'IN')),
  })

/**
 * 차량에 맞는 부품 id 모음. 재고 목록(vehicleId)과 같은 차량 조건(동력원·차종·연식)을 씀.
 * vehicleId가 없으면 부르지 않음
 */
export const useVehicleFitQuery = (vehicleId: number | null | undefined) =>
  useQuery({
    queryKey: keys.stocks(vehicleId ?? undefined),
    queryFn: () => api.get<StockRow[]>('/stock', { query: { vehicleId: vehicleId ?? undefined } }).then((list) => list.map(toStockItem)),
    select: (list) => new Set(list.map((s) => s.partId)),
    enabled: vehicleId != null,
  })

export interface StockHistoryParams {
  from: string
  to: string
  /** 0부터 */
  page: number
  size: number
}

/** 품목 하나의 기간별 입출고 내역(승인된 문서와 재고 조정, 서버에서 페이지 나눔) */
export const useStockHistoryQuery = (partId: number, query: StockHistoryParams) =>
  useQuery({
    queryKey: keys.stockHistory(partId, query),
    queryFn: () =>
      api.get<StockHistoryDto>(`/stock/${partId}/history`, { query: { ...query } }).then(toStockHistory),
    // 페이지·기간을 바꾸는 동안 이전 표를 보여 줌(다른 품목 것은 안 씀)
    placeholderData: (prev) => (prev?.partId === partId ? prev : undefined),
  })

/** 재고 수량 수정(서버 관리자만). expectedOnHand는 화면에 보이던 현재고로, 그사이 바뀌었으면 서버가 409로 막음 */
export interface StockAdjustmentsParams extends StockHistoryParams {
  /** 표준코드·품명·사유·수정한 사람. 비우면 전체 */
  keyword: string
}

/** 재고 수정 이력(모든 품목, 최근 것부터. 검색·페이지는 서버에서, 초성 검색만 기간 전체를 받아 화면에서) */
export const useStockAdjustmentsQuery = (query: StockAdjustmentsParams) =>
  useQuery({
    queryKey: keys.stockAdjustments(query),
    queryFn: async ({ client }): Promise<StockAdjustmentPage> => {
      const { keyword, from, to, page, size } = query
      const fetchPage = (params: StockAdjustmentsParams) =>
        api.get<StockAdjustmentPage>('/stock/adjustments', { query: { ...params } })
      if (!hasChosung(keyword)) return fetchPage(query)
      const all = await client.fetchQuery({
        // 재고를 고치면 다시 받도록 목록과 같은 'stocks' 아래에 둠
        queryKey: [...keys.stockAdjustments({ from, to, keyword: '', page: 0, size: 0 }), 'all'],
        queryFn: () => fetchAllPages((at, max) => fetchPage({ from, to, keyword: '', page: at, size: max })),
        staleTime: CHOSUNG_LIST_STALE,
      })
      const found = all.filter((a) => includesKeyword(keyword, a.partCode, a.partName, a.reason, a.adjustedBy))
      return { from, to, ...pageOf(found, page, size) }
    },
    placeholderData: keepPreviousData,
  })

export interface StockAdjust {
  partId: number
  onHand: number
  expectedOnHand: number
  reason: string
}

export function useAdjustStockMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ partId, ...body }: StockAdjust) => api.post<StockRow>(`/stock/${partId}/adjustments`, body),
    // 실패해도(그사이 재고가 바뀜) 새 재고를 보여 주려고 다시 불러옴
    onSettled: () => {
      client.invalidateQueries({ queryKey: ['stocks'] })
      client.invalidateQueries({ queryKey: keys.dashboard })
      client.invalidateQueries({ queryKey: ['settlement'] })
    },
  })
}

/** 재고 파일 미리보기(서버 관리자만). 저장하지 않음 */
export const useStockImportPreviewMutation = () =>
  useMutation({ mutationFn: (file: File) => api.post<StockImportPreview>('/stock/import/preview', fileForm(file)) })

/** 여러 품목 재고를 한꺼번에 조정. 하나라도 안 되면 서버가 모두 저장하지 않음 */
export function useAdjustStocksMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (items: StockAdjust[]) => api.post<{ adjusted: number }>('/stock/adjustments', { items }),
    onSettled: () => {
      client.invalidateQueries({ queryKey: ['stocks'] })
      client.invalidateQueries({ queryKey: keys.dashboard })
      client.invalidateQueries({ queryKey: ['settlement'] })
    },
  })
}

/** 부족·음수 재고(정비원도 볼 수 있음) */
export const useStockAlertsQuery = (refetchInterval?: number) =>
  useQuery({
    queryKey: keys.stockAlerts,
    queryFn: () => api.get<StockRow[]>('/stock/alerts').then((list) => list.map(toStockItem)),
    refetchInterval,
  })

/** 부족·음수 품목 하나의 거래처별 마지막 입고와 품번 */
export const useStockAlertDetailQuery = (partId: number, refetchInterval?: number) =>
  useQuery({
    queryKey: keys.stockAlert(partId),
    queryFn: () => api.get<StockAlertDetail>(`/stock/alerts/${partId}`),
    refetchInterval,
  })

const fetchDashboard = () => api.get<Dashboard>('/report/dashboard').then(toDashboard)

export const useDashboardQuery = () =>
  useQuery({ queryKey: keys.dashboard, queryFn: fetchDashboard, refetchInterval: REFETCH_INTERVAL.dashboard })

/**
 * 검토 대기 문서가 막힌 까닭별 개수. 모아 주는 API가 없어 막힌 문서의 상세를 읽어 셈.
 * 문서 수만큼 요청하므로 따로 자동 갱신하지 않고, 대시보드의 막힌 문서 수(blocked)가 바뀔 때만 다시 셈
 */
export const useCheckReasonsQuery = (blocked: number) =>
  useQuery({
    queryKey: ['documents', 'check-reasons', blocked] as const,
    queryFn: async () => {
      const list = await api.get<DocumentSummaryDto[]>('/documents', { query: { status: ['REVIEW_PENDING'], limit: 500 } })
      const details = await Promise.all(
        list.filter((d) => !d.canApprove).map((d) => api.get<AdminDocumentDetail>(`/documents/${d.id}`)),
      )
      return { documents: details.length, reasons: toCheckReasonCounts(details) }
    },
    enabled: blocked > 0,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  })

/** 정비원별 최근 7일 마감 현황(대시보드 응답의 week) */
export const useMechanicClosingsQuery = () =>
  useQuery({ queryKey: keys.dashboard, queryFn: fetchDashboard, select: (d) => d.mechanicClosings })

export const useSettlementQuery = (from: string, to: string) =>
  useQuery({
    queryKey: keys.settlement(from, to),
    queryFn: () => api.get<Settlement>('/report/settlement', { query: { from, to } }).then(toSettlement),
  })

/* ---------- 기준 정보 ---------- */

function useMaster<TDto, T>(name: string, path: string, map: (dto: TDto) => T) {
  return useQuery({
    queryKey: keys.master(name),
    queryFn: () => api.get<TDto[]>(path).then((list) => list.map(map)),
    staleTime: 60_000,
  })
}

export const useVehiclesQuery = () => useMaster<VehicleView, ReturnType<typeof toVehicle>>('vehicles', '/master/vehicles', toVehicle)
export const useVendorsQuery = () => useMaster<VendorView, ReturnType<typeof toVendor>>('vendors', '/master/vendors', toVendor)
export const useAliasesQuery = () => useMaster<AliasView, ReturnType<typeof toAlias>>('aliases', '/master/aliases', toAlias)
export const usePartKindsQuery = () =>
  useMaster<PartKindView, ReturnType<typeof toPartKind>>('part-kinds', '/master/part-kinds', toPartKind)
export const usePartsQuery = () => useMaster<PartView, ReturnType<typeof toPart>>('parts', '/master/parts', toPart)
export const useVehicleTypesQuery = () =>
  useMaster<VehicleTypeView, ReturnType<typeof toVehicleType>>('vehicle-types', '/master/vehicle-types', toVehicleType)
const same = <T,>(value: T) => value
export const usePartGroupsQuery = () => useMaster<PartGroupView, PartGroupView>('part-groups', '/master/part-groups', same)
export const usePartNumbersQuery = () => useMaster<PartNumber, PartNumber>('part-numbers', '/master/part-numbers', same)
export const useSynonymsQuery = () => useMaster<Synonym, Synonym>('synonyms', '/master/synonyms', same)
export const useSettingsQuery = () =>
  useMaster<SettingView, ReturnType<typeof toSetting>>('settings', '/settings', toSetting)
export const useUsersQuery = () => useMaster<UserResponse, UserAccount>('users', '/users', toUserAccount)

/** 사용자 등록. 백엔드 POST /users. 정비원이 아니면 근무는 서버가 비움 */
export interface UserForm {
  name: string
  email: string
  role: Role
  shiftType: ShiftType | null
  /** 수정할 때 비우면 지금 비밀번호를 그대로 둠 */
  password: string
}

export function useCreateUserMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: UserForm) => api.post<UserResponse>('/users', body),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.master('users') }),
  })
}

/** 사용자 수정. 내 이름을 고치면 화면 위쪽에도 바로 보이게 함. 백엔드 PUT /users/{id} */
export function useUpdateUserMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: UserForm & { id: number }) => api.put<UserResponse>(`/users/${id}`, body),
    onSuccess: (saved) => {
      const { user, setUser } = useAuthStore.getState()
      if (user?.id === saved.id) setUser(toUser(saved))
      return client.invalidateQueries({ queryKey: keys.master('users') })
    },
  })
}

/** 사용자 삭제. 기록이 있으면 409 USER_HAS_RECORDS. 백엔드 DELETE /users/{id} */
export function useDeleteUserMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (userId: number) => api.delete<void>(`/users/${userId}`),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.master('users') }),
  })
}

/** 사용자 사용 중지·다시 사용. 백엔드 PUT /users/{id}/active */
export function useSetUserActiveMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      api.put<UserResponse>(`/users/${id}/active`, { active }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.master('users') }),
  })
}

/** 잠긴 계정 풀기. 백엔드 POST /auth/unlock/{userId} */
export function useUnlockUserMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (userId: number) => api.post<UserResponse>(`/auth/unlock/${userId}`),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.master('users') }),
  })
}

/** 서버 관리자 넘기기. 성공하면 내 로그인이 끝나므로 목록을 다시 부르지 않음. 백엔드 PUT /users/{id} */
export function useHandOverServerAdminMutation() {
  return useMutation({
    mutationFn: (user: User) =>
      api.put<UserResponse>(`/users/${user.id}`, { name: user.name, email: user.email, role: 'SERVER_ADMIN', shiftType: null }),
  })
}

/** 설정값 하나 바꾸기. 비우면 코드 기본값을 씀. 백엔드 PUT /settings/{key} */
export function useUpdateSettingMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ key, value }: { key: string; value: string }) =>
      api.put<SettingView>(`/settings/${encodeURIComponent(key)}`, { value }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.master('settings') }),
  })
}

/* ---------- 기준 정보 수정·삭제 ---------- */

/** 기준 정보 한 줄 수정. 백엔드 PUT /master/{type}/{id} (항목마다 바꿀 수 있는 칸이 다름) */
export type MasterUpdate =
  | { type: 'aliases'; id: number; partKindId: number; fixedPartId: number | null }
  // 적용 조건과 묶음 단위는 바꿀 때만 보냄(안 보내면 서버가 그대로 둠)
  | ({ type: 'parts'; id: number; name: string; unit: string; safetyStock: number; packaging?: Packaging } & Partial<PartApplication>)
  | { type: 'vehicles'; id: number; plateNo: string; vehicleTypeId: number; modelYear: number }
  | { type: 'vendors'; id: number; name: string; aliases: string[]; removedAliases: string[]; /** 바꿀 때만 보냄 */ vatIncluded?: boolean | null }

const invalidateMaster = (client: QueryClient) => {
  client.invalidateQueries({ queryKey: ['master'] })
  client.invalidateQueries({ queryKey: ['stocks'] })
}

/** 거래처 저장에서 서버로 보내는 한 가지. 화면은 field와 보낸 값으로 칸을 찾음(removed는 지운 표기라 칸이 없음) */
export interface VendorSaveStep {
  field: 'name' | 'alias' | 'removed' | 'vat'
  value: string
  saved: boolean
}

/** 거래처가 일부만 저장됨. steps는 보낸 순서이고, 저장 안 된 첫 항목이 막힌 것(까닭은 cause) */
export class VendorPartialSaveError extends Error {
  readonly steps: VendorSaveStep[]

  constructor(steps: VendorSaveStep[], cause: unknown) {
    super('거래처가 일부만 저장되었습니다.', { cause })
    this.name = 'VendorPartialSaveError'
    this.steps = steps
  }
}

/**
 * 거래처 이름과 다른 표기를 함께 저장. 표기는 한 번에 바꾸는 API가 없어 추가·삭제를 하나씩 보냄.
 * 다른 거래처와 겹쳐 막히기 쉬운 표기 추가를 먼저 보내, 막히면 이름이 바뀌지 않게 함.
 * 지금 등록된 것과 견줘 달라진 것만 보내므로, 중간에 실패해도 다시 저장하면 남은 것만 저장함.
 */
async function updateVendor({ id, name, aliases, removedAliases, vatIncluded }: Extract<MasterUpdate, { type: 'vendors' }>) {
  const before = (await api.get<VendorView[]>('/master/vendors')).find((v) => v.id === id)
  const registered = before?.aliases ?? []
  const url = `/master/vendors/${id}`
  const steps: (Omit<VendorSaveStep, 'saved'> & { send: () => Promise<unknown> })[] = [
    ...aliases
      .filter((alias) => !registered.some((a) => a.alias === alias))
      .map((alias) => ({
        field: 'alias' as const,
        value: alias,
        send: () => api.post<VendorView>(`${url}/aliases`, { alias }),
      })),
    ...(before?.name === name
      ? []
      : [{
          field: 'name' as const,
          value: name,
          send: () => api.put<VendorView>(url, { name }),
        }]),
    ...registered
      .filter((a) => removedAliases.includes(a.alias))
      .map((a) => ({
        field: 'removed' as const,
        value: a.alias,
        send: () => api.delete<VendorView>(`/master/vendors/aliases/${a.id}`),
      })),
    ...(vatIncluded === undefined || vatIncluded === before?.vatIncluded
      ? []
      : [{
          field: 'vat' as const,
          value: String(vatIncluded),
          send: () => api.put<VendorView>(`${url}/vat-included`, { vatIncluded }),
        }]),
  ]
  for (const [at, step] of steps.entries()) {
    try {
      await step.send()
    } catch (e) {
      if (at === 0) throw e
      throw new VendorPartialSaveError(steps.map(({ field, value }, i) => ({ field, value, saved: i < at })), e)
    }
  }
}

export function useUpdateMasterMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (update: MasterUpdate): Promise<unknown> => {
      if (update.type === 'vendors') return updateVendor(update)
      const { type, id, ...body } = update
      return api.put<unknown>(`/master/${type}/${id}`, body)
    },
    // 거래처는 일부만 저장된 채 실패할 수 있어 실패해도 목록을 다시 받음
    onSettled: (_data, _error, update) => {
      invalidateMaster(client)
      // 거래처의 부가세 구분이 바뀌면 지난 서류·결산 금액도 새로 계산됨
      if (update.type === 'vendors' && update.vatIncluded !== undefined) invalidateAfterDocumentChange(client)
    },
  })
}

/** 기준 정보 한 줄 추가. 백엔드 POST /master/{type} */
export type MasterCreate =
  | { type: 'aliases'; aliasText: string; partKindId: number; fixedPartId: number | null; fixedVendorId: number | null }
  | ({
      type: 'parts'
      code: string
      name: string
      partKindId: number
      unit: string
      safetyStock: number
      lastPrice: number | null
      packaging: Packaging
      /** 부품을 만든 뒤 이어서 등록할 품번 */
      partNumbers: { partNo: string; vendorId: number | null }[]
    } & PartApplication)
  | { type: 'vehicles'; plateNo: string; vehicleTypeId: number; modelYear: number }
  | { type: 'vendors'; name: string }

export interface MasterCreated {
  id: number
  /** 부품은 추가됐지만 등록하지 못한 품번 */
  failedNumbers?: { partNo: string; error: unknown }[]
}

/** 부품을 추가하고 품번을 하나씩 등록. 품번이 막혀도 부품은 이미 저장됐으므로 실패로 보지 않고 못 넣은 품번을 돌려줌 */
async function createPart({ type, partNumbers, ...body }: Extract<MasterCreate, { type: 'parts' }>): Promise<MasterCreated> {
  const { id } = await api.post<{ id: number }>(`/master/${type}`, body)
  const failedNumbers: { partNo: string; error: unknown }[] = []
  for (const number of partNumbers) {
    try {
      await api.post<PartNumber>('/master/part-numbers', { partId: id, ...number })
    } catch (error) {
      failedNumbers.push({ partNo: number.partNo, error })
    }
  }
  return { id, failedNumbers }
}

export function useCreateMasterMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (create: MasterCreate): Promise<MasterCreated> => {
      if (create.type === 'parts') return createPart(create)
      const { type, ...body } = create
      return api.post<MasterCreated>(`/master/${type}`, body)
    },
    onSuccess: () => invalidateMaster(client),
  })
}

/** 부품군 추가. 추가한 부품군을 바로 고를 수 있게 목록을 다시 받은 뒤 끝남. 백엔드 POST /master/part-groups */
export function useCreatePartGroupMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { code: string; name: string }) => api.post<PartGroupView>('/master/part-groups', body),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.master('part-groups') }),
  })
}

/** 부품종류 추가. 추가한 종류를 바로 고를 수 있게 목록을 다시 받은 뒤 끝남. 백엔드 POST /master/part-kinds */
export function useCreatePartKindMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: PartKindCreate) => api.post<PartKindView>('/master/part-kinds', body),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.master('part-kinds') }),
  })
}

/** 차종 추가. 추가한 차종을 바로 고를 수 있게 차종 목록을 다시 받은 뒤 끝남. 백엔드 POST /master/vehicle-types */
export function useCreateVehicleTypeMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: VehicleTypeCreate) => api.post<VehicleTypeView>('/master/vehicle-types', body),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.master('vehicle-types') }),
  })
}

/** 차종 수정(이름·제조사·차급). 차량 목록에도 차종 이름이 나와 함께 다시 받음. 백엔드 PUT /master/vehicle-types/{id} */
export function useUpdateVehicleTypeMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: { id: number; name: string; maker: string | null; segment: string | null }) =>
      api.put<VehicleTypeView>(`/master/vehicle-types/${id}`, body),
    onSuccess: () => invalidateMaster(client),
  })
}

/** 차종 사용 중지·복구. 백엔드 PUT /master/vehicle-types/{id}/active */
export function useSetVehicleTypeActiveMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      api.put<VehicleTypeView>(`/master/vehicle-types/${id}/active`, { active }),
    onSuccess: () => invalidateMaster(client),
  })
}

/** 품번 등록(id 없음)·수정. 같은 품번(같은 거래처)이 있으면 409 PART_NO_EXISTS. 백엔드 POST·PUT /master/part-numbers */
export function useSavePartNumberMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: { id?: number; partId: number; partNo: string; vendorId: number | null }) =>
      id == null
        ? api.post<PartNumber>('/master/part-numbers', body)
        : api.put<PartNumber>(`/master/part-numbers/${id}`, body),
    onSuccess: () => invalidateMaster(client),
  })
}

/** 품번 삭제. 다른 기록이 가리키지 않아 사용 중지 없이 지움. 백엔드 DELETE /master/part-numbers/{id} */
export function useDeletePartNumberMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.delete<void>(`/master/part-numbers/${id}`),
    onSuccess: () => invalidateMaster(client),
  })
}

/** 표기 묶기 규칙 추가(id 없음)·수정. sortOrder가 null이면 추가는 맨 뒤, 수정은 그대로. 백엔드 POST·PUT /master/synonyms */
export function useSaveSynonymMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: Omit<Synonym, 'id' | 'sortOrder'> & { id?: number; sortOrder: number | null }) =>
      id == null ? api.post<Synonym>('/master/synonyms', body) : api.put<Synonym>(`/master/synonyms/${id}`, body),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.master('synonyms') }),
  })
}

/** 표기 묶기 규칙 삭제. 백엔드 DELETE /master/synonyms/{id} */
export function useDeleteSynonymMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.delete<void>(`/master/synonyms/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.master('synonyms') }),
  })
}

/** GET /audit가 한 번에 주는 줄 수(서버 고정). 문서 이력까지 합친 수 */
export const AUDIT_LOG_LIMIT = 200

/** 모든 대상의 최근 수정이력, 최근 것부터. 백엔드 GET /audit */
export const useAuditLogsQuery = () =>
  useQuery({ queryKey: keys.auditLogs, queryFn: () => api.get<AuditLogView[]>('/audit'), staleTime: 0 })

/** 서버 상태 점검(서버 관리자만). 백엔드 GET /system/health */
export const useHealthQuery = () =>
  useQuery({ queryKey: keys.health, queryFn: () => api.get<HealthView>('/system/health'), staleTime: 0 })

/** 다음 표준코드(예: BRK-D1 → BRK-D1-007). 앞부분을 다 고르기 전에는 받지 않고, 창을 열 때마다 새로 받음. 백엔드 GET /master/parts/next-code */
export const useNextPartCodeQuery = (prefix: string | null) =>
  useQuery({
    enabled: prefix != null,
    queryKey: [...keys.master('next-code'), prefix],
    queryFn: () => api.get<{ code: string }>(`/master/parts/next-code?prefix=${encodeURIComponent(prefix!)}`).then((r) => r.code),
    staleTime: 0,
    gcTime: 0,
  })

export function useRefreshNextPartCode() {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: keys.master('next-code') })
}

/**
 * 삭제(사용 중지)·복구. 예전 문서가 가리킬 수 있어 지우지 않고 사용 안 함으로 둠.
 * 백엔드 PUT /master/{type}/{id}/active
 */
export function useSetMasterActiveMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ type, id, active, reason }: { type: MasterCsvType; id: number; active: boolean; reason?: string }) =>
      api.put<unknown>(`/master/${type}/${id}/active`, { active, reason: reason?.trim() || null }),
    onSuccess: () => invalidateMaster(client),
  })
}

/* ---------- 기준 정보 파일 가져오기 ---------- */

/** 파일 첫 줄(열 이름). 백엔드 MasterCsvService.CsvType과 같음. 차량의 ‘차종’은 없어도 됨 */
export const MASTER_CSV_COLUMNS: Record<MasterCsvType, string[]> = {
  vehicles: ['차량번호', '차종코드', '차종', '연식', '사용'],
  vendors: ['거래처명', '표기', '사용'],
  parts: ['표준코드', '품명', '부품종류', '적용범위', '동력원', '적용차종', '연식시작', '연식끝', '단위', '안전재고', '기초재고', '초기단가', '사용'],
  aliases: ['별칭', '부품종류', '고정코드', '고정거래처', '사용'],
}

/** 지금 등록된 기준 정보를 같은 양식의 CSV로 내려받음(가져오기 양식으로 씀) */
/**
 * 재고 현황 엑셀(백엔드 GET /stock/excel). 차량을 고르면 그 차량에 맞는 부품만.
 * 상태 탭·검색어는 서버가 받지 않아 전체 목록이 내려옴. 목업은 엑셀을 못 만들어 CSV로 줌.
 */
export const downloadStockExcel = (vehicleId?: number) =>
  download(`/stock/excel${vehicleId ? `?vehicleId=${vehicleId}` : ''}`, `재고현황_${toYmd(new Date())}.xlsx`)

/**
 * 결산 엑셀(백엔드 GET /report/settlement/excel, 7개 시트). 기간만 받음(차량 필터는 반영 안 됨).
 * 파일의 금액은 서류 그대로의 공급가(부가세 별도)이고, 요약 시트에 부가세와 총액을 따로 적음.
 */
export const downloadSettlementExcel = (from: string, to: string) =>
  download(`/report/settlement/excel?from=${from}&to=${to}`, `결산_${from}_${to}.xlsx`)

export const downloadMasterCsv = (type: MasterCsvType, label: string) =>
  download(`/master/csv/${type}`, `${label}_${toYmd(new Date())}.csv`)

/** 파일로 가져올 수 있는 것. 부품종류·차종은 서버에 파일 API가 없어 화면이 읽어 한 줄씩 추가함 */
export type MasterImportType = MasterCsvType | CodeImportType
export const isCodeImport = (type: MasterImportType): type is CodeImportType => type in CODE_COLUMNS

/** 지금 등록된 목록을 가져오기 양식으로 내려받음 */
export async function downloadImportTemplate(type: MasterImportType, label: string) {
  if (!isCodeImport(type)) return downloadMasterCsv(type, label)
  const rows =
    type === 'part-kinds'
      ? kindRows(await api.get<PartKindView[]>('/master/part-kinds'))
      : typeRows(await api.get<VehicleTypeView[]>('/master/vehicle-types'))
  saveCsv(`${label}_${toYmd(new Date())}.csv`, `\uFEFF${toCsv(CODE_COLUMNS[type], rows)}`)
}

const badFile = (code: string, message: string) => new ApiError(400, { code, message })

/** 부품종류·차종 파일 확인과 추가. 서버의 파일 가져오기와 같은 모양으로 돌려줌 */
async function importCodes(type: CodeImportType, file: File, apply: boolean, onProgress?: (done: number) => void): Promise<ImportResult> {
  const table = await readTable(file).catch(() => null)
  if (!table) throw badFile('FILE_READ', '파일을 읽지 못했습니다. 첫 시트에 내용이 있는 .xlsx나 CSV 파일인지 확인해 주세요.')
  const match = guessColumns(CODE_COLUMNS[type], table.columns)
  const missing = CODE_REQUIRED[type].filter((c) => match[c] < 0)
  if (missing.length) throw badFile('COLUMNS_MISSING', `열이 빠졌습니다: ${missing.join(', ')}`)
  const rows = toFixRows(table, match).map((r) => r.cells)

  // 그사이 다른 사람이 추가했을 수 있어 늘 새로 받아 견줌
  if (type === 'part-kinds') {
    const [kinds, groups] = await Promise.all([
      api.get<PartKindView[]>('/master/part-kinds'),
      api.get<PartGroupView[]>('/master/part-groups'),
    ])
    return addCodes(checkPartKinds(file.name, rows, kinds, groups), '/master/part-kinds', apply, onProgress)
  }
  const types = await api.get<VehicleTypeView[]>('/master/vehicle-types')
  return addCodes(checkVehicleTypes(file.name, rows, types), '/master/vehicle-types', apply, onProgress)
}

async function addCodes<Body>({ result, creates }: CodeCheck<Body>, path: string, apply: boolean, onProgress?: (done: number) => void) {
  if (!apply || result.errors > 0) return result
  for (const [done, { body }] of creates.entries()) {
    onProgress?.(done)
    try {
      await api.post(path, body)
    } catch (e) {
      const reason = e instanceof ApiError ? e.message : '서버에 연결하지 못했습니다.'
      throw new ApiError(e instanceof ApiError ? e.status : 0, {
        code: 'IMPORT_STOPPED',
        message: `${creates.length}건 중 ${done}건을 넣고 멈췄습니다. ${reason} 다시 ‘반영’을 누르면 남은 것만 넣습니다.`,
      })
    }
  }
  return { ...result, applied: true }
}

/**
 * 엑셀·CSV로 기준 정보 추가·변경. apply=false면 미리보기만(DB 그대로).
 * 반영은 오류 줄이 하나도 없을 때만 되고, 첫 열(차량번호·거래처명·표준코드·별칭)이 같으면 기존 항목을 고침.
 */
export const useMasterImportMutation = (type: MasterImportType) => {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ file, apply, onProgress }: { file: File; apply: boolean; onProgress?: (done: number) => void }) => {
      if (isCodeImport(type)) return importCodes(type, file, apply, onProgress)
      const form = new FormData()
      form.append('file', file)
      return api.post<ImportResult>(`/master/csv/${type}${apply ? '' : '/preview'}`, form)
    },
    // 부품종류·차종은 넣다가 멈춰도 그때까지 넣은 것이 남으므로 실패해도 다시 받음
    onSettled: (_result, _error, { apply }) => {
      if (!apply) return
      client.invalidateQueries({ queryKey: ['master'] })
      client.invalidateQueries({ queryKey: ['stocks'] })
    },
  })
}

/* ---------- 기존 기록 정리(엑셀 대장 → 별칭) ---------- */

const importKeys = {
  all: ['import'] as const,
  candidates: (status: CandidateStatus) => ['import', 'candidates', status] as const,
}

const fileForm = (file: File, fields: Record<string, string | null> = {}) => {
  const form = new FormData()
  form.append('file', file)
  for (const [k, v] of Object.entries(fields)) if (v) form.append(k, v)
  return form
}

/** 1단계: 열 이름과 앞 몇 줄 미리보기 */
export const useImportPreviewMutation = () =>
  useMutation({ mutationFn: (file: File) => api.post<FilePreview>('/import/preview', fileForm(file)) })

/** 2단계: 고른 품명·품번 열로 후보 만들기 */
export function useCreateCandidatesMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ file, nameColumn, partNoColumn }: { file: File; nameColumn: string; partNoColumn: string | null }) =>
      api.post<CandidateCreateResult>('/import/candidates', fileForm(file, { nameColumn, partNoColumn })),
    onSuccess: () => client.invalidateQueries({ queryKey: importKeys.all }),
  })
}

/** 서버 관리자만 씀. 다른 사람 화면에서는 enabled=false로 부르지 않음 */
export const useCandidatesQuery = (status: CandidateStatus, enabled = true) =>
  useQuery({
    enabled,
    queryKey: importKeys.candidates(status),
    queryFn: () => api.get<CandidateGroup[]>(`/import/candidates?status=${status}`),
  })

/** AI 제안 한 번(요청당 몇 묶음). 화면이 remaining을 보고 이어서 부름 */
export function useSuggestCandidatesMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api.post<SuggestResult>('/import/candidates/suggest'),
    onSettled: () => client.invalidateQueries({ queryKey: importKeys.all }),
  })
}

/** 고른 표기를 부품종류의 별칭으로 등록 / 제외 / 제외 되돌리기 */
export function useCandidateActionMutation() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (action: { type: 'register'; ids: number[]; partKindId: number } | { type: 'exclude'; ids: number[]; reason: string | null } | { type: 'restore'; ids: number[] }) => {
      const { type, ...body } = action
      return api.post<{ count: number }>(`/import/candidates/${type}`, body)
    },
    onSuccess: (_result, action) => {
      client.invalidateQueries({ queryKey: importKeys.all })
      if (action.type === 'register') client.invalidateQueries({ queryKey: ['master'] })
    },
  })
}
