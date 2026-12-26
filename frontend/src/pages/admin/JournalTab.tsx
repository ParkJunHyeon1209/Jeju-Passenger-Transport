import { css, Global } from '@emotion/react'
import styled from '@emotion/styled'
import { Fragment, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router'
import { useStocksQuery } from '@/api/queries'
import { Button } from '@/components/ui/Button'
import { Card, CardBody } from '@/components/ui/Card'
import { ItemName } from '@/components/ui/ItemName'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState, ErrorState, Loading } from '@/components/ui/States'
import { formatNumber } from '@/lib/format'
import {
  ALL_DAYS,
  formatJournalDate,
  formatShortDate,
  groupJournalEntries,
  type JournalDay,
  type JournalLine,
  type JournalVehicle,
  journalEntries,
  pickJournalDays,
  sourceTexts,
  sourceTitle,
} from '@/lib/journal'
import { shortPlate } from '@/lib/ledger'
import { thinScrollbar } from '@/styles/scrollbar'
import { POWERTRAIN_LABEL, type Vehicle } from '@/types/domain'

/* ---------- 화면 ---------- */

/** 왼쪽 날짜 목록, 오른쪽 그날 정비일지 한 장('전체'면 날마다 한 장씩 이어서) */
const Split = styled.div`
  display: grid;
  grid-template-columns: 168px minmax(0, 1fr);
  gap: 16px;
  align-items: start;

  ${({ theme }) => theme.breakpoints.belowAdmin} {
    grid-template-columns: minmax(0, 1fr);
  }
`

/** 표를 내려도 따라오게 기간 바(BooksPage StickyBar) 바로 아래에 붙임 */
const DayList = styled.ul`
  position: sticky;
  top: calc(var(--books-bar-height, 118px) + 14px + ${({ theme }) => theme.layout.pageTabsHeight});
  margin: 0;
  padding: 4px;
  list-style: none;
  max-height: calc(100vh - var(--books-bar-height, 118px) - 42px - ${({ theme }) => theme.layout.pageTabsHeight});
  overflow-y: auto;
  border: 1px solid ${({ theme }) => theme.status.neutral.border};
  box-shadow: ${({ theme }) => theme.shadow.card};
  border-radius: ${({ theme }) => theme.radius.md};
  background: #fff;
  ${thinScrollbar}

  ${({ theme }) => theme.breakpoints.belowAdmin} {
    position: static;
    max-height: 240px;
  }
`

const DayButton = styled.button<{ $active: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 8px 12px;
  border: none;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ $active, theme }) => ($active ? theme.colors.primarySoft : 'transparent')};
  ${({ theme }) => theme.typography.body}
  color: ${({ $active, theme }) => ($active ? theme.colors.primaryDark : theme.colors.text)};
  font-weight: ${({ $active }) => ($active ? 700 : 400)};
  text-align: left;

  &:hover {
    background: ${({ $active, theme }) => ($active ? theme.colors.primarySoft : theme.colors.surface)};
  }

  span {
    ${({ theme }) => theme.typography.tag}
    color: ${({ theme }) => theme.colors.text};
    white-space: nowrap;
  }
`

const Sheets = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
`

const Sheet = styled.article`
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 24px;
  border: 1px solid ${({ theme }) => theme.status.neutral.border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: #fff;
  box-shadow: ${({ theme }) => theme.shadow.card};
  color: ${({ theme }) => theme.colors.text};

  ${({ theme }) => theme.breakpoints.tablet} {
    padding: 16px;
  }
`

const SheetHead = styled.header`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;

  h2 {
    margin: 0;
    ${({ theme }) => theme.typography.sectionTitle}
  }

  nav {
    display: inline-flex;
    gap: 4px;
  }
`

