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
import { ImportButton } from '@/components/domain/ImportButton'
import { StockImportDialog } from '@/components/domain/StockImportDialog'
import { StockTable } from '@/components/domain/StockTable'
import { Button, LinkButton } from '@/components/ui/Button'
import { Card, CardBody, PageHeader } from '@/components/ui/Card'
import { Input, Toolbar } from '@/components/ui/Field'
import { FilterChips, FilterGroup } from '@/components/ui/FilterChips'
import { EmptyState, ErrorState, Loading } from '@/components/ui/States'
import { Tabs, type TabItem } from '@/components/ui/Tabs'
import { toast } from '@/components/ui/Toast'
import { toYmd } from '@/lib/format'
import { saveCsv, stockCsv } from '@/lib/stock'
import { POWERTRAIN_LABEL, type StockItem, type StockStatus } from '@/types/domain'

/** 조회 기준(탭): 같은 재고를 무엇으로 묶어 볼지 */
type View = 'PART' | 'KIND' | 'VENDOR' | 'VEHICLE'
const VIEWS: View[] = ['PART', 'KIND', 'VENDOR', 'VEHICLE']
/** 상태 필터: 어느 조회 기준에서나 함께 걸림. LOW는 부족·음수 품목 */
type StatusFilter = 'ALL' | 'LOW'

