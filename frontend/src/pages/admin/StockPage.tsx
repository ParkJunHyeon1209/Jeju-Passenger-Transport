import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useStocksQuery, useVehiclesQuery } from '@/api/queries'
import { StockTable } from '@/components/domain/StockTable'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, PageHeader } from '@/components/ui/Card'
import { Input, Select, Toolbar } from '@/components/ui/Field'
import { ErrorState, Loading } from '@/components/ui/States'
import { Tabs } from '@/components/ui/Tabs'
import { toast } from '@/components/ui/Toast'
import type { StockStatus } from '@/types/domain'

type Filter = 'ALL' | 'LOW' | 'NEGATIVE' | 'SHORTAGE'
const FILTERS: Filter[] = ['ALL', 'LOW', 'NEGATIVE', 'SHORTAGE']
const ORDER: Record<StockStatus, number> = { NEGATIVE: 0, SHORTAGE: 1, NORMAL: 2 }

/** A-07 재고 현황. 현재고 = 기초 + 확정 입고 − 확정 출고 */
export function StockPage() {
  const [params, setParams] = useSearchParams()
  const filter = (FILTERS.includes(params.get('status') as Filter) ? params.get('status') : 'ALL') as Filter
  const [vehicle, setVehicle] = useState('')
  const [keyword, setKeyword] = useState('')
  const { data, isPending, error, refetch } = useStocksQuery([], vehicle || undefined)
  const { data: vehicles } = useVehiclesQuery()

  const all = useMemo(() => data ?? [], [data])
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

  return (
    <>
      <PageHeader
        title="재고 현황"
        description="관리팀이 승인한 문서만 반영한 현재고입니다. 차량을 고르면 그 차량에 맞는 부품만 보여 줍니다."
        actions={
          <Button icon="download" onClick={() => toast('엑셀 내보내기는 시안에서 동작하지 않습니다.', 'info')}>
            엑셀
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
            <Select value={vehicle} onChange={(e) => setVehicle(e.target.value)} aria-label="차량">
              <option value="">모든 차량</option>
              {vehicles?.map((v) => (
                <option key={v.plateNo} value={v.plateNo}>
                  {v.plateNo} · {v.vehicleType} ({v.powertrain}, {v.modelYear})
                </option>
              ))}
            </Select>
          </Toolbar>
          {isPending ? (
            <Loading />
          ) : error ? (
            <ErrorState error={error} onRetry={refetch} />
          ) : (
            <StockTable rows={rows} caption="재고 현황" detailed />
          )}
        </CardBody>
      </Card>
    </>
  )
}
