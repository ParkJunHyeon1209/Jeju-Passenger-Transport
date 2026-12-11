import styled from '@emotion/styled'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon, type IconName } from '@/components/ui/Icon'
import type { StatusTone } from '@/styles/theme'

const Wrap = styled(Link)`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 20px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: #fff;
  border: 1px solid ${({ theme }) => theme.colors.border};
  box-shadow: ${({ theme }) => theme.shadow.card};
  transition: border-color 0.15s;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

const Head = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 14px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.textSub};
`

const IconBox = styled.span<{ $tone: StatusTone }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: ${({ theme, $tone }) => theme.status[$tone].bg};
  color: ${({ theme, $tone }) => theme.status[$tone].fg};
`

const Value = styled.div`
  display: flex;
  align-items: baseline;
  gap: 4px;

  strong {
    font-size: 36px;
    font-weight: 800;
    letter-spacing: -0.02em;
    line-height: 1.1;
  }

  span {
    font-size: 15px;
    color: ${({ theme }) => theme.colors.textSub};
  }
`

const Sub = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.textSub};
  min-height: 24px;
`

interface StatCardProps {
  to: string
  label: string
  value: number
  unit: string
  icon: IconName
  tone: StatusTone
  sub?: ReactNode
}

export function StatCard({ to, label, value, unit, icon, tone, sub }: StatCardProps) {
  return (
    <Wrap to={to}>
      <Head>
        {label}
        <IconBox $tone={tone}>
          <Icon name={icon} size={20} />
        </IconBox>
      </Head>
      <Value>
        <strong>{value.toLocaleString('ko-KR')}</strong>
        <span>{unit}</span>
      </Value>
      {sub && <Sub>{sub}</Sub>}
    </Wrap>
  )
}
