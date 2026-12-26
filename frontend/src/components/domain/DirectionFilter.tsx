import styled from '@emotion/styled'
import { FilterChips } from '@/components/ui/FilterChips'
import type { Direction } from '@/types/domain'

/** 입고·출고 색 점(표와 같은 색) */
const Dot = styled.span<{ $direction: Direction }>`
  width: 8px;
  height: 8px;
  border-radius: 2px;
  background: ${({ theme, $direction }) => ($direction === 'IN' ? theme.chart.inDot : theme.chart.outDot)};
`

interface DirectionFilterProps {
  value: Direction | 'ALL'
  onChange: (value: Direction | 'ALL') => void
}

/** 문서 구분 필터: 전체·입고·출고 */
export function DirectionFilter({ value, onChange }: DirectionFilterProps) {
  return (
    <FilterChips
      value={value}
      onChange={onChange}
      aria-label="구분"
      options={[
        { value: 'ALL', label: '전체' },
        { value: 'IN', label: '입고', mark: <Dot $direction="IN" /> },
        { value: 'OUT', label: '출고', mark: <Dot $direction="OUT" /> },
      ]}
    />
  )
}
