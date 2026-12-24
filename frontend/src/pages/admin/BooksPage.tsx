import styled from '@emotion/styled'
import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router'
import {
  downloadSettlementExcel,
  useDocumentDetailsQuery,
  useMechanicClosingsQuery,
  useSettlementQuery,
  useVehiclesQuery,
} from '@/api/queries'
import { SettlementReport } from '@/components/domain/SettlementReport'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/Card'
import { Input } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { ItemName } from '@/components/ui/ItemName'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState, ErrorState, errorMessage, Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { Tabs } from '@/components/ui/Tabs'
import { toast } from '@/components/ui/Toast'
import { formatNumber, formatWon, toYmd } from '@/lib/format'
import { DOCUMENT_FILTER, DOCUMENT_KIND_LABEL, documentsCsv, filterDocuments } from '@/lib/documents'
import {
  ALL_DAYS,
  buildJournal,
  formatJournalDate,
  journalAllCsv,
  journalDayCsv,
  journalForVehicle,
  pickJournalDays,
  vehicleJournalCsv,
} from '@/lib/journal'
import { buildLedger, filterLedgerRows, LEDGER_FILTER, ledgerCsv } from '@/lib/ledger'
import { settlementCsv, settlementSummary } from '@/lib/settlement'
import { DocumentsReport, DocumentsTab } from '@/pages/admin/DocumentsTab'
import { JournalReport, JournalTab, VehicleJournalReport, VehicleJournalSheet } from '@/pages/admin/JournalTab'
import { LedgerReport, LedgerTab } from '@/pages/admin/LedgerTab'
import { POWERTRAIN_LABEL, type SettlementData, type Vehicle } from '@/types/domain'

/**
 * 기간 바 + 탭. 화면 위에 붙어 있어서, 긴 표를 내려도 기간·탭이 보임.
 * 아래 카드들과 같은 폭의 흰 카드로 만들어, 회색 탭 목록이 바탕과 구분되게 함
 */
const StickyBar = styled.div`
  position: sticky;
  top: ${({ theme }) => theme.layout.pageTabsHeight};
  z-index: 5;
  margin: 0 0 24px;
  padding: 12px 16px 16px;
  background: #fff;
  border: 1px solid ${({ theme }) => theme.status.neutral.border};
  border-radius: ${({ theme }) => theme.radius.md};
  display: flex;
  flex-direction: column;
  gap: 12px;

  /* 좁은 나란히 보기에서 탭을 옆으로 밀지 않고 아랫줄로 넘김 */
  [role='tablist'] {
    flex-wrap: wrap;
  }

  @media print {
    display: none;
  }
`

/**
 * 기간 바 높이를 --books-bar-height로 알려 줌. 바 아래에 붙는 날짜·차량 목록이 씀.
 * 좁은 폭에서는 안내·탭이 아랫줄로 넘어가 바가 높아지므로 고정값 대신 잼
 */
function measureBar(bar: HTMLDivElement | null) {
  const page = bar?.parentElement
  if (!bar || !page) return
  const observer = new ResizeObserver(() => page.style.setProperty('--books-bar-height', `${bar.offsetHeight}px`))
  observer.observe(bar)
  return () => observer.disconnect()
}

const PeriodRow = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
`

/**
 * 월 이동(또는 날짜 두 칸)과 전환 단추. '기간 직접 지정'을 켜고 꺼도 아래 내용이 밀리지 않게,
 * 월 단위일 때도 날짜 두 칸이 들어갈 폭을 잡아 두어 미승인 안내가 줄을 바꾸는 지점을 같게 함
 */
const PeriodControl = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: min(100%, 484px);
`

const MonthNav = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;

  strong {
    min-width: 120px;
    text-align: center;
    ${({ theme }) => theme.typography.sectionTitle}
    color: ${({ theme }) => theme.colors.text};
  }
