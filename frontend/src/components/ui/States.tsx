import { keyframes } from '@emotion/react'
import styled from '@emotion/styled'
import type { ReactNode } from 'react'
import { ApiError } from '@/api/client'
import { Button } from './Button'
import { Icon, type IconName } from './Icon'

const spin = keyframes`
  to { transform: rotate(360deg); }
`

export const Spinner = styled.span<{ $size?: number }>`
  display: inline-block;
  width: ${({ $size = 20 }) => $size}px;
  height: ${({ $size = 20 }) => $size}px;
  border: 2px solid ${({ theme }) => theme.colors.border};
  border-top-color: ${({ theme }) => theme.colors.primary};
  border-radius: 50%;
  animation: ${spin} 0.8s linear infinite;
`

const Box = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 40px 16px;
  text-align: center;
  color: ${({ theme }) => theme.colors.textBody};
  ${({ theme }) => theme.typography.body}

  svg {
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

export function Loading({ label = '불러오는 중…' }: { label?: string }) {
  return (
    <Box role="status">
      <Spinner />
      {label}
    </Box>
  )
}

export function EmptyState({ icon = 'checkCircle', children }: { icon?: IconName; children: ReactNode }) {
  return (
    <Box>
      <Icon name={icon} size={28} />
      {children}
    </Box>
  )
}

export function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    const body = error.body as { message?: string } | undefined
    return body?.message ?? error.message
  }
  return '잠시 후 다시 시도해 주세요.'
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <Box role="alert">
      <Icon name="alertCircle" size={28} />
      불러오지 못했습니다. {errorMessage(error)}
      {onRetry && (
        <Button size="sm" icon="refresh" onClick={onRetry}>
          다시 시도
        </Button>
      )}
    </Box>
  )
}
