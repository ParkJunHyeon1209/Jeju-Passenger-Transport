import styled from '@emotion/styled'
import type { ReactNode } from 'react'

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

const Tab = styled.button<{ $active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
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

/** 탭 옆 개수. $alert면 경고색(검토 대기, 부족·음수 재고). 다른 곳의 탭 모양 단추도 이걸 씀 */
export const TabCount = styled.span<{ $alert?: boolean }>`
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  ${({ theme }) => theme.typography.tag}
  line-height: 20px;
  text-align: center;
  background: ${({ theme, $alert }) => ($alert ? theme.status.danger.fg : theme.colors.border)};
  color: ${({ theme, $alert }) => ($alert ? '#fff' : theme.colors.textMuted)};
`

export interface TabItem<T extends string> {
  value: T
  label: ReactNode
  count?: number
  /** 개수를 경고색으로 표시 */
  alert?: boolean
}

interface TabsProps<T extends string> {
  items: TabItem<T>[]
  value: T
  onChange: (value: T) => void
  label: string
}

export function Tabs<T extends string>({ items, value, onChange, label }: TabsProps<T>) {
  return (
    <List role="tablist" aria-label={label}>
      {items.map((item) => (
        <Tab
          key={item.value}
          role="tab"
          aria-selected={item.value === value}
          $active={item.value === value}
          onClick={() => onChange(item.value)}
        >
          {item.label}
          {item.count !== undefined && <TabCount $alert={Boolean(item.alert && item.count > 0)}>{item.count}</TabCount>}
        </Tab>
      ))}
    </List>
  )
}