`

const RangeInputs = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  /* 자리가 모자라면(메뉴를 펼친 좁은 화면) 전환 단추를 아랫줄로 넘기지 않고 날짜 칸을 줄임 */
  flex: 1 1 250px;
  min-width: 250px;
  max-width: 348px;
  color: ${({ theme }) => theme.colors.textMuted};

  /* 높이는 월 이동 단추(sm)와 같게. 다르면 켤 때 기간 바가 높아져 아래 내용이 밀림 */
  input {
    flex: 1 1 0;
    min-width: 0;
    height: 32px;
  }
`

/** 미승인 문서 안내: 기간 줄 오른쪽에 짧게(고정 바 높이를 늘리지 않게) */
const Warn = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  padding: 4px 10px;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.status.warning.bg};
  border: 1px solid ${({ theme }) => theme.status.warning.border};
  color: ${({ theme }) => theme.status.warning.fg};
  ${({ theme }) => theme.typography.bodySub}

  a {
    margin-left: 4px;
    font-weight: 700;
    text-decoration: underline;
  }
`

const Tiles = styled.div`
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
  margin-bottom: 16px;

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: repeat(2, 1fr);
  }
`

const Tile = styled.div`
  padding: 16px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: #fff;
  border: 1px solid ${({ theme }) => theme.colors.border};

  span {
    display: block;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
  }

  strong {
    display: block;
    margin-top: 4px;
    ${({ theme }) => theme.typography.pageTitle}
    color: ${({ theme }) => theme.colors.text};
  }

  /* 숫자가 아닌 글자 값(차종)은 한 단계 작게 */
  strong.text {
    ${({ theme }) => theme.typography.sectionTitle}
  }
`

/** 카드 두 장을 나란히. 표가 들어갈 폭이 모자라면 위아래로 쌓음 */
const Two = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 16px;

  > * {
    flex: 1 1 min(100%, 320px);
    min-width: 0;
  }

  > :first-of-type {
    flex: 1.6 1 min(100%, 520px);
  }
`

/** 차량별 탭: 왼쪽 차량 목록, 오른쪽 그 차량 기록 */
const Split = styled.div`
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  gap: 16px;
  align-items: start;

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: 200px minmax(0, 1fr);
  }

  ${({ theme }) => theme.breakpoints.belowAdmin} {
    grid-template-columns: minmax(0, 1fr);
  }
`

/** 표를 내려도 따라오게 기간 바(StickyBar) 바로 아래에 붙임 */
const VehicleList = styled.div`
  position: sticky;
  top: calc(var(--books-bar-height, 118px) + 14px + ${({ theme }) => theme.layout.pageTabsHeight});
  display: flex;
  flex-direction: column;
  border: 1px solid ${({ theme }) => theme.status.neutral.border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: #fff;
  box-shadow: ${({ theme }) => theme.shadow.card};
  max-height: calc(100vh - var(--books-bar-height, 118px) - 42px - ${({ theme }) => theme.layout.pageTabsHeight});
  overflow: hidden;

  .search {
    padding: 12px;
    border-bottom: 1px solid ${({ theme }) => theme.colors.border};
  }

  ul {
    margin: 0;
    padding: 4px;
    list-style: none;
    overflow-y: auto;
  }

  ${({ theme }) => theme.breakpoints.belowAdmin} {
    position: static;
    max-height: 320px;
  }
`

const VehicleButton = styled.button<{ $active: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 8px 12px;
  border: none;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ $active, theme }) => ($active ? theme.colors.primarySoft : 'transparent')};
  text-align: left;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};

  &:hover {
    background: ${({ $active, theme }) => ($active ? theme.colors.primarySoft : theme.colors.surface)};
  }

  b {
    color: ${({ $active, theme }) => ($active ? theme.colors.primaryDark : theme.colors.text)};
  }

  small {
    display: block;
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }

  .count {
    ${({ theme }) => theme.typography.tag}
    color: ${({ theme }) => theme.colors.textMuted};
    white-space: nowrap;
  }
`

const Stack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
`

const TABS = ['summary', 'ledger', 'daily', 'vehicle', 'documents'] as const
type Tab = (typeof TABS)[number]

