import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  useConfirmedInDocumentsQuery,
  useDocumentDetailsQuery,
  useStocksQuery,
  useVehicleFitsQuery,
  useVehiclesQuery,
  useVendorsQuery,
} from '@/api/queries'
import { GroupedStockTable, orderGroups, pickGroup, type StockGroup } from '@/components/domain/GroupedStockTable'
import { StockImportDialog } from '@/components/domain/StockImportDialog'
import { StockTable } from '@/components/domain/StockTable'
import { Button, LinkButton } from '@/components/ui/Button'
import { Card, CardBody, PageHeader } from '@/components/ui/Card'
import { Input, Toolbar } from '@/components/ui/Field'
import { EmptyState, ErrorState, Loading } from '@/components/ui/States'
import { Tabs, type TabItem } from '@/components/ui/Tabs'
import { toast } from '@/components/ui/Toast'
import { toYmd } from '@/lib/format'
import { saveCsv, stockCsv } from '@/lib/stock'
import { useAuthStore } from '@/stores/useAuthStore'
import { POWERTRAIN_LABEL, type StockItem, type StockStatus } from '@/types/domain'

/** 보기 탭. LOW는 부족·음수 품목 */
type View = 'ALL' | 'KIND' | 'VENDOR' | 'VEHICLE' | 'LOW'
const VIEWS: View[] = ['ALL', 'KIND', 'VENDOR', 'VEHICLE', 'LOW']
const ORDER: Record<StockStatus, number> = { NEGATIVE: 0, SHORTAGE: 1, NORMAL: 2 }

/**
 * 모든 탭 공통 순서: 음수 > 부족 > 정상. 음수·부족 안에서는 안전재고보다 많이 모자란 것부터,
 * 정상은 표준코드 순
 */
const byStatus = (a: StockItem, b: StockItem) =>
  ORDER[a.status] - ORDER[b.status] ||
  (a.status === 'NORMAL' ? 0 : a.onHand - a.safetyStock - (b.onHand - b.safetyStock)) ||
  a.partCode.localeCompare(b.partCode)

/** 차량번호·거래처 이름 비교용. "12가 3456"처럼 띄어 써도 찾게 공백을 없앰 */
const squash = (v: string) => v.replace(/\s+/g, '').toLowerCase()