/** 날짜·정비대수·근무자·휴무자 칸 */
const Info = styled.dl`
  display: grid;
  grid-template-columns: auto 1fr auto 1fr;
  margin: 0;
  border-top: 1px solid ${({ theme }) => theme.colors.borderStrong};
  border-left: 1px solid ${({ theme }) => theme.colors.border};
  ${({ theme }) => theme.typography.body}

  dt,
  dd {
    margin: 0;
    padding: 10px 12px;
    border-right: 1px solid ${({ theme }) => theme.colors.border};
    border-bottom: 1px solid ${({ theme }) => theme.colors.border};
  }

  dt {
    ${({ theme }) => theme.typography.label}
    font-weight: 700;
    background: ${({ theme }) => theme.colors.surface};
    white-space: nowrap;
  }

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: auto 1fr;
  }
`

/** 묶음 칸(차량번호 또는 날짜)·담당자·정비내역·수량·구입처·품번·문서번호. 첫 칸 너비만 다름 */
const cols = (first: number) => `${first}px 88px minmax(130px, 1.2fr) 52px minmax(96px, 1fr) minmax(96px, 1fr) 124px`
/** 좁을 때: 구입처·품번 칸을 빼고 정비내역 아래 작은 글자로 옮김 */
const narrowCols = (first: number) => `${first}px 76px minmax(0, 1fr) 48px 124px`
/** 아주 좁을 때: 담당자도 첫 칸 아래로 옮김 */
const TIGHT_COLS = '76px minmax(0, 1fr) 40px 116px'

/**
 * 정비내역 격자(div). 묶음(일자별은 차량, 차량별은 날짜) 하나 = .group 하나.
 * 묶음 안에서 첫 칸·담당자·문서번호 칸은 줄 수만큼 세로로 합쳐 가운데에 둠
 */
const Lines = styled.div<{ $first: number }>`
  container-type: inline-size;
  border-top: 1px solid ${({ theme }) => theme.colors.borderStrong};
  border-left: 1px solid ${({ theme }) => theme.colors.border};
  ${({ theme }) => theme.typography.bodySub}
  overflow-x: auto;
  ${thinScrollbar}

  .head,
  .group {
    display: grid;
    grid-template-columns: ${({ $first }) => cols($first)};
  }

  .name {
    grid-column: 3;
  }

  .qty {
    grid-column: 4;
  }

  .narrow-sub,
  .tight-sub {
    display: none;
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }

  /* 창이 아니라 이 표의 폭을 봄(나란히 보기 포함) */
  @container (max-width: 719px) {
    .head,
    .group {
      grid-template-columns: ${({ $first }) => narrowCols($first)};
    }

    .head > .wide-only,
    .group .wide-only[role='cell'] {
      display: none;
    }

    .narrow-sub {
      display: block;
    }
  }

  @container (max-width: 479px) {
    .head,
    .group {
      grid-template-columns: ${TIGHT_COLS};
    }

    .head > .roomy-only,
    .group .roomy-only[role='cell'] {
      display: none;
    }

    .head > div,
    .group [role='cell'] {
      padding: 8px 6px;
    }

    .name {
      grid-column: 2;
    }

    .qty {
      grid-column: 3;
    }

    .tight-sub {
      display: block;
    }
  }

  /* 줄(row)은 화면 낭독기용 묶음일 뿐, 칸은 묶음 격자에 바로 놓임 */
  .line {
    display: contents;
  }

  /* 묶음이 바뀌는 곳에 굵은 선(앞 묶음의 아래 선 위에 겹침) */
  .group {
    margin-top: -1px;
    border-top: 1px solid ${({ theme }) => theme.colors.borderStrong};
  }

  .head > div,
  .group [role='cell'] {
    display: flex;
    align-items: center;
    min-width: 0;
    padding: 8px 10px;
    border-right: 1px solid ${({ theme }) => theme.colors.border};
    border-bottom: 1px solid ${({ theme }) => theme.colors.border};
    word-break: keep-all;
  }

  .head > div {
    ${({ theme }) => theme.typography.tag}
    font-weight: 700;
    background: ${({ theme }) => theme.colors.surface};
  }

  /* 합친 칸·그 머리: 가운데 */
  .center {
    justify-content: center;
    text-align: center;
  }

  .num {
    justify-content: flex-end;
    font-variant-numeric: tabular-nums;
  }

  .plate {
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;

    b {
      ${({ theme }) => theme.typography.bodyStrong}
      font-weight: 700;
    }
  }

  /* 문서번호 칸: 서류가 여러 장이면 위아래로. 누르면 원본 서류 */
  .source {
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;

    a {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: ${({ theme }) => theme.colors.primary};
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }

  .code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  /* 재고 없음: '확인 필요' 글자와 같은 빨간색. 누르면 부품 입출고 내역 */
  .no-stock {
    color: ${({ theme }) => theme.count.alert.bg};
  }

  a.no-stock {
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .ellipsis {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`

