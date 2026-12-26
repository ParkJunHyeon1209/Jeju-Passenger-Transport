import styled from '@emotion/styled'
import type { ReactNode } from 'react'
import { CountBadge } from '@/components/ui/CountBadge'

const Group = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
`

const Chip = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 14px;
  border: 1px solid ${({ theme }) => theme.colors.borderStrong};
  border-radius: 999px;
  background: ${({ theme }) => theme.colors.background};
  color: ${({ theme }) => theme.colors.text};
  ${({ theme }) => theme.typography.bodyStrong}
  white-space: nowrap;

  &:hover {
    background: ${({ theme }) => theme.colors.surface};
  }

  &[aria-pressed='true'] {
    border-color: ${({ theme }) => theme.colors.primary};
    background: ${({ theme }) => theme.colors.primarySoft};
    color: ${({ theme }) => theme.colors.primaryDark};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }
`

/** 필터 이름(span)과 칩. 탭과 필터에 모두 ‘전체’가 있을 때 무엇을 고르는 칩인지 앞에 이름을 붙임 */
export const FilterGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;

  > span {
    flex-shrink: 0;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

export interface FilterChipOption<T extends string> {
  value: T
  label: string
  /** 글자 앞에 붙일 표시(예: 입고·출고 색 점) */
  mark?: ReactNode
  /** 글자 뒤 개수 */
  count?: number
  /** 개수를 경고색으로 표시(부족·음수처럼 처리할 것이 남은 수) */
  alert?: boolean
}

interface FilterChipsProps<T extends string> {
  value: T
  onChange: (value: T) => void
  options: FilterChipOption<T>[]
  'aria-label': string
}

/** 한 번에 하나만 고르는 짧은 필터. 선택지가 2~4개일 때 드롭다운 대신 씀 */
export function FilterChips<T extends string>({ value, onChange, options, ...rest }: FilterChipsProps<T>) {
  return (
    <Group role="group" aria-label={rest['aria-label']}>
      {options.map((option) => (
        <Chip key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
          {option.mark}
          {option.label}
          {option.count !== undefined && (
            <CountBadge count={option.count} variant={option.alert ? 'alert' : 'info'} active={value === option.value} />
          )}
        </Chip>
      ))}
    </Group>
  )
}