const TAB_LABEL: Record<Tab, string> = {
  summary: '월 결산',
  ledger: '입출고 대장',
  daily: '일자별 정비일지',
  vehicle: '차량별 정비일지',
  documents: '증빙 문서',
}

/** 지금 탭에 보이는 내용 */
interface BookView {
  /** 내려받기·인쇄(PDF) 파일 이름. 확장자 없음 */
  name: string
  csv: () => string
  /** 내려받은 뒤 알림 */
  message: string
}

/** YYYY-MM */
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

function thisMonth() {
  return toYmd(new Date()).slice(0, 7)
}

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number)
  return toYmd(new Date(y, m - 1 + delta, 1)).slice(0, 7)
}

function monthRange(month: string) {
  const [y, m] = month.split('-').map(Number)
  return { from: `${month}-01`, to: toYmd(new Date(y, m, 0)) }
}

function monthLabel(month: string) {
  const [y, m] = month.split('-').map(Number)
  return `${y}년 ${m}월`
}

/** 주소 값 여러 개를 한 번에 바꿈(null이면 지움). 나머지 값은 그대로 */
const withParams = (values: Record<string, string | null>) => (prev: URLSearchParams) => {
  const next = new URLSearchParams(prev)
  for (const [key, value] of Object.entries(values)) {
    if (value) next.set(key, value)
    else next.delete(key)
  }
  return next
}

/**
 * A-11 장부(옛 결산·증빙). 현장 엑셀 장부(부품입출고 통합관리대장, 정비일지)를 탭으로 모음.
 * - 기간은 월 단위가 기본(?month=2026-11). '기간 직접 지정'을 켜면 ?from=&to=. 장부의 모든 화면이 같은 기간을 씀(adminMenu의 shared)
 * - 월 결산: 표준코드·거래처별 집계 / 차량별 정비일지: 차량 하나의 출고 기록(?vehicle=) / 증빙 문서: 승인 문서 목록
 * - 입출고 대장: 승인 입고 품목 한 줄씩, 출고를 선입선출로 붙임(lib/ledger). CSV·A4 가로 인쇄
 * - 정비일지 일자별: 하루 1장 양식(?day=, 전체는 ?day=all). 출고 품목을 차량별로, 구입처는 대장 선입선출 결과(lib/journal). CSV·A4 세로 인쇄(하루 한 장)
 * - '내보내기'(CSV)와 인쇄는 탭마다 화면에 보이는 내용만(고른 날·차량, 찾기·거르기). 대장의 열은 고른 보기와 상관없이 모두. 서버의 7시트 파일은 월 결산의 '전체 내보내기'
 * 결산 API는 차량을 받지 않아서, 차량별 부품은 그 차량 정비일지 상세를 모아 화면에서 더함.
 */