const WEEK = ['일', '월', '화', '수', '목', '금', '토']

interface JournalTabProps {
  days: JournalDay[] | undefined
  isPending: boolean
  error: unknown
  /** 기간 안 승인 출고 문서 수 */
  outCount: number
  /** 조회 기간 첫날. 재고 없음에서 여는 입출고 내역의 시작일 */
  from: string
  periodLabel: string
  /** 고른 날(YYYY-MM-DD) 또는 '전체'(ALL_DAYS). 없거나 기록 없는 날이면 마지막 기록일 */
  value: string
  onChange: (day: string) => void
}

/** 장부 > 일자별 정비일지 */
export function JournalTab({ days, isPending, error, outCount, from, periodLabel, value, onChange }: JournalTabProps) {
  if (outCount === 0)
    return (
      <Card>
        <CardBody>
          <EmptyState>{periodLabel}에 승인된 출고가 없습니다.</EmptyState>
        </CardBody>
      </Card>
    )
  if (isPending) return <Loading label={`승인 출고 ${formatNumber(outCount)}건을 모으는 중…`} />
  if (error || !days) return <ErrorState error={error} />
  if (days.length === 0)
    return (
      <Card>
        <CardBody>
          <EmptyState>{periodLabel}에 승인된 출고가 없습니다.</EmptyState>
        </CardBody>
      </Card>
    )

  const all = value === ALL_DAYS
  const picked = pickJournalDays(days, value)
  const current = all ? undefined : picked[0]
  const at = current ? days.indexOf(current) : -1

  return (
    <Split>
      <DayList aria-label="정비일지 날짜">
        <li>
          <DayButton type="button" $active={all} aria-current={all ? 'true' : undefined} onClick={() => onChange(ALL_DAYS)}>
            전체<span>{days.length}일</span>
          </DayButton>
        </li>
        {days.map((d) => {
          const [y, m, dd] = d.day.split('-').map(Number)
          const week = WEEK[new Date(y, m - 1, dd).getDay()]
          return (
            <li key={d.day}>
              <DayButton
                type="button"
                $active={d === current}
                aria-current={d === current ? 'true' : undefined}
                onClick={() => onChange(d.day)}
              >
                {m}월 {dd}일 ({week})<span>{d.vehicles.length}대</span>
              </DayButton>
            </li>
          )
        })}
      </DayList>

      {all && (
        <Paginated items={journalEntries(picked)} resetKey={periodLabel}>
          {(entries) => (
            <Sheets>
              {groupJournalEntries(entries).map(({ day, vehicles }) => (
                <JournalSheet key={day.day} day={day} from={from} vehicles={vehicles} />
              ))}
            </Sheets>
          )}
        </Paginated>
      )}
      {current && (
        <JournalSheet
          day={current}
          from={from}
          nav={
            <nav aria-label="날짜 이동">
              <Button
                size="sm"
                variant="ghost"
                icon="chevronLeft"
                aria-label="이전 기록일"
                disabled={at <= 0}
                onClick={() => onChange(days[at - 1].day)}
              />
              <Button
                size="sm"
                variant="ghost"
                icon="chevronRight"
                aria-label="다음 기록일"
                disabled={at >= days.length - 1}
                onClick={() => onChange(days[at + 1].day)}
              />
            </nav>
          }
        />
      )}
    </Split>
  )
}

