import styled from '@emotion/styled'
import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { StockStatusBadge } from '@/components/ui/Badge'
import { Icon } from '@/components/ui/Icon'
import { ItemName } from '@/components/ui/ItemName'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState } from '@/components/ui/States'
import { ClickableRow, Table, TableWrap } from '@/components/ui/Table'
import { formatNumber } from '@/lib/format'
import { stockQuantityText } from '@/lib/units'
import type { StockItem } from '@/types/domain'
import { useAuthStore } from '@/stores/useAuthStore'
import { Move } from './Move'
import { MovementRows } from './MovementRows'
import { StockAdjustDialog } from './StockAdjustDialog'

/** 음수 현재고. 재고 현황에서는 '재고 없음'·'확인 필요'와 같은 선명한 빨강, 대시보드는 대시보드 상태 색 */
const Neg = styled.span<{ $vivid: boolean }>`
  color: ${({ theme, $vivid }) => ($vivid ? theme.count.alert.bg : theme.status.danger.fg)};
  font-weight: 700;
`

/** 입고·출고 열 머리. 입고·출고 표시와 같은 색 점 + 글자(DESIGN 입고·출고 표시) */
const MoveHead = styled.span<{ $in: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: ${({ theme }) => theme.colors.text};

  &::before {
    content: '';
    width: 8px;
    height: 8px;
    border-radius: 2px;
    background: ${({ theme, $in }) => ($in ? theme.chart.inDot : theme.chart.outDot)};
  }
`

/** 현재고 숫자 옆 수정 버튼(서버 관리자만). 차지하는 폭을 바꾸면 MovementRows의 Balance도 맞춤 */
const AdjustButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin: -4px -6px -4px 4px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: none;
  color: ${({ theme }) => theme.colors.textMuted};
  vertical-align: middle;
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.colors.primarySoft};
    color: ${({ theme }) => theme.colors.primary};
  }
`

type SortKey = 'confirmedIn' | 'confirmedOut' | 'onHand' | 'safetyStock'
type Sort = { key: SortKey; dir: 'desc' | 'asc' } | null

/** 열 제목 정렬 버튼. 처음 누르면 많은 순, 다시 누르면 적은 순, 한 번 더 누르면 원래 순서 */
const SortButton = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin: -4px -6px;
  padding: 4px 6px;
  border: none;
  border-radius: 4px;
  background: none;
  font: inherit;
  color: ${({ theme, $active }) => ($active ? theme.colors.text : 'inherit')};
  cursor: pointer;

  &:hover {
    background: ${({ theme }) => theme.colors.canvas};
  }

  svg {
    flex-shrink: 0;
    opacity: ${({ $active }) => ($active ? 1 : 0.35)};
  }
`

/**
 * growName: 표준품명 열이 남는 폭을 모두 가져가고, 나머지 열은 줄바꿈 없이 내용 폭만 씀.
 * 자동 표 배치에서는 남는 폭이 모든 열에 나뉘어 숫자 열까지 넓어지므로 이렇게 막음
 */
const StockGrid = styled(Table)`
  /* 좁은 화면: 품명이 여러 줄로 길어지지 않게 남는 폭을 모두 줌 */
  ${({ theme }) => theme.breakpoints.tablet} {
    th.name {
      width: 100%;
    }
  }

  &.grow-name {
    th:not(.name),
    td:not(.name) {
      white-space: nowrap;
    }

    th.name {
      width: 100%;
    }

    /* 현재고·안전재고·부족 수량은 예전 폭(72~89px) 수준으로 고정해 화면이 줄어도 좁아지지 않게 */
    th.num {
      min-width: 88px;

      ${({ theme }) => theme.breakpoints.tablet} {
        min-width: 72px;
      }
    }
  }
`

/** 펼치기 표시(줄 맨 앞) */
const Chevron = styled.td<{ $open: boolean }>`
  width: 28px;
  padding-right: 0 !important;
  color: ${({ theme }) => theme.colors.textMuted};

  svg {
    display: block;
    transition: transform 0.15s ease;
    transform: rotate(${({ $open }) => ($open ? 0 : -90)}deg);
  }

  @media (prefers-reduced-motion: reduce) {
    svg {
      transition: none;
    }
  }
`

/** 펼친 줄은 아래 상세와 한 덩어리로 보이게 밑줄만 없앰 */
const OpenRow = styled(ClickableRow)<{ $open: boolean }>`
  td {
    ${({ $open }) => $open && 'border-bottom-color: transparent;'}
  }

  .chevron {
    color: ${({ theme, $open }) => ($open ? theme.colors.primary : theme.colors.textMuted)};
  }
`

interface StockTableProps {
  rows: StockItem[]
  caption: string
  /** 입고·출고 열까지 보여 주고, 열 제목을 눌러 정렬(재고 현황 A-07). 서버 관리자는 현재고도 고칠 수 있음 */
  detailed?: boolean
  /** 부족 수량 열(안전재고 - 현재고) */
  showGap?: boolean
  /** 주면 줄을 눌러 고를 수 있음 */
  onSelect?: (row: StockItem) => void
  /** 줄을 눌러 그 아래에 최근 입출고를 하위 줄로 펼침(detailed에서만). onSelect보다 먼저 */
  expandable?: boolean
  /** 단위 열. 대시보드처럼 좁은 곳에서는 빼고, 오일류만 숫자 뒤에 단위를 붙임 */
  showUnit?: boolean
  /** 부품종류 열. 이미 종류로 묶인 곳(부품종류 탭)에서는 뺌 */
  showKind?: boolean
  /** 남는 가로 폭을 표준품명 열에만 줌(대시보드). 다른 열은 내용 폭 그대로라 숫자 열 너비가 화면 폭에 따라 늘지 않음 */
  growName?: boolean
  /** 바뀌면 첫 쪽으로 돌아갈 조건(탭·검색어·고른 묶음) */
  pageKey?: string
}

export function StockTable({
  rows,
  caption,
  detailed = false,
  showGap = false,
  onSelect,
  expandable = false,
  showUnit = true,
  showKind = true,
  growName = false,
  pageKey = '',
}: StockTableProps) {
  const [sort, setSort] = useState<Sort>(null)
  const [open, setOpen] = useState<Set<number>>(() => new Set())

  const [adjustingId, setAdjustingId] = useState<number | null>(null)
  const canAdjust = useAuthStore((s) => s.user?.role === 'SERVER_ADMIN') && detailed
  // 다시 불러온 재고가 창에 바로 보이도록 줄 전체가 아니라 id만 기억함
  const adjusting = rows.find((r) => r.partId === adjustingId)

  const sorted = useMemo(() => {
    if (!sort) return rows
    const sign = sort.dir === 'desc' ? -1 : 1
    return [...rows].sort((a, b) => sign * (a[sort.key] - b[sort.key]))
  }, [rows, sort])

  if (rows.length === 0) return <EmptyState>해당하는 품목이 없습니다.</EmptyState>

  const toggleSort = (key: SortKey) =>
    setSort((cur) => (cur?.key !== key ? { key, dir: 'desc' } : cur.dir === 'desc' ? { key, dir: 'asc' } : null))

  const toggleOpen = (id: number) =>
    setOpen((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  /** 숫자 열 제목. detailed면 눌러서 정렬 */
  const numHead = (key: SortKey, label: ReactNode) => {
    const active = sort?.key === key
    return (
      <th
        scope="col"
        className="num"
        aria-sort={active ? (sort.dir === 'desc' ? 'descending' : 'ascending') : undefined}
      >
        {detailed ? (
          <SortButton type="button" $active={active} onClick={() => toggleSort(key)}>
            {label}
            <Icon
              name="chevronDown"
              size={14}
              style={active && sort.dir === 'asc' ? { transform: 'rotate(180deg)' } : undefined}
            />
          </SortButton>
        ) : (
          label
        )}
      </th>
    )
  }

  const canExpand = expandable && detailed
  const quantity = (value: number, unit: string) => (showUnit ? formatNumber(value) : stockQuantityText(value, unit))
  /** 현재고 뒤에 오는 열 수: 안전재고·(부족 수량)·부품종류·(단위)·표준코드 */
  const trailing = 2 + (showKind ? 1 : 0) + (showGap ? 1 : 0) + (showUnit ? 1 : 0)

  return (
    <>
      <Paginated items={sorted} resetKey={`${pageKey}|${sort?.key}|${sort?.dir}`}>
        {(pageRows) => (
          <TableWrap>
            <StockGrid className={growName ? 'grow-name' : undefined}>
              <caption className="sr-only">{caption}</caption>
              <thead>
                <tr>
                  {canExpand && (
                    <th scope="col">
                      <span className="sr-only">펼치기</span>
                    </th>
                  )}
                  <th scope="col">상태</th>
                  {!detailed && <th scope="col" className="col-wide">표준코드</th>}
                  <th scope="col" className="name">
                    표준품명
                  </th>
                  {!detailed && showKind && <th scope="col" className="col-wide">부품종류</th>}
                  {detailed && (
                    <>
                      {numHead('confirmedIn', <MoveHead $in>입고</MoveHead>)}
                      {numHead('confirmedOut', <MoveHead $in={false}>출고</MoveHead>)}
                    </>
                  )}
                  {numHead('onHand', '현재고')}
                  {numHead('safetyStock', '안전재고')}
                  {showGap && (
                    <th scope="col" className="num">
                      부족 수량
                    </th>
                  )}
                  {detailed && showKind && <th scope="col" className="col-wide">부품종류</th>}
                  {showUnit && <th scope="col" className="col-wide">단위</th>}
                  {detailed && <th scope="col" className="col-wide">표준코드</th>}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((s) => {
                  const isOpen = canExpand && open.has(s.partId)
                  const activate = canExpand ? () => toggleOpen(s.partId) : onSelect ? () => onSelect(s) : undefined
                  const cells = (
                    <>
                      {canExpand && (
                        <Chevron className="chevron" $open={isOpen}>
                          <Icon name="chevronDown" size={16} />
                        </Chevron>
                      )}
                      <td>
                        <StockStatusBadge status={s.status} />
                      </td>
                      {!detailed && <td className="code col-wide">{s.partCode}</td>}
                      <td className="name">
                        <ItemName name={s.partName} />
                        <span className="narrow-sub">
                          {[s.partCode, showKind && s.partKind, showUnit && s.unit].filter(Boolean).join(' · ')}
                        </span>
                      </td>
                      {!detailed && showKind && <td className="muted col-wide">{s.partKind}</td>}
                      {detailed && (
                        <>
                          <td className="num">
                            <Move value={s.confirmedIn} isIn />
                          </td>
                          <td className="num">
                            <Move value={s.confirmedOut} isIn={false} />
                          </td>
                        </>
                      )}
                      <td className="num">
                        {s.onHand < 0 ? <Neg $vivid={detailed}>{quantity(s.onHand, s.unit)}</Neg> : <b>{quantity(s.onHand, s.unit)}</b>}
                        {canAdjust && (
                          <AdjustButton
                            type="button"
                            title="재고 수량 수정"
                            aria-label={`${s.partName} 재고 수량 수정`}
                            onClick={(e) => {
                              e.stopPropagation()
                              setAdjustingId(s.partId)
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                          >
                            <Icon name="edit" size={16} />
                          </AdjustButton>
                        )}
                      </td>
                      <td className="num muted">{quantity(s.safetyStock, s.unit)}</td>
                      {showGap && <td className="num">{quantity(Math.max(0, s.safetyStock - s.onHand), s.unit)}</td>}
                      {detailed && showKind && <td className="col-wide">{s.partKind}</td>}
                      {showUnit && <td className="muted col-wide">{s.unit}</td>}
                      {detailed && <td className="code col-wide">{s.partCode}</td>}
                    </>
                  )
                  if (!activate) return <tr key={s.partCode}>{cells}</tr>
                  return (
                    <Fragment key={s.partCode}>
                      <OpenRow
                        $open={isOpen}
                        tabIndex={0}
                        aria-expanded={canExpand ? isOpen : undefined}
                        aria-label={canExpand ? `${s.partName} 최근 입출고 ${isOpen ? '접기' : '펼치기'}` : `${s.partName} 입출고 내역 보기`}
                        onClick={activate}
                        onKeyDown={(e: React.KeyboardEvent) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            activate()
                          }
                        }}
                      >
                        {cells}
                      </OpenRow>
                      {isOpen && <MovementRows partId={s.partId} trailing={trailing} adjustable={canAdjust} />}
                    </Fragment>
                  )
                })}
              </tbody>
            </StockGrid>
          </TableWrap>
        )}
      </Paginated>
      {adjusting && <StockAdjustDialog stock={adjusting} onClose={() => setAdjustingId(null)} />}
    </>
  )
}
