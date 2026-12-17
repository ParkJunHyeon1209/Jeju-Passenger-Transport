import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { downloadStockExcel, useStocksQuery, useVehiclesQuery } from '@/api/queries'
import { StockTable } from '@/components/domain/StockTable'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, PageHeader } from '@/components/ui/Card'
import { Input, Toolbar } from '@/components/ui/Field'
import { Dropdown } from '@/components/ui/Dropdown'
import { ErrorState, errorMessage, Loading } from '@/components/ui/States'
import { Tabs } from '@/components/ui/Tabs'
import { toast } from '@/components/ui/Toast'
import { POWERTRAIN_LABEL, type StockStatus } from '@/types/domain'

type Filter = 'ALL' | 'LOW' | 'NEGATIVE' | 'SHORTAGE'
const FILTERS: Filter[] = ['ALL', 'LOW', 'NEGATIVE', 'SHORTAGE']
const ORDER: Record<StockStatus, number> = { NEGATIVE: 0, SHORTAGE: 1, NORMAL: 2 }

/** A-07 재고 현황. 현재고 = 기초 + 확정 입고 − 확정 출고 */
export function StockPage() {
  const [params, setParams] = useSearchParams()
  const filter = (FILTERS.includes(params.get('status') as Filter) ? params.get('status') : 'ALL') as Filter
  const [vehicle, setVehicle] = useState('')
  const [kind, setKind] = useState('')
  const [keyword, setKeyword] = useState('')
  const [exporting, setExporting] = useState(false)
  const navigate = useNavigate()
  const { data, isPending, error, refetch } = useStocksQuery(vehicle ? Number(vehicle) : undefined)
  const { data: vehicles } = useVehiclesQuery()

  const loaded = useMemo(() => data ?? [], [data])
  /** 부품종류 목록은 지금 내려온 품목(차량 필터 반영)에서 뽑음. 고른 종류가 목록에서 빠져도 그대로 남겨 둠 */
  const kinds = useMemo(() => {
    const set = new Set(loaded.map((p) => p.partKind).filter(Boolean))
    if (kind) set.add(kind)
    return [...set].sort((a, b) => a.localeCompare(b, 'ko'))
  }, [loaded, kind])
  /** 상태 탭 숫자도 부품종류에 맞춰 셈 */
  const all = useMemo(() => (kind ? loaded.filter((p) => p.partKind === kind) : loaded), [loaded, kind])
  const count = (s: StockStatus) => all.filter((p) => p.status === s).length

  const rows = useMemo(() => {
    const k = keyword.trim().toLowerCase()
    return all
      .filter((p) =>
        filter === 'ALL' ? true : filter === 'LOW' ? p.status !== 'NORMAL' : p.status === filter,
      )
      .filter((p) => !k || [p.partCode, p.partName, p.partKind].some((v) => v.toLowerCase().includes(k)))
      .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.partCode.localeCompare(b.partCode))
  }, [all, filter, keyword])

  /** 서버는 차량만 받음. 상태 탭·부품종류·검색어와 상관없이 (그 차량의) 전체 품목이 내려옴 */
  const exportExcel = async () => {
    setExporting(true)
    try {
      await downloadStockExcel(vehicle ? Number(vehicle) : undefined)
      const plate = vehicles?.find((v) => String(v.id) === vehicle)?.plateNo
      toast(plate ? `${plate}에 맞는 부품 재고를 내려받았습니다.` : '전체 부품 재고를 내려받았습니다.', 'success')
    } catch (e) {
      toast(errorMessage(e), 'danger')
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <PageHeader
        title="재고 현황"
        description="관리팀이 승인한 문서만 반영한 현재고입니다. 차량이나 부품종류를 고르면 거기에 맞는 부품만 보여 주고, 품목을 누르면 입출고 내역을 봅니다."
        actions={
          <Button icon="download" loading={exporting} onClick={exportExcel}>
            내보내기
          </Button>
        }
      />
      <Tabs
        label="재고 상태"
        value={filter}
        onChange={(v) => setParams(v === 'ALL' ? {} : { status: v })}
        items={[
          { value: 'ALL', label: '전체', count: all.length },
          { value: 'LOW', label: '부족·음수', count: count('NEGATIVE') + count('SHORTAGE'), alert: true },
          { value: 'NEGATIVE', label: '음수', count: count('NEGATIVE'), alert: true },
          { value: 'SHORTAGE', label: '부족', count: count('SHORTAGE') },
        ]}
      />
      <Card style={{ marginTop: 16 }}>
        <CardBody>
          <Toolbar>
            <div style={{ flex: 1 }}>
              <Input
                type="search"
                placeholder="코드·품명·부품종류 검색"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                aria-label="부품 검색"
              />
            </div>
            <Dropdown
              value={kind}
              onChange={setKind}
              aria-label="부품종류"
              options={[{ value: '', label: '모든 부품종류' }, ...kinds.map((k) => ({ value: k, label: k }))]}
            />
            <Dropdown
              value={vehicle}
              onChange={setVehicle}
              aria-label="차량"
              options={[
                { value: '', label: '모든 차량' },
                ...(vehicles ?? []).map((v) => ({
                  value: String(v.id),
                  label: `${v.plateNo} · ${v.vehicleType} (${POWERTRAIN_LABEL[v.powertrain]}, ${v.modelYear})`,
                })),
              ]}
            />
          </Toolbar>
          {isPending ? (
            <Loading />
          ) : error ? (
            <ErrorState error={error} onRetry={refetch} />
          ) : (
            <StockTable rows={rows} caption="재고 현황" detailed onSelect={(s) => navigate(`/admin/stock/${s.partId}`)} />
          )}
        </CardBody>
      </Card>
    </>
  )
}