/** vehicles: '전체'에서 쪽을 나눠 이 쪽에 나올 줄만. 머리의 정비대수는 늘 그날 전체 */
function JournalSheet({
  day,
  from,
  vehicles = day.vehicles,
  nav,
}: {
  day: JournalDay
  from: string
  vehicles?: JournalVehicle[]
  nav?: ReactNode
}) {
  return (
    <Sheet aria-label={`${formatJournalDate(day.day)} 정비일지`}>
      <SheetHead>
        <h2>자동차 정비일지</h2>
        {nav}
      </SheetHead>

      <Info>
        <dt>일자</dt>
        <dd>{formatJournalDate(day.day)}</dd>
        <dt>정비대수</dt>
        <dd>{day.vehicles.length}대</dd>
        <dt>근무자</dt>
        <dd>{day.workers.join(', ') || '-'}</dd>
        <dt>휴무자</dt>
        <dd>{day.offs ? day.offs.join(', ') || '없음' : '-'}</dd>
      </Info>

      <Paginated items={journalEntries([{ ...day, vehicles }])} resetKey={day.day}>
        {(entries) => (
          <GroupedLines
            firstLabel="차량번호"
            firstWidth={76}
            from={from}
            pageLabel="일자별 정비일지"
            groups={groupJournalEntries(entries).flatMap((d) =>
              d.vehicles.map((v) => ({
                key: v.plateNo,
                first: <b>{shortPlate(v.plateNo)}</b>,
                firstTitle: `${v.plateNo}${v.vehicleLabel ? ` · ${v.vehicleLabel}` : ''}`,
                mechanics: v.mechanics,
                lines: v.lines,
                documents: v.documents,
              })),
            )}
          />
        )}
      </Paginated>
    </Sheet>
  )
}

/* ---------- 차량별 정비일지 ---------- */

interface VehicleJournalProps {
  /** 그 차량의 기록일(journalForVehicle) */
  days: JournalDay[] | undefined
  isPending: boolean
  error: unknown
  plateNo: string
  vehicle: Vehicle | undefined
  /** 조회 기간 첫날. 재고 없음에서 여는 입출고 내역의 시작일 */
  from: string
  periodLabel: string
}

/** 장부 > 차량별 정비일지: 고른 차량 한 대의 기간 기록(현장 "차량별 정비일지" 시트) */
export function VehicleJournalSheet({ days, isPending, error, plateNo, vehicle, from, periodLabel }: VehicleJournalProps) {
  if (isPending) return <Loading label="정비 기록을 모으는 중…" />
  if (error || !days) return <ErrorState error={error} />
  const lineCount = days.reduce((sum, d) => sum + d.vehicles.reduce((n, v) => n + v.lines.length, 0), 0)

  return (
    <Sheet aria-label={`${plateNo} 차량별 정비일지`}>
      <SheetHead>
        <h2>차량별 정비일지</h2>
      </SheetHead>

      <Info>
        <dt>차량번호</dt>
        <dd>{plateNo}</dd>
        <dt>차종</dt>
        <dd>{vehicle ? `${vehicle.vehicleType} · ${POWERTRAIN_LABEL[vehicle.powertrain]} · ${vehicle.modelYear}년식` : '-'}</dd>
        <dt>기간</dt>
        <dd>{periodLabel}</dd>
        <dt>정비 기록</dt>
        <dd>
          {days.length}일 · 부품 {formatNumber(lineCount)}줄
        </dd>
      </Info>

      {days.length === 0 ? (
        <EmptyState>
          {periodLabel}에 {plateNo}의 승인된 출고가 없습니다.
        </EmptyState>
      ) : (
        <Paginated items={journalEntries(days)} resetKey={`${plateNo}|${periodLabel}`}>
          {(entries) => (
            <GroupedLines
              firstLabel="날짜"
              firstWidth={112}
              from={from}
              pageLabel="차량별 정비일지"
              groups={groupJournalEntries(entries).map(({ day, vehicles }) => ({
                key: day.day,
                first: formatShortDate(day.day),
                mechanics: vehicles[0].mechanics,
                lines: vehicles.flatMap((x) => x.lines),
                documents: vehicles.flatMap((x) => x.documents),
              }))}
            />
          )}
        </Paginated>
      )}
    </Sheet>
  )
}

