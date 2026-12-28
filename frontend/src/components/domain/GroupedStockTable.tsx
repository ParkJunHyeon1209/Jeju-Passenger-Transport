import { ThemeProvider } from '@emotion/react'
import styled from '@emotion/styled'
import { useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { EmptyState } from '@/components/ui/States'
import { formatNumber } from '@/lib/format'
import { isLowStock } from '@/lib/stock'
import { thinScrollbar } from '@/styles/scrollbar'
import type { AppTheme } from '@/styles/theme'
import type { StockItem } from '@/types/domain'
import { StockTable } from './StockTable'

export const GroupLayout = styled.div`
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: 20px;
  align-items: start;

  ${({ theme }) => theme.breakpoints.stack} {
    grid-template-columns: minmax(0, 1fr);
  }
`

/** 목록 + 표가 놓인 폭을 재는 상자 */
const Area = styled.div`
  container: stock-area / inline-size;
`

/** 오른쪽 표가 놓인 폭을 재는 상자 */
const Detail = styled.section`
  min-width: 0;
  container: stock-detail / inline-size;
`

/**
 * 메뉴를 펼치거나 나란히 보기를 하면 창은 넓어도 표 자리는 좁아서, 창 폭(@media) 대신 놓인 폭으로 배치를 바꿈.
 * stack: 목록과 표를 위아래로 쌓음. tablet: 표의 부품종류·단위·표준코드 열을 품명 아래로 옮김
 */
const withAreaBreakpoints =
  (showKind: boolean) =>
  (theme: AppTheme): AppTheme => ({
    ...theme,
    breakpoints: {
      ...theme.breakpoints,
      stack: '@container stock-area (max-width: 819px)',
      tablet: `@container stock-detail (max-width: ${showKind ? 899 : 799}px)`,
    } as unknown as AppTheme['breakpoints'],
  })

/** 왼쪽 묶음(부품종류·거래처) 목록. 장부 > 차량별 정비일지의 차량 목록과 같은 색. 길면 목록만 스크롤 */
export const KindList = styled.ul`
  margin: 0;
  padding: 4px;
  list-style: none;
  border: 1px solid ${({ theme }) => theme.status.neutral.border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: #fff;
  box-shadow: ${({ theme }) => theme.shadow.card};
  max-height: 640px;
  overflow-y: auto;

  ${({ theme }) => theme.breakpoints.stack} {
    max-height: 240px;
  }
`

/** 재고 현황 목록: 표를 내려도 열린 탭 띠 아래에 붙어 따라옴 */
const StickyKindList = styled(KindList)`
  position: sticky;
  top: calc(16px + ${({ theme }) => theme.layout.pageTabsHeight});
  z-index: 2;
  max-height: min(640px, calc(100vh - 32px - ${({ theme }) => theme.layout.pageTabsHeight}));
  ${thinScrollbar}

  /* 위아래로 쌓일 때: 표를 가리지 않게 따라오지 않음 */
  ${({ theme }) => theme.breakpoints.stack} {
    position: static;
    max-height: 240px;
  }
`

export const KindButton = styled.button<{ $active: boolean }>`
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 12px;
  border: none;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ $active, theme }) => ($active ? theme.colors.primarySoft : 'transparent')};
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};
  text-align: left;
  cursor: pointer;

  &:hover {
    background: ${({ $active, theme }) => ($active ? theme.colors.primarySoft : theme.colors.surface)};
  }

  .name {
    flex: 1;
    min-width: 0;
    word-break: keep-all;
    color: ${({ $active, theme }) => ($active ? theme.colors.primaryDark : theme.colors.text)};
    font-weight: 700;

    small {
      display: block;
      ${({ theme }) => theme.typography.caption}
      color: ${({ theme }) => theme.colors.textMuted};
      font-weight: 400;
    }
  }

  .count {
    ${({ theme }) => theme.typography.tag}
    color: ${({ theme }) => theme.colors.textMuted};
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
`

/** 음수·부족 개수 배지. 글자(음/부)와 함께 써서 색만으로 구분하지 않음 */
const Pill = styled.span<{ $tone: 'danger' | 'warning' }>`
  flex-shrink: 0;
  padding: 0 6px;
  border-radius: 999px;
  ${({ theme }) => theme.typography.tag}
  line-height: 20px;
  background: ${({ theme, $tone }) => theme.status[$tone].bg};
  color: ${({ theme, $tone }) => theme.status[$tone].fg};
  border: 1px solid ${({ theme, $tone }) => theme.status[$tone].border};
`

const Head = styled.div`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin-bottom: 12px;

  h3 {
    margin: 0;
    ${({ theme }) => theme.typography.cardTitle}
  }

  span {
    color: ${({ theme }) => theme.colors.textMuted};
    ${({ theme }) => theme.typography.bodySub}
  }
`

export interface StockGroup {
  /** 목록에 보이는 이름(부품종류·거래처). 고른 것을 가리키는 값으로도 씀 */
  name: string
  /** 이름 아래 작은 설명(차량의 차종·동력원·연식) */
  sub?: string
  /** 음수 > 부족 > 정상 순으로 정렬된 품목 */
  items: StockItem[]
  /** 품목이 없어도 목록에 0개로 보여줌(입고 내역이 없는 거래처) */
  keepEmpty?: boolean
}

interface GroupedStockTableProps {
  groups: StockGroup[]
  /** 왼쪽 목록 이름(접근성), 예: 부품종류, 거래처 */
  listLabel: string
  /** 고른 묶음. 비었거나 목록에 없으면 맨 위 묶음 */
  selected: string
  onSelect: (name: string) => void
  /** 오른쪽 표의 부품종류 열. 부품종류로 묶었으면 뺌 */
  showKind?: boolean
  /** 바뀌면 표를 첫 쪽으로 돌림(탭·검색어) */
  pageKey?: string
}

/**
 * 왼쪽 목록 순서: 음수가 있는 것 > 부족이 있는 것 > 나머지 > 품목 없는 것, 같으면 이름 순.
 * 품목 없는 묶음은 keepEmpty일 때만 보여줌
 */
export function orderGroups(groups: StockGroup[]) {
  return groups
    .filter((g) => g.items.length > 0 || g.keepEmpty)
    .map((g) => {
      const low = g.items.filter(isLowStock)
      return {
        ...g,
        negative: low.filter((i) => i.status === 'NEGATIVE').length,
        shortage: low.filter((i) => i.status === 'SHORTAGE').length,
      }
    })
    .sort(
      (a, b) =>
        Number(b.items.length > 0) - Number(a.items.length > 0) ||
        Number(b.negative > 0) - Number(a.negative > 0) ||
        Number(b.shortage > 0) - Number(a.shortage > 0) ||
        a.name.localeCompare(b.name, 'ko'),
    )
}

/** 지금 보이는 묶음: 고른 이름이 목록에 있으면 그것, 아니면 맨 위. 목록이 비면 undefined */
export function pickGroup<T extends StockGroup>(ordered: T[], selected: string): T | undefined {
  return ordered.find((g) => g.name === selected) ?? ordered[0]
}

/**
 * 재고 현황 부품종류별·거래처별·차량별 탭. 왼쪽에서 묶음을 고르면 오른쪽에 그 묶음의 부품이 나오고,
 * 부품 줄을 누르면 그 부품의 입출고 전체 내역(/admin/stock/:partId)으로 감.
 * 묶음 순서는 orderGroups 참고
 */
export function GroupedStockTable({ groups: input, listLabel, selected, onSelect, showKind = true, pageKey = '' }: GroupedStockTableProps) {
  const navigate = useNavigate()
  const location = useLocation()

  const groups = useMemo(() => orderGroups(input), [input])
  const areaTheme = useMemo(() => withAreaBreakpoints(showKind), [showKind])

  if (groups.length === 0) return <EmptyState>해당하는 품목이 없습니다.</EmptyState>

  const current = pickGroup(groups, selected)!

  return (
    <ThemeProvider theme={areaTheme}>
      <Area>
        <GroupLayout>
          <StickyKindList aria-label={listLabel}>
            {groups.map((g) => (
              <li key={g.name}>
                <KindButton
                  type="button"
                  $active={g === current}
                  aria-pressed={g === current}
                  onClick={() => onSelect(g.name)}
                >
                  <span className="name">
                    {g.name}
                    {g.sub && <small>{g.sub}</small>}
                  </span>
                  {g.negative > 0 && (
                    <Pill $tone="danger" title={`음수 ${g.negative}개`}>
                      음 {g.negative}
                    </Pill>
                  )}
                  {g.shortage > 0 && (
                    <Pill $tone="warning" title={`부족 ${g.shortage}개`}>
                      부 {g.shortage}
                    </Pill>
                  )}
                  <span className="count">{formatNumber(g.items.length)}개</span>
                </KindButton>
              </li>
            ))}
          </StickyKindList>
          <Detail aria-label={`${current.name} 부품`}>
            <Head>
              <h3>{current.name}</h3>
              <span>
                품목 {formatNumber(current.items.length)}개
                {current.negative > 0 && ` · 음수 ${current.negative}`}
                {current.shortage > 0 && ` · 부족 ${current.shortage}`}
                {current.items.length > 0 && ' · 부품을 누르면 입출고 전체 내역으로 이동합니다.'}
              </span>
            </Head>
            {current.items.length === 0 ? (
              <EmptyState>승인된 입고 부품이 없습니다.</EmptyState>
            ) : (
              <StockTable
                rows={current.items}
                caption={`${current.name} 부품`}
                detailed
                showKind={showKind}
                pageKey={`${pageKey}|${current.name}`}
                onSelect={(p) =>
                  navigate(`/admin/stock/${p.partId}`, { state: { from: location.pathname + location.search } })
                }
              />
            )}
          </Detail>
        </GroupLayout>
      </Area>
    </ThemeProvider>
  )
}