export function BooksPage() {
  const [params, setParams] = useSearchParams()
  const rawTab = params.get('tab')
  const tab: Tab = (TABS as readonly string[]).includes(rawTab ?? '') ? (rawTab as Tab) : 'summary'
  const plate = params.get('vehicle') ?? ''

  const rawFrom = params.get('from') ?? ''
  const rawTo = params.get('to') ?? ''
  const custom = DAY_RE.test(rawFrom) && DAY_RE.test(rawTo)
  const rawMonth = params.get('month') ?? ''
  const month = MONTH_RE.test(rawMonth) ? rawMonth : thisMonth()
  const { from, to } = custom ? { from: rawFrom, to: rawTo } : monthRange(month)
  const periodLabel = custom ? `${from} ~ ${to}` : monthLabel(month)

  const { data, isPending, error, refetch } = useSettlementQuery(from, to)
  const { data: vehicles } = useVehiclesQuery()
  const [exporting, setExporting] = useState(false)
  // 찾기·거르기 조건. 화면에 보이는 그대로 내려받으려고 탭이 아니라 여기서 들고 있음
  const [ledgerFilter, setLedgerFilter] = useState(LEDGER_FILTER)
  const [documentFilter, setDocumentFilter] = useState(DOCUMENT_FILTER)
  // 다른 탭으로 가면(탭·메뉴·뒤로 가기) 조건을 처음으로
  const [filterTab, setFilterTab] = useState(tab)
  if (filterTab !== tab) {
    setFilterTab(tab)
    setLedgerFilter(LEDGER_FILTER)
    setDocumentFilter(DOCUMENT_FILTER)
  }

  // 고른 날(day)은 일자별, 고른 차량(vehicle)은 차량별 탭에서만 의미가 있으므로 다른 탭으로 가면 주소에서 뺌
  const setTab = (v: Tab) =>
    setParams(
      withParams({
        tab: v === 'summary' ? null : v,
        day: v === 'daily' ? params.get('day') : null,
        vehicle: v === 'vehicle' ? params.get('vehicle') : null,
      }),
      { replace: true },
    )
  // 달을 바꾸면 고른 날은 그 달에 없으므로 뺌('전체'는 그대로)
  const setMonth = (m: string) =>
    setParams(withParams({ month: m === thisMonth() ? null : m, day: params.get('day') === ALL_DAYS ? ALL_DAYS : null }), { replace: true })
  const openCustom = () => setParams(withParams({ from, to }), { replace: true })
  const closeCustom = () =>
    // 직접 지정을 끄면 시작일이 든 달로 돌아감
    setParams(withParams({ from: null, to: null, month: from.slice(0, 7) === thisMonth() ? null : from.slice(0, 7) }), {
      replace: true,
    })
  const setRange = (nextFrom: string, nextTo: string) => {
    if (!DAY_RE.test(nextFrom) || !DAY_RE.test(nextTo)) return
    setParams(withParams({ from: nextFrom, to: nextTo }), { replace: true })
  }

  const vehicleDocs = useMemo(
    () => (plate ? (data?.documents ?? []).filter((d) => d.direction === 'OUT' && d.plateNo === plate) : []),
    [data, plate],
  )
  const vehicleRow = plate ? data?.vehicles.find((v) => v.plateNo === plate) : undefined
  const vehicleType = vehicles?.find((v) => v.plateNo === plate)?.vehicleType ?? vehicleRow?.vehicleLabel ?? null
  // 대장·정비일지 탭에서만 기간 안 승인 문서(입고·출고) 상세를 모아 선입선출로 계산(구입처를 알려면 차량별도 필요)
  const needsLedger = tab === 'ledger' || tab === 'daily' || (tab === 'vehicle' && !!plate)
  const ledger = useLedger(needsLedger ? data : undefined)
  const { data: closings } = useMechanicClosingsQuery()
  const journal = useMemo(
    () =>
      (tab === 'daily' || tab === 'vehicle') && data && ledger.details
        ? buildJournal(data, ledger.details, ledger.data, closings)
        : undefined,
    [tab, data, ledger.details, ledger.data, closings],
  )
  const vehicleJournal = useMemo(
    () => (tab === 'vehicle' && plate && journal ? journalForVehicle(journal, plate) : undefined),
    [tab, plate, journal],
  )
  const vehicleInfo = vehicles?.find((v) => v.plateNo === plate)
  const day = params.get('day') ?? ''

  /** 화면에서 만든 CSV(엑셀로 열림) 내려받기 */
  const saveCsv = ({ csv, name, message }: BookView) => {
    const url = URL.createObjectURL(new Blob([csv()], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${name}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast(message, 'success')
  }

  const journalDays = journal && pickJournalDays(journal, day)
  const ledgerRows = useMemo(() => filterLedgerRows(ledger.data?.rows ?? [], ledgerFilter), [ledger.data, ledgerFilter])
  const documentRows = useMemo(() => filterDocuments(data?.documents ?? [], documentFilter), [data, documentFilter])

  /** 탭마다 화면에 보이는 내용. 내려받기와 인쇄가 같이 씀. 보이는 내용이 없으면 undefined */
  const view = ((): BookView | undefined => {
    if (!data) return undefined
    const period = `${from}_${to}`
    /** 찾기·거르기로 일부만 담긴 파일을 이름으로 알 수 있게 함 */
    const found = (part: boolean) => (part ? '_찾은결과' : '')
    if (tab === 'summary')
      return {
        name: `월결산_${period}`,
        csv: () => settlementCsv(data, periodLabel),
        message: `${periodLabel} 월 결산을 내려받았습니다.`,
      }
    if (tab === 'ledger') {
      const result = ledger.data
      // 대장 줄이 없고 재고 조정만 있는 기간도 내려받을 수 있음
      if (!result || (ledgerRows.length === 0 && (result.rows.length > 0 || result.adjustments.length === 0))) return undefined
      return {
        name: `입출고대장_${period}${found(ledgerRows.length !== result.rows.length)}`,
        csv: () => ledgerCsv(result, ledgerFilter),
        message: `${periodLabel} 입출고 대장 ${formatNumber(ledgerRows.length)}건을 내려받았습니다.`,
      }
    }
    if (tab === 'daily') {
      if (!journalDays?.length) return undefined
      if (day === ALL_DAYS)
        return {
          name: `정비일지_${period}`,
          csv: () => journalAllCsv(journalDays),
          message: `${periodLabel} 정비일지 ${journalDays.length}일 치를 내려받았습니다.`,
        }
      const [journalDay] = journalDays
      return {
        name: `정비일지_${journalDay.day}`,
        csv: () => journalDayCsv(journalDay),
        message: `${formatJournalDate(journalDay.day)} 정비일지를 내려받았습니다.`,
      }
    }
    if (tab === 'vehicle')
      return vehicleJournal?.length
        ? {
            name: `차량별정비일지_${plate}_${period}`,
            csv: () => vehicleJournalCsv(vehicleJournal, plate, vehicleType ?? '-', periodLabel),
            message: `${plate} ${periodLabel} 정비일지를 내려받았습니다.`,
          }
        : undefined
    if (documentRows.length === 0) return undefined
    const kind = documentFilter.kind === 'ALL' ? '' : `_${DOCUMENT_KIND_LABEL[documentFilter.kind]}`
    return {
      name: `증빙문서${kind}_${period}${found(!!documentFilter.query.trim())}`,
      csv: () => documentsCsv(data.documents, documentFilter),
      message: `${periodLabel} 증빙 문서 ${formatNumber(documentRows.length)}건을 내려받았습니다.`,
    }
  })()

  /** 전체 내보내기: 서버가 만드는 7시트 엑셀(품목·사진 주소·수정이력 포함) */
  const exportWorkbook = async () => {
    setExporting(true)
    try {
      await downloadSettlementExcel(from, to)
      toast(`${periodLabel} 장부 전체를 내려받았습니다.`, 'success')
    } catch (e) {
      toast(errorMessage(e), 'danger')
    } finally {
      setExporting(false)
    }
  }

  /**
   * 인쇄: 화면에 보이는 내용을 인쇄 양식으로 그린 뒤 브라우저 인쇄 창을 엶 → 'PDF로 저장'.
   * 저장 파일 이름은 문서 제목을 따르므로 잠깐 바꿈
   */
  const [printing, setPrinting] = useState(false)
  const printName = view?.name
  useEffect(() => {
    if (!printing) return
    const title = document.title
    if (printName) document.title = printName
    // 결산서가 그려진 뒤(이 effect 다음 틱) 인쇄 창. print()는 창을 닫을 때까지 기다림
    const timer = window.setTimeout(() => {
      window.print()
      document.title = title
      setPrinting(false)
    }, 0)
    return () => {
      window.clearTimeout(timer)
      document.title = title
    }
  }, [printing, printName])

  return (
    <>
      <PageHeader
        title="장부"
        actions={
          <>
            {tab === 'summary' && (
              <Button
                icon="download"
                loading={exporting}
                title="고른 기간의 품목·사진 주소·수정 이력까지 모두 담은 엑셀(시트 7개)"
                onClick={exportWorkbook}
              >
                전체 내보내기
              </Button>
            )}
            <Button icon="download" disabled={!view} title="화면에 보이는 내용만 내려받습니다" onClick={() => view && saveCsv(view)}>
              내보내기
            </Button>
            <Button icon="printer" disabled={!view} onClick={() => setPrinting(true)}>
              인쇄
            </Button>
          </>
        }
      />

      <StickyBar ref={measureBar}>
        <PeriodRow>
          <PeriodControl>
            {custom ? (
              <RangeInputs>
                <Input
                  type="date"
                  aria-label="시작일"
                  value={from}
                  max={to}
                  onChange={(e) => setRange(e.target.value, to)}
                />
                ~
                <Input type="date" aria-label="종료일" value={to} min={from} onChange={(e) => setRange(from, e.target.value)} />
              </RangeInputs>
            ) : (
              <MonthNav>
                <Button
                  size="sm"
                  variant="ghost"
                  icon="chevronLeft"
                  aria-label="이전 달"
                  onClick={() => setMonth(shiftMonth(month, -1))}
                />
                <strong aria-live="polite">{monthLabel(month)}</strong>
                <Button
                  size="sm"
                  variant="ghost"
                  icon="chevronRight"
                  aria-label="다음 달"
                  disabled={month >= thisMonth()}
                  onClick={() => setMonth(shiftMonth(month, 1))}
                />
                {month !== thisMonth() && (
                  <Button size="sm" variant="ghost" onClick={() => setMonth(thisMonth())}>
                    이번 달
                  </Button>
                )}
              </MonthNav>
            )}
            <Button size="sm" variant="ghost" icon={custom ? 'x' : 'clock'} onClick={custom ? closeCustom : openCustom}>
              {custom ? '월 단위로 보기' : '기간 직접 지정'}
            </Button>
          </PeriodControl>
          {data && data.unapprovedCount > 0 && (
            <Warn role="status" title="승인 전 문서는 장부에 빠집니다.">
              <Icon name="alert" size={14} />
              미승인 {data.unapprovedCount}건은 장부에 빠져 있습니다.
              <Link to="/admin/review">검토하러 가기</Link>
            </Warn>
          )}
        </PeriodRow>

        <Tabs
          label="장부 보기"
          value={tab}
          onChange={setTab}
          items={TABS.map((t) => ({
            value: t,
            label: TAB_LABEL[t],
            count: t === 'documents' && data ? data.documents.length : undefined,
          }))}
        />
      </StickyBar>

      {isPending ? (
        <Loading />
      ) : error || !data ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : tab === 'summary' ? (
        <SummaryTab data={data} periodKey={`${from}|${to}`} />
      ) : tab === 'ledger' ? (
        <LedgerTab
          ledger={ledger.data}
          isPending={ledger.isPending}
          error={ledger.error}
          documentCount={data.documents.length}
          periodLabel={periodLabel}
          filter={ledgerFilter}
          onFilterChange={setLedgerFilter}
        />
      ) : tab === 'daily' ? (
        <JournalTab
          days={journal}
          isPending={ledger.isPending}
          error={ledger.error}
          outCount={data.documents.filter((d) => d.direction === 'OUT').length}
          periodLabel={periodLabel}
          value={day}
          onChange={(v) => setParams(withParams({ day: v }), { replace: true })}
        />
      ) : tab === 'vehicle' ? (
        <Split>
          <VehiclePicker
            vehicles={vehicles ?? []}
            data={data}
            value={plate}
            onChange={(v) => setParams(withParams({ vehicle: v }), { replace: true })}
          />
          {plate ? (
            <Stack>
              <Tiles style={{ marginBottom: 0 }}>
                <Tile>
                  <span>정비일지</span>
                  <strong>{formatNumber(vehicleDocs.length)}건</strong>
                </Tile>
                <Tile>
                  <span>출고 줄</span>
                  <strong>{formatNumber(vehicleRow?.lineCount ?? 0)}</strong>
                </Tile>
                <Tile>
                  <span>출고 수량</span>
                  <strong>{formatNumber(vehicleRow?.outQty ?? 0)}</strong>
                </Tile>
                <Tile>
                  <span>차종</span>
                  <strong className="text">{vehicleType ?? '-'}</strong>
                </Tile>
              </Tiles>
              <VehicleJournalSheet
                days={vehicleJournal}
                isPending={ledger.isPending || !vehicleJournal}
                error={ledger.error}
                plateNo={plate}
                vehicle={vehicleInfo}
                periodLabel={periodLabel}
              />
            </Stack>
          ) : (
            <Card>
              <CardBody>
                <EmptyState>목록에서 차량을 고르면 그 차량의 정비 기록이 나옵니다.</EmptyState>
              </CardBody>
            </Card>
          )}
        </Split>
      ) : (
        <DocumentsTab
          documents={data.documents}
          periodLabel={periodLabel}
          filter={documentFilter}
          onFilterChange={setDocumentFilter}
        />
      )}

      {printing && tab === 'ledger' && ledger.data && (
        <LedgerReport ledger={ledger.data} periodLabel={periodLabel} filter={ledgerFilter} />
      )}
      {printing && tab === 'daily' && journalDays && <JournalReport days={journalDays} />}
      {printing && tab === 'vehicle' && vehicleJournal && (
        <VehicleJournalReport days={vehicleJournal} plateNo={plate} vehicle={vehicleInfo} periodLabel={periodLabel} />
      )}
      {printing && data && tab === 'documents' && (
        <DocumentsReport documents={data.documents} periodLabel={periodLabel} filter={documentFilter} />
      )}
      {printing && data && tab === 'summary' && (
        <SettlementReport from={from} to={to} data={data} />
      )}
    </>
  )
}

/** 옛 주소 /admin/settlement → /admin/books. 옛 화면은 차량을 고르면 차량 결산이었으므로 차량 탭으로 */
export function SettlementRedirect() {
  const { search } = useLocation()
  const params = new URLSearchParams(search)
  if (params.get('vehicle') && !params.get('tab')) params.set('tab', 'vehicle')
  const query = params.toString()
  return <Navigate to={`/admin/books${query ? `?${query}` : ''}`} replace />
}

/* ---------- 월 결산 ---------- */

function SummaryTab({ data, periodKey }: { data: SettlementData; periodKey: string }) {
  const { inQty, outQty, hasAdjusted } = settlementSummary(data)
  return (
    <>
      <Tiles>
        <Tile>
          <span>승인 문서</span>
          <strong>{formatNumber(data.documents.length)}건</strong>
        </Tile>
        <Tile>
          <span>입고 수량</span>
          <strong>{formatNumber(inQty)}</strong>
        </Tile>
        <Tile>
          <span>출고 수량</span>
          <strong>{formatNumber(outQty)}</strong>
        </Tile>
        <Tile>
          <span>입고 금액</span>
          <strong>{formatWon(data.totalInAmount)}</strong>
        </Tile>
      </Tiles>

      <Two>
        <Card>
          <CardHeader title="표준코드별 입출고" />
          <CardBody>
            {data.rows.length === 0 ? (
              <EmptyState>기간 안에 승인된 문서가 없습니다.</EmptyState>
            ) : (
              <Paginated items={data.rows} resetKey={periodKey}>
                {(rows) => (
                  <TableWrap>
                    <Table>
                      <caption className="sr-only">표준코드별 입출고</caption>
                      <thead>
                        <tr>
                          <th scope="col">품명 / 표준코드</th>
                          <th scope="col" className="num">
                            시작
                          </th>
                          <th scope="col" className="num">
                            입고
                          </th>
                          <th scope="col" className="num">
                            출고
                          </th>
                          {hasAdjusted && (
                            <th scope="col" className="num">
                              조정
                            </th>
                          )}
                          <th scope="col" className="num">
                            끝
                          </th>
                          <th scope="col" className="num">
                            입고 금액
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.partCode}>
                            <td>
                              <ItemName name={r.partName} />
                              <div className="muted">{r.partCode}</div>
                            </td>
                            <td className="num muted">{formatNumber(r.startQty)}</td>
                            <td className="num">{formatNumber(r.inQty)}</td>
                            <td className="num">{formatNumber(r.outQty)}</td>
                            {hasAdjusted && <td className="num">{formatNumber(r.adjustedQty)}</td>}
                            <td className="num">
                              <b>{formatNumber(r.endQty)}</b>
                            </td>
                            <td className="num">{formatWon(r.inAmount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </TableWrap>
                )}
              </Paginated>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="거래처별 입고 금액" />
          <CardBody>
            {data.vendors.length === 0 ? (
              <EmptyState>입고 문서가 없습니다.</EmptyState>
            ) : (
              <Paginated items={data.vendors} resetKey={periodKey}>
                {(vendors) => (
                  <TableWrap>
                    <Table>
                      <caption className="sr-only">거래처별 입고 금액</caption>
                      <thead>
                        <tr>
                          <th scope="col">거래처</th>
                          <th scope="col" className="num">
                            문서
                          </th>
                          <th scope="col" className="num">
                            금액
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {vendors.map((v) => (
                          <tr key={v.vendor}>
                            <td>{v.vendor}</td>
                            <td className="num">{v.count}건</td>
                            <td className="num">{formatWon(v.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </TableWrap>
                )}
              </Paginated>
            )}
          </CardBody>
        </Card>
      </Two>
    </>
  )
}

/* ---------- 입출고 대장 데이터 ---------- */

/** 기간 안 승인 문서 상세(입고·출고)를 모아 대장으로. data가 없으면 부르지 않음 */
function useLedger(data: SettlementData | undefined) {
  const ids = useMemo(() => (data?.documents ?? []).map((d) => d.id), [data])
  const details = useDocumentDetailsQuery(ids)
  const ledger = useMemo(() => (data && (details.data || ids.length === 0) ? buildLedger(data, details.data ?? []) : undefined), [data, details.data, ids])
  return { data: ledger, details: details.data, isPending: ids.length > 0 && details.isPending, error: details.error }
}

/* ---------- 증빙 문서 목록(증빙 탭, 차량 탭이 같이 씀) ---------- */

/* ---------- 차량 고르기(차량 탭 왼쪽) ---------- */

/** 기간 안에 기록이 있는 차량을 위로. 사용 중지 차량은 기록이 있을 때만 */
function VehiclePicker({
  vehicles,
  data,
  value,
  onChange,
}: {
  vehicles: Vehicle[]
  data: SettlementData
  value: string
  onChange: (plate: string) => void
}) {
  const [query, setQuery] = useState('')
  const counts = useMemo(() => new Map(data.vehicles.map((v) => [v.plateNo, v.count])), [data])
  const list = useMemo(() => {
    const q = query.trim()
    return vehicles
      .filter((v) => v.active || counts.has(v.plateNo))
      .filter((v) => !q || v.plateNo.includes(q) || v.vehicleType.includes(q))
      .sort((a, b) => (counts.get(b.plateNo) ?? 0) - (counts.get(a.plateNo) ?? 0) || a.plateNo.localeCompare(b.plateNo, 'ko', { numeric: true }))
  }, [vehicles, counts, query])

  return (
    <VehicleList>
      <div className="search">
        <Input
          type="search"
          aria-label="차량 찾기"
          placeholder="차량번호·차종 찾기"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {list.length === 0 ? (
        <EmptyState>맞는 차량이 없습니다.</EmptyState>
      ) : (
        <ul aria-label="차량 목록">
          {list.map((v) => {
            const count = counts.get(v.plateNo) ?? 0
            return (
              <li key={v.id}>
                <VehicleButton
                  type="button"
                  $active={v.plateNo === value}
                  aria-current={v.plateNo === value ? 'true' : undefined}
                  onClick={() => onChange(v.plateNo)}
                >
                  <span>
                    <b>{v.plateNo}</b>
                    <small>
                      {v.vehicleType} · {POWERTRAIN_LABEL[v.powertrain]} · {v.modelYear}
                    </small>
                  </span>
                  <span className="count">{formatNumber(count)}건</span>
                </VehicleButton>
              </li>
            )
          })}
        </ul>
      )}
    </VehicleList>
  )
}