/* ---------- 묶음 격자(일자별·차량별 같이 씀) ---------- */

interface LineGroup {
  key: string
  first: ReactNode
  firstTitle?: string
  mechanics: string[]
  lines: JournalLine[]
  documents: { id: number; docNo: string }[]
}

interface GroupedLinesProps {
  firstLabel: string
  firstWidth: number
  groups: LineGroup[]
  from: string
  /** 입출고 내역에서 돌아올 화면 이름 */
  pageLabel: string
}

/** 구입처 글자. 재고 없음은 그 부품의 입출고 내역(기간 첫날부터 오늘까지)으로 가는 링크 */
function SourceText({ line, from, pageLabel }: { line: JournalLine; from: string; pageLabel: string }) {
  const { pathname, search } = useLocation()
  const { data: stocks } = useStocksQuery()
  const partId = stocks?.find((s) => s.partCode === line.partCode)?.partId
  return sourceTexts(line.sources).map((text, i) => (
    <Fragment key={text}>
      {i > 0 && ', '}
      {line.sources?.[i].kind !== 'NONE' ? (
        text
      ) : partId != null ? (
        <Link className="no-stock" to={`/admin/stock/${partId}?from=${from}`} state={{ from: `${pathname}${search}`, label: pageLabel }}>
          {text}
        </Link>
      ) : (
        <span className="no-stock">{text}</span>
      )}
    </Fragment>
  ))
}