/** A-07 재고 현황. 현재고 = 기초 + 확정 입고 − 확정 출고 + 재고 조정 */
export function StockPage() {
  const [params, setParams] = useSearchParams()
  const view = (VIEWS.includes(params.get('view') as View) ? params.get('view') : 'ALL') as View
  const [keyword, setKeyword] = useState('')
  const [importing, setImporting] = useState(false)
  const canAdjust = useAuthStore((s) => s.user?.role === 'SERVER_ADMIN')

  const base = useStocksQuery()
  const { data: vehicles } = useVehiclesQuery()
  const vendors = useVendorsQuery()
  const inDocs = useConfirmedInDocumentsQuery()

  const all = useMemo(() => base.data ?? [], [base.data])
  const low = useMemo(() => all.filter((p) => p.status !== 'NORMAL'), [all])

  /** 차량별: 운행 중인 차량마다 맞는 부품. 차량별 탭을 열 때만 불러옴 */
  const activeVehicles = useMemo(() => (vehicles ?? []).filter((v) => v.active), [vehicles])
  const vehicleFits = useVehicleFitsQuery(view === 'VEHICLE' ? activeVehicles : [])

  /** 거래처별: 거래처마다 승인된 입고 문서에 나온 부품 id. 입고 내역이 없는 사용 중 거래처는 빈 집합. 문서 상세는 거래처별 탭을 열 때만 불러옴 */
  const vendorDocIds = useMemo(
    () => (view === 'VENDOR' ? (inDocs.data ?? []).filter((d) => d.vendorName).map((d) => d.id) : []),
    [view, inDocs.data],
  )
  const vendorDocs = useDocumentDetailsQuery(vendorDocIds)
  const vendorParts = useMemo(() => {
    const map = new Map<string, Set<number>>()
    for (const v of vendors.data ?? []) if (v.active) map.set(v.name, new Set())
    for (const d of vendorDocs.data ?? []) {
      const name = d.vendorName
      if (!name) continue
      const set = map.get(name) ?? new Set<number>()
      for (const i of d.items) if (!i.notPart && i.partId != null) set.add(i.partId)
      map.set(name, set)
    }
    return map
  }, [vendors.data, vendorDocs.data])

  const source =
    view === 'VEHICLE'
      ? {
          isPending: base.isPending || vehicleFits.isPending,
          error: base.error ?? vehicleFits.error,
          refetch: () => {
            base.refetch()
            vehicleFits.refetch()
          },
        }
      : view === 'VENDOR'
        ? {
            isPending: base.isPending || vendors.isPending || inDocs.isPending || vendorDocs.isPending,
            error: base.error ?? vendors.error ?? inDocs.error ?? vendorDocs.error,
            refetch: () => {
              base.refetch()
              vendors.refetch()
              inDocs.refetch()
            },
          }
        : base

  const rows = useMemo(() => {
    const scoped =
      view === 'LOW'
              ? low
              : all
    const k = keyword.trim().toLowerCase()
    return scoped
      .filter((p) => !k || [p.partCode, p.partName, p.partKind].some((v) => v.toLowerCase().includes(k)))
      .sort(byStatus)
  }, [view, all, low, keyword])

  /**
   * 부품종류·거래처별·차량별 탭의 왼쪽 묶음. 검색어로 거른 품목만 넣음.
   * 단, 차량번호·거래처 이름이 검색어와 맞는 묶음이 하나라도 있으면 그 묶음만, 품목은 모두 보여줌.
   * 거래처는 품목이 없어도 0개로 보여줌(품목으로 검색할 때는 맞는 품목이 있는 거래처만)
   */
  const groups = useMemo<StockGroup[]>(() => {
    const q = squash(keyword)
    const search = (list: { name: string; sub?: string; ids: Set<number> }[]): StockGroup[] => {
      const named = q ? list.filter((g) => squash(g.name).includes(q)) : []
      const items = named.length > 0 ? [...all].sort(byStatus) : rows
      return (named.length > 0 ? named : list).map(({ ids, ...g }) => ({
        ...g,
        items: items.filter((p) => ids.has(p.partId)),
        keepEmpty: view === 'VENDOR' && (!q || named.length > 0),
      }))
    }
    if (view === 'KIND') {
      const map = new Map<string, StockItem[]>()
      for (const r of rows) {
        const k = r.partKind || '(종류 없음)'
        map.set(k, [...(map.get(k) ?? []), r])
      }
      return [...map.entries()].map(([name, items]) => ({ name, items }))
    }
    if (view === 'VEHICLE') {
      const fits = vehicleFits.data
      if (!fits) return []
      return search(
        activeVehicles.map((v) => ({
          name: v.plateNo,
          sub: `${v.vehicleType} · ${POWERTRAIN_LABEL[v.powertrain]} · ${v.modelYear}`,
          ids: fits.get(v.id) ?? new Set<number>(),
        })),
      )
    }
    if (view === 'VENDOR') {
      return search([...vendorParts.entries()].map(([name, ids]) => ({ name, ids })))
    }
    return []
  }, [view, keyword, all, rows, vendorParts, vehicleFits.data, activeVehicles])

  const setView = (v: View) => setParams(v === 'ALL' ? {} : { view: v })

  const searchLabel = `${view === 'VEHICLE' ? '차량번호·' : view === 'VENDOR' ? '거래처·' : ''}코드·품명·부품종류 검색`

  /** 부족·음수는 전체 바로 오른쪽. 빨간 개수로 확인이 필요함을 알림 */
  const tabs: TabItem<View>[] = [
    { value: 'ALL', label: '전체', count: all.length },
    {
      value: 'LOW',
      label: '부족·음수',
      count: low.length,
      alert: true,
    },
    { value: 'KIND', label: '부품종류' },
    { value: 'VENDOR', label: '거래처별' },
    { value: 'VEHICLE', label: '차량별' },
  ]

  /** 부품종류·거래처별·차량별 탭에서 오른쪽에 보이는 묶음(왼쪽 목록과 같은 순서·기본값) */
  const shownGroup = useMemo(() => pickGroup(orderGroups(groups), params.get('group') ?? ''), [groups, params])

  /**
   * 내보내기: 지금 탭에서 보고 있는 품목만(검색어 반영), 화면 순서 그대로 CSV로.
   * 서버 엑셀은 차량 조건만 받아서 탭·묶음별로는 화면에서 만듦
   */
  const exportStock = () => {
    const isGroup = view === 'KIND' || view === 'VENDOR' || view === 'VEHICLE'
    const items = isGroup ? (shownGroup?.items ?? []) : rows
    if (items.length === 0) {
      toast('내보낼 품목이 없습니다.', 'danger')
      return
    }
    const what =
      view === 'ALL'
        ? '전체'
        : view === 'LOW'
          ? '부족·음수'
          : `${view === 'KIND' ? '부품종류' : view === 'VENDOR' ? '거래처' : '차량'}_${shownGroup!.name}`
    const searched = keyword.trim() ? ' (검색 결과)' : ''
    const fileName = `재고현황_${what.replace(/[\\/:*?"<>|]/g, '-')}_${toYmd(new Date())}.csv`
    saveCsv(fileName, stockCsv(items))
    toast(`${what.replace('_', ' ')}${searched} 재고 ${items.length}개를 내려받았습니다.`, 'success')
  }


  return (
    <>
      <PageHeader
        title="재고 현황"
        actions={
          <>
            <LinkButton icon="clock" to="/admin/stock/adjustments">
              수정 이력
            </LinkButton>
            {canAdjust && (
              <Button icon="file" onClick={() => setImporting(true)} disabled={!base.data}>
                재고 불러오기
              </Button>
            )}
            <Button icon="download" onClick={exportStock} disabled={source.isPending}>
              내보내기
            </Button>
          </>
        }
      />
      <Tabs label="재고 보기" value={view} onChange={setView} items={tabs} />
      <Card style={{ marginTop: 16 }}>
        <CardBody>
          <Toolbar>
            <div style={{ flex: 1 }}>
              <Input
                type="search"
                placeholder={searchLabel}
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                aria-label={searchLabel}
              />
            </div>
          </Toolbar>
          {source.isPending ? (
            <Loading />
          ) : source.error ? (
            <ErrorState error={source.error} onRetry={source.refetch} />
          ) : view === 'VENDOR' && vendorParts.size === 0 ? (
            <EmptyState>등록된 거래처가 없습니다.</EmptyState>
          ) : view === 'KIND' || view === 'VENDOR' || view === 'VEHICLE' ? (
            <GroupedStockTable
              groups={groups}
              listLabel={view === 'KIND' ? '부품종류' : view === 'VENDOR' ? '거래처' : '차량'}
              showKind={view !== 'KIND'}
              selected={params.get('group') ?? ''}
              onSelect={(g) => setParams({ view, group: g }, { replace: true })}
            />
          ) : (
            <StockTable rows={rows} caption="재고 현황" detailed expandable showGap={view === 'LOW'} />
          )}
        </CardBody>
      </Card>
      {importing && <StockImportDialog stocks={all} onClose={() => setImporting(false)} />}
    </>
  )
}