const TABS: TabItem<View>[] = [
  { value: 'PART', label: '품목별' },
  { value: 'KIND', label: '부품종류별' },
  { value: 'VENDOR', label: '거래처별' },
  { value: 'VEHICLE', label: '차량별' },
]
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
  const view = (VIEWS.includes(params.get('view') as View) ? params.get('view') : 'PART') as View
  // ?view=LOW는 부족·음수가 탭이던 때의 주소
  const status: StatusFilter = params.get('status') === 'LOW' || params.get('view') === 'LOW' ? 'LOW' : 'ALL'
  const [keyword, setKeyword] = useState('')
  const [importing, setImporting] = useState(false)

  const base = useStocksQuery()
  const { data: vehicles } = useVehiclesQuery()
  const vendors = useVendorsQuery()
  const inDocs = useConfirmedInDocumentsQuery()

  const all = useMemo(() => base.data ?? [], [base.data])
  const low = useMemo(() => all.filter((p) => p.status !== 'NORMAL'), [all])
  /** 고른 상태의 품목 */
  const scoped = status === 'LOW' ? low : all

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
    const k = keyword.trim().toLowerCase()
    return scoped
      .filter((p) => !k || [p.partCode, p.partName, p.partKind].some((v) => v.toLowerCase().includes(k)))
      .sort(byStatus)
  }, [scoped, keyword])

  /**
   * 부품종류별·거래처별·차량별 탭의 왼쪽 묶음. 상태와 검색어로 거른 품목만 넣음.
   * 단, 차량번호·거래처 이름이 검색어와 맞는 묶음이 하나라도 있으면 그 묶음만, 고른 상태의 품목은 모두 보여줌.
   * 거래처는 품목이 없어도 0개로 보여줌(품목으로 검색하거나 부족·음수만 볼 때는 맞는 품목이 있는 거래처만)
   */
  const groups = useMemo<StockGroup[]>(() => {
    const q = squash(keyword)
    const search = (list: { name: string; sub?: string; ids: Set<number> }[]): StockGroup[] => {
      const named = q ? list.filter((g) => squash(g.name).includes(q)) : []
      const items = named.length > 0 ? [...scoped].sort(byStatus) : rows
      return (named.length > 0 ? named : list).map(({ ids, ...g }) => ({
        ...g,
        items: items.filter((p) => ids.has(p.partId)),
        keepEmpty: view === 'VENDOR' && status === 'ALL' && (!q || named.length > 0),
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
  }, [view, status, keyword, scoped, rows, vendorParts, vehicleFits.data, activeVehicles])

  /** 조회 기준과 상태는 함께 걸림. 하나를 바꿔도 다른 하나는 그대로. 기본값은 주소에 남기지 않음 */
  const setQuery = (next: { view?: View; status?: StatusFilter; group?: string }) => {
    const v = next.view ?? view
    const s = next.status ?? status
    // 고른 묶음(부품종류·거래처·차량)은 조회 기준을 바꾸면 뜻이 없어 지움
    const group = next.group ?? (next.view ? null : params.get('group'))
    setParams({ ...(v !== 'PART' && { view: v }), ...(s !== 'ALL' && { status: s }), ...(group && { group }) }, { replace: true })
  }

  const searchLabel = `${view === 'VEHICLE' ? '차량번호·' : view === 'VENDOR' ? '거래처·' : ''}코드·품명·부품종류 검색`

  /** 부품종류별·거래처별·차량별 탭에서 오른쪽에 보이는 묶음(왼쪽 목록과 같은 순서·기본값) */
  const shownGroup = useMemo(() => pickGroup(orderGroups(groups), params.get('group') ?? ''), [groups, params])

  /**
   * 내보내기: 지금 탭에서 보고 있는 품목만(상태·검색어 반영), 화면 순서 그대로 CSV로.
   * 서버 엑셀은 차량 조건만 받아서 탭·묶음별로는 화면에서 만듦
   */
  const exportStock = () => {
    const items = view === 'PART' ? rows : (shownGroup?.items ?? [])
    if (items.length === 0) {
      toast('내보낼 품목이 없습니다.', 'danger')
      return
    }
    const what =
      view === 'PART'
        ? status === 'LOW'
          ? '부족·음수'
          : '전체'
        : `${view === 'KIND' ? '부품종류' : view === 'VENDOR' ? '거래처' : '차량'}_${shownGroup!.name}${status === 'LOW' ? '_부족·음수' : ''}`
    const searched = keyword.trim() ? ' (검색 결과)' : ''
    const fileName = `재고현황_${what.replace(/[\\/:*?"<>|]/g, '-')}_${toYmd(new Date())}.csv`
    saveCsv(fileName, stockCsv(items))
    toast(`${what.replaceAll('_', ' ')}${searched} 재고 ${items.length}개를 내려받았습니다.`, 'success')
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
            <ImportButton label="재고 불러오기" onClick={() => setImporting(true)} disabled={!base.data} />
            <Button icon="download" onClick={exportStock} disabled={source.isPending}>
              내보내기
            </Button>
          </>
        }
      />
      <Tabs label="조회 기준" value={view} onChange={(v) => setQuery({ view: v })} items={TABS} />
      <Card style={{ marginTop: 16 }}>
        <CardBody>
          <Toolbar>
            <div style={{ flex: '1 1 240px', marginRight: 12 }}>
              <Input
                type="search"
                placeholder={searchLabel}
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                aria-label={searchLabel}
              />
            </div>
            <FilterGroup>
              <span aria-hidden="true">상태</span>
              <FilterChips
                aria-label="상태"
                value={status}
                onChange={(s) => setQuery({ status: s })}
                options={[
                  { value: 'ALL', label: '전체', count: base.data && all.length },
                  { value: 'LOW', label: '부족·음수', count: base.data && low.length, alert: true },
                ]}
              />
            </FilterGroup>
          </Toolbar>
          {source.isPending ? (
            <Loading />
          ) : source.error ? (
            <ErrorState error={source.error} onRetry={source.refetch} />
          ) : view === 'VENDOR' && vendorParts.size === 0 ? (
            <EmptyState>등록된 거래처가 없습니다.</EmptyState>
          ) : view !== 'PART' ? (
            <GroupedStockTable
              groups={groups}
              listLabel={view === 'KIND' ? '부품종류' : view === 'VENDOR' ? '거래처' : '차량'}
              showKind={view !== 'KIND'}
              pageKey={`${view}|${status}|${keyword}`}
              selected={params.get('group') ?? ''}
              onSelect={(g) => setQuery({ group: g })}
            />
          ) : (
            <StockTable rows={rows} caption="재고 현황" detailed expandable showGap={status === 'LOW'} pageKey={`${status}|${keyword}`} />
          )}
        </CardBody>
      </Card>
      {importing && <StockImportDialog stocks={all} onClose={() => setImporting(false)} />}
    </>
  )
}