function GroupedLines({ firstLabel, firstWidth, groups, from, pageLabel }: GroupedLinesProps) {
  return (
    <Lines $first={firstWidth} role="table" aria-label="정비내역 및 사용부품">
      <div className="row head" role="row">
        <div role="columnheader" className="center">
          {firstLabel}
        </div>
        <div role="columnheader" className="center roomy-only">
          담당자
        </div>
        <div role="columnheader" className="name">
          정비내역 및 사용부품
        </div>
        <div role="columnheader" className="num qty">
          수량
        </div>
        <div role="columnheader" className="wide-only">
          구입처
        </div>
        <div role="columnheader" className="wide-only">
          품번
        </div>
        <div role="columnheader" className="center" title="누르면 원본 서류가 열립니다">
          문서번호
        </div>
      </div>
      {groups.map((g) => {
        const lines = g.lines.length > 0 ? g.lines : [null]
        const merged = { gridRow: `1 / span ${lines.length}` }
        return (
          <div key={g.key} className="group" role="rowgroup">
            {lines.map((l, i) => (
              <div key={l?.key ?? 'empty'} className="line" role="row">
                {i === 0 && (
                  <>
                    <div role="cell" className="plate center" style={{ ...merged, gridColumn: 1 }} title={g.firstTitle}>
                      {g.first}
                      <small className="tight-sub">{g.mechanics.join(', ')}</small>
                    </div>
                    <div role="cell" className="center roomy-only" style={{ ...merged, gridColumn: 2 }}>
                      {g.mechanics.join(', ')}
                    </div>
                  </>
                )}
                <div role="cell" className="name" style={{ gridRow: i + 1 }}>
                  <div>
                    {l ? <ItemName name={l.name} /> : '품목 없음'}
                    {(l?.source || l?.partNo) && (
                      <small className="narrow-sub" title={sourceTitle(l.sources) || undefined}>
                        <SourceText line={l} from={from} pageLabel={pageLabel} />
                        {l.source && l.partNo && ' · '}
                        {l.partNo}
                      </small>
                    )}
                  </div>
                </div>
                <div role="cell" className="num qty" style={{ gridRow: i + 1 }}>
                  {l?.quantity != null ? formatNumber(l.quantity) : ''}
                </div>
                <div
                  role="cell"
                  className="wide-only"
                  style={{ gridRow: i + 1, gridColumn: 5 }}
                  title={sourceTitle(l?.sources) || undefined}
                >
                  <span className="ellipsis">{l && <SourceText line={l} from={from} pageLabel={pageLabel} />}</span>
                </div>
                <div
                  role="cell"
                  className="code wide-only"
                  style={{ gridRow: i + 1, gridColumn: 6 }}
                  title={l?.partCode ?? undefined}
                >
                  <span className="ellipsis">{l?.partNo}</span>
                </div>
                {i === 0 && (
                  <div role="cell" className="source" style={{ ...merged, gridColumn: '-2 / -1' }}>
                    {g.documents.map((d) => (
                      <Link key={d.id} to={`/admin/review/${d.id}`}>
                        {d.docNo}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      })}
    </Lines>
  )
}

/* ---------- 인쇄(A4 세로, 하루 한 장) ---------- */

const printOnly = css`
  @media screen {
    .journal-report {
      display: none;
    }
  }

  @media print {
    @page {
      size: A4;
      margin: 12mm 10mm;
    }

    body {
      background: #fff !important;
    }

    body > *:not(.journal-report) {
      display: none !important;
    }
  }
`

const Paper = styled.section`
  color: #111;
  font-size: 9pt;
  line-height: 1.4;
  break-after: page;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;

  &:last-of-type {
    break-after: auto;
  }

  header {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    margin-bottom: 8px;
  }

  h1 {
    margin: 0;
    font-size: 18pt;
    letter-spacing: 0.2em;
  }

  .sign {
    display: grid;
    grid-template-columns: 22px repeat(3, 60px);
    border: 1px solid #555;

    div {
      border-left: 1px solid #555;
      text-align: center;
    }

    .label {
      grid-row: span 2;
      border-left: none;
      writing-mode: vertical-rl;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
    }

    .role {
      border-bottom: 1px solid #555;
      padding: 2px 0;
      font-weight: 700;
    }

    .box {
      height: 40px;
    }
  }

  table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 6px;
  }

  th,
  td {
    padding: 3px 5px;
    border: 1px solid #777;
    text-align: left;
    vertical-align: top;
  }

  th {
    background: #eef1f5;
    font-weight: 700;
    white-space: nowrap;
  }

  td.num {
    text-align: right;
    white-space: nowrap;
  }

  td.merged {
    text-align: center;
    vertical-align: middle;
  }

  tr.first td {
    border-top: 1.5px solid #333;
  }
`

/** 화면에 펼친 날을 하루 한 장씩(현장 정비일지 양식) */
export function JournalReport({ days }: { days: JournalDay[] }) {
  return createPortal(
    <div className="journal-report">
      <Global styles={printOnly} />
      {days.map((day) => (
        <Paper key={day.day}>
          <header>
            <h1>자동차 정비일지</h1>
            <div className="sign">
              <div className="label">결재</div>
              <div className="role">담당</div>
              <div className="role">검토</div>
              <div className="role">승인</div>
              <div className="box" />
              <div className="box" />
              <div className="box" />
            </div>
          </header>
          <table>
            <tbody>
              <tr>
                <th>일자</th>
                <td>{formatJournalDate(day.day)}</td>
                <th>정비대수</th>
                <td>{day.vehicles.length}대</td>
              </tr>
              <tr>
                <th>근무자</th>
                <td>{day.workers.join(', ')}</td>
                <th>휴무자</th>
                <td>{day.offs?.join(', ') ?? ''}</td>
              </tr>
            </tbody>
          </table>
          <table>
            <thead>
              <tr>
                <th>차량번호</th>
                <th>담당자</th>
                <th>정비내역 및 사용부품</th>
                <th>수량</th>
                <th>구입처</th>
                <th>품번</th>
                <th>문서번호</th>
              </tr>
            </thead>
            <tbody>
              {day.vehicles.map((v) =>
                v.lines.map((l, i) => (
                  <tr key={l.key} className={i === 0 ? 'first' : undefined}>
                    {i === 0 && (
                      <>
                        <td className="merged" rowSpan={v.lines.length}>
                          {shortPlate(v.plateNo)}
                        </td>
                        <td className="merged" rowSpan={v.lines.length}>
                          {v.mechanics.join(', ')}
                        </td>
                      </>
                    )}
                    <td>{l.name}</td>
                    <td className="num">{l.quantity ?? ''}</td>
                    <td>{l.source}</td>
                    <td>{l.partNo}</td>
                    {i === 0 && (
                      <td className="merged" rowSpan={v.lines.length}>
                        {v.documents.map((d) => (
                          <div key={d.id}>{d.docNo}</div>
                        ))}
                      </td>
                    )}
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </Paper>
      ))}
    </div>,
    document.body,
  )
}

/** 차량별 정비일지 인쇄: 차량 한 대, 날짜마다 묶음(현장 "차량별 정비일지" 시트처럼) */
export function VehicleJournalReport({
  days,
  plateNo,
  vehicle,
  periodLabel,
}: {
  days: JournalDay[]
  plateNo: string
  vehicle: Vehicle | undefined
  periodLabel: string
}) {
  return createPortal(
    <div className="journal-report">
      <Global styles={printOnly} />
      <Paper>
        <header>
          <h1>차량별 정비일지</h1>
          <div className="sign">
            <div className="label">결재</div>
            <div className="role">담당</div>
            <div className="role">검토</div>
            <div className="role">승인</div>
            <div className="box" />
            <div className="box" />
            <div className="box" />
          </div>
        </header>
        <table>
          <tbody>
            <tr>
              <th>차량번호</th>
              <td>{plateNo}</td>
              <th>차종</th>
              <td>
                {vehicle ? `${vehicle.vehicleType} · ${POWERTRAIN_LABEL[vehicle.powertrain]} · ${vehicle.modelYear}년식` : ''}
              </td>
            </tr>
            <tr>
              <th>기간</th>
              <td>{periodLabel}</td>
              <th>정비 기록</th>
              <td>{days.length}일</td>
            </tr>
          </tbody>
        </table>
        <table>
          <thead>
            <tr>
              <th>날짜</th>
              <th>담당자</th>
              <th>정비내역 및 사용부품</th>
              <th>수량</th>
              <th>구입처</th>
              <th>품번</th>
              <th>문서번호</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => {
              const lines = day.vehicles.flatMap((v) => v.lines)
              const mechanics = [...new Set(day.vehicles.flatMap((v) => v.mechanics))]
              const documents = day.vehicles.flatMap((v) => v.documents)
              return lines.map((l, i) => (
                <tr key={l.key} className={i === 0 ? 'first' : undefined}>
                  {i === 0 && (
                    <>
                      <td className="merged" rowSpan={lines.length}>
                        {formatShortDate(day.day)}
                      </td>
                      <td className="merged" rowSpan={lines.length}>
                        {mechanics.join(', ')}
                      </td>
                    </>
                  )}
                  <td>{l.name}</td>
                  <td className="num">{l.quantity ?? ''}</td>
                  <td>{l.source}</td>
                  <td>{l.partNo}</td>
                  {i === 0 && (
                    <td className="merged" rowSpan={lines.length}>
                      {documents.map((d) => (
                        <div key={d.id}>{d.docNo}</div>
                      ))}
                    </td>
                  )}
                </tr>
              ))
            })}
          </tbody>
        </table>
      </Paper>
    </div>,
    document.body,
  )
}
