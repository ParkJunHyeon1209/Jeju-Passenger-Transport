import styled from '@emotion/styled'
import { create } from 'zustand'
import type { StatusTone } from '@/styles/theme'
import { Icon } from './Icon'

interface ToastItem {
  id: number
  message: string
  tone: StatusTone
}

interface ToastState {
  items: ToastItem[]
  push: (message: string, tone?: StatusTone) => void
  remove: (id: number) => void
}

let seq = 0

export const useToastStore = create<ToastState>((set) => ({
  items: [],
  push: (message, tone = 'success') => {
    const id = ++seq
    set((s) => ({ items: [...s.items, { id, message, tone }] }))
    setTimeout(() => set((s) => ({ items: s.items.filter((t) => t.id !== id) })), 3500)
  },
  remove: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
}))

/** 어디서든 호출: toast('저장했습니다') */
export const toast = (message: string, tone?: StatusTone) => useToastStore.getState().push(message, tone)

const Region = styled.div`
  position: fixed;
  left: 50%;
  bottom: 24px;
  z-index: 200;
  display: flex;
  flex-direction: column;
  gap: 8px;
  transform: translateX(-50%);
  width: min(420px, calc(100vw - 32px));
`

const Item = styled.div<{ $tone: StatusTone }>`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: #1f2933;
  color: #fff;
  ${({ theme }) => theme.typography.body}
  box-shadow: ${({ theme }) => theme.shadow.raised};

  svg {
    flex-shrink: 0;
    color: ${({ $tone }) => ($tone === 'danger' ? '#ff9c9c' : $tone === 'warning' ? '#ffd27a' : '#8fe3a4')};
  }
`

export function Toaster() {
  const items = useToastStore((s) => s.items)
  return (
    <Region role="status" aria-live="polite">
      {items.map((t) => (
        <Item key={t.id} $tone={t.tone}>
          <Icon name={t.tone === 'danger' || t.tone === 'warning' ? 'alertCircle' : 'checkCircle'} />
          {t.message}
        </Item>
      ))}
    </Region>
  )
}
