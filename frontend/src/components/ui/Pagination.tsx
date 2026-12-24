import styled from '@emotion/styled'
import { useRef, type ReactNode } from 'react'
import { usePagination, type Pagination as PaginationState } from '@/hooks/usePagination'
import { formatNumber } from '@/lib/format'
import { lastPageOf, PAGE_SIZE, pageButtons } from '@/lib/pagination'
import { Icon } from './Icon'

/** 쪽을 넘기면 목록 맨 위로 올리므로, 위에 붙어 있는 띠(열린 탭, 장부의 기간 바)에 가리지 않게 띄움 */
const Area = styled.div`
  min-width: 0;
  scroll-margin-top: calc(var(--books-bar-height, 0px) + ${({ theme }) => theme.layout.pageTabsHeight} + 28px);
`

const Bar = styled.nav`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin-top: 12px;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textBody};
  font-variant-numeric: tabular-nums;

  ul {
    display: flex;
    align-items: center;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
`

const PageButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 32px;
  height: 32px;
  padding: 0 6px;
  border: none;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: transparent;
  ${({ theme }) => theme.typography.label}
  color: ${({ theme }) => theme.colors.textBody};
  font-variant-numeric: tabular-nums;

  /* 휴대폰(장갑 낀 손): 7칸이 한 줄에 들어가는 만큼 키움 */
  @media (pointer: coarse) {
    min-width: 36px;
    height: 44px;
  }

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.surface};
  }

  &[aria-current='page'] {
    background: ${({ theme }) => theme.colors.primary};
    color: #fff;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.35;
  }
`

const Gap = styled.li`
  width: 24px;
  text-align: center;
  color: ${({ theme }) => theme.colors.textMuted};
`

interface PagedAreaProps {
  /** 0부터 */
  page: number
  total: number
  size?: number
  onChange: (page: number) => void
  /** 지금 쪽의 목록. 아래에 쪽 번호가 붙음 */
  children: ReactNode
}

/** 목록 + 쪽 번호. 한 쪽에 다 들어가면 쪽 번호는 안 보임. 서버에서 나눠 받는 목록은 이것을 바로 씀 */
export function PagedArea({ page, total, size = PAGE_SIZE, onChange, children }: PagedAreaProps) {
  const area = useRef<HTMLDivElement>(null)
  const last = lastPageOf(total, size)

  const go = (next: number) => {
    const el = area.current
    if (el) {
      // 안에서 따로 스크롤되는 표(입출고 대장, 미리보기 창)도 맨 위부터
      if (el.firstElementChild) el.firstElementChild.scrollTop = 0
      const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0
      if (el.getBoundingClientRect().top < margin) el.scrollIntoView({ block: 'start' })
    }
    onChange(next)
  }

  return (
    <Area ref={area}>
      {children}
      {last > 0 && (
        <Bar aria-label="페이지">
          <span aria-live="polite">
            {formatNumber(total)}건 중 {formatNumber(Math.min(page * size + 1, total))}–
            {formatNumber(Math.min((page + 1) * size, total))}
          </span>
          <ul>
            <li>
              <PageButton type="button" aria-label="이전 페이지" disabled={page <= 0} onClick={() => go(page - 1)}>
                <Icon name="chevronLeft" size={16} />
              </PageButton>
            </li>
            {pageButtons(page, last).map((p, i) =>
              p === null ? (
                <Gap key={`gap-${i}`} aria-hidden="true">
                  …
                </Gap>
              ) : (
                <li key={p}>
                  <PageButton
                    type="button"
                    aria-label={`${p + 1}페이지`}
                    aria-current={p === page ? 'page' : undefined}
                    onClick={() => p !== page && go(p)}
                  >
                    {p + 1}
                  </PageButton>
                </li>
              ),
            )}
            <li>
              <PageButton type="button" aria-label="다음 페이지" disabled={page >= last} onClick={() => go(page + 1)}>
                <Icon name="chevronRight" size={16} />
              </PageButton>
            </li>
          </ul>
        </Bar>
      )}
    </Area>
  )
}

interface PaginatedProps<T> {
  items: T[]
  /** 검색어·탭·정렬처럼 바뀌면 첫 쪽으로 돌아갈 조건 */
  resetKey?: string
  children: (pageItems: T[]) => ReactNode
}

/** 이미 다 받아 둔 목록을 화면에서 20개씩 나눠 보여 줌 */
export function Paginated<T>({ items, resetKey, children }: PaginatedProps<T>) {
  const paging = usePagination(items, resetKey)
  return <PaginatedView paging={paging}>{children(paging.items)}</PaginatedView>
}

/** 쪽을 밖에서도 옮겨야 할 때(예: 빠뜨린 칸이 있는 쪽으로) usePagination과 함께 씀 */
export function PaginatedView<T>({ paging, children }: { paging: PaginationState<T>; children: ReactNode }) {
  return (
    <PagedArea page={paging.page} total={paging.total} onChange={paging.setPage}>
      {children}
    </PagedArea>
  )
}
