import styled from '@emotion/styled'
import type { ReactNode } from 'react'
import { CountBadge } from '@/components/ui/CountBadge'

const List = styled.div`
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.colors.surface};
  border: 1px solid ${({ theme }) => theme.colors.border};
  max-width: 100%;
  overflow-x: auto;
`

const Tab = styled.button<{ $active: boolean; $touch: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: ${({ $touch }) => ($touch ? '48px' : '34px')};
  padding: 0 14px;
  border: none;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ $active }) => ($active ? '#fff' : 'transparent')};
  box-shadow: ${({ $active, theme }) => ($active ? theme.shadow.card : 'none')};
  color: ${({ theme, $active }) => ($active ? theme.colors.text : theme.colors.textBody)};
  ${({ theme }) => theme.typography.body}
  font-weight: ${({ $active }) => ($active ? 700 : 400)};
  white-space: nowrap;

  ${({ theme }) => theme.breakpoints.tablet} {
    padding: 0 10px;
  }
`

export interface TabItem<T extends string> {
  value: T
  label: ReactNode
  count?: number
  /** 개수를 경고색(빨강)으로 표시. 'warning'이면 덜 급한 주의색(노랑) */
  alert?: boolean | 'warning'
}

interface TabsProps<T extends string> {
  items: TabItem<T>[]
  value: T
  onChange: (value: T) => void
  label: string
  /** 정비원 휴대폰 화면: 장갑 낀 손으로 누르기 쉽게 높이 48px */
  touch?: boolean
}

export function Tabs<T extends string>({ items, value, onChange, label, touch = false }: TabsProps<T>) {
  return (
    <List role="tablist" aria-label={label}>
      {items.map((item) => (
        <Tab
          key={item.value}
          role="tab"
          aria-selected={item.value === value}
          $active={item.value === value}
          $touch={touch}
          onClick={() => onChange(item.value)}
        >
          {item.label}
          {item.count !== undefined && (
            <CountBadge count={item.count} variant={item.alert === 'warning' ? 'warning' : item.alert ? 'alert' : 'info'} active={item.value === value} />
          )}
        </Tab>
      ))}
    </List>
  )
}
