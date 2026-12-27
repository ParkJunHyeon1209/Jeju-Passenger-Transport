import styled from '@emotion/styled'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { trackDialog } from '@/lib/dialogHistory'
import { Button, type ButtonVariant } from './Button'

const Backdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.45);
`

const Panel = styled.div<{ $wide: boolean }>`
  width: 100%;
  max-width: ${({ $wide }) => ($wide ? '880px' : '440px')};
  max-height: calc(100vh - 40px);
  overflow: auto;
  background: #fff;
  border-radius: ${({ theme }) => theme.radius.lg};
  box-shadow: ${({ theme }) => theme.shadow.raised};
`

const Title = styled.h2`
  margin: 0;
  padding: 20px 24px 0;
  ${({ theme }) => theme.typography.sectionTitle}
`

const Body = styled.div`
  padding: 12px 24px 4px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};
`

const Footer = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 16px 24px 20px;
`

/**
 * 모달이 떠 있는 동안 뒤 화면(body)이 스크롤되지 않게 막음.
 * 창이 겹쳐 열릴 수 있어 열린 개수를 세고, 마지막 창이 닫힐 때 원래대로 돌림.
 * 스크롤바가 사라지며 화면이 옆으로 밀리지 않게 그 너비만큼 오른쪽 여백을 채움.
 * 관리팀 화면은 스크롤바 자리를 늘 비워 두므로(scrollbar-gutter) 채우지 않음.
 */
let lockCount = 0
let saved: { overflow: string; paddingRight: string } | null = null

function lockBodyScroll() {
  const { body } = document
  if (lockCount++ === 0) {
    saved = { overflow: body.style.overflow, paddingRight: body.style.paddingRight }
    const root = document.documentElement
    const reserved = getComputedStyle(root).scrollbarGutter?.includes('stable')
    const scrollbar = reserved ? 0 : window.innerWidth - root.clientWidth
    if (scrollbar > 0) {
      const current = parseFloat(getComputedStyle(body).paddingRight) || 0
      body.style.paddingRight = `${current + scrollbar}px`
    }
    body.style.overflow = 'hidden'
  }
  return () => {
    if (--lockCount === 0 && saved) {
      body.style.overflow = saved.overflow
      body.style.paddingRight = saved.paddingRight
      saved = null
    }
  }
}

/** 열린 순서대로 쌓은 창. Esc는 맨 위(마지막) 창만 닫음 */
const openDialogs: symbol[] = []

interface DialogProps {
  open: boolean
  title: ReactNode
  children: ReactNode
  onClose: () => void
  footer?: ReactNode
  wide?: boolean
  /** 뒤로 가기로 창만 닫을지. 창 뒤에 돌아갈 화면이 없으면 false로 두어 이전 화면으로 가게 함 */
  closeOnBack?: boolean
}

/** 기본 대화상자. Esc·바깥 클릭·뒤로 가기로 닫힘(겹쳐 있으면 맨 위 창만) */
export function Dialog({ open, title, children, onClose, footer, wide = false, closeOnBack = true }: DialogProps) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)

  // onClose는 매번 새 함수로 들어오므로 ref에 담아 둠. 의존성에 넣으면 입력할 때마다 효과가 다시 돌아 포커스를 빼앗음
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  // 열릴 때 한 번만 창으로 포커스를 옮기고, 닫히면 원래 있던 곳으로 돌려줌
  useEffect(() => {
    if (!open) return
    const unlock = lockBodyScroll()
    const previous = document.activeElement as HTMLElement | null
    const self = Symbol('dialog')
    openDialogs.push(self)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || openDialogs.at(-1) !== self) return
      // 닫히며 다음 창이 맨 위가 되어도 같은 Esc로 또 닫히지 않게 함
      e.stopImmediatePropagation()
      onCloseRef.current()
    }
    document.addEventListener('keydown', onKey)
    panelRef.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      openDialogs.splice(openDialogs.indexOf(self), 1)
      unlock()
      previous?.focus?.()
    }
  }, [open])

  useEffect(() => {
    if (open && closeOnBack) return trackDialog(() => onCloseRef.current())
  }, [open, closeOnBack])

  if (!open) return null

  return (
    <Backdrop onMouseDown={(e) => e.target === e.currentTarget && onCloseRef.current()}>
      <Panel ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} $wide={wide}>
        <Title id={titleId}>{title}</Title>
        <Body>{children}</Body>
        {footer && <Footer>{footer}</Footer>}
      </Panel>
    </Backdrop>
  )
}

interface ConfirmDialogProps {
  open: boolean
  title: ReactNode
  children: ReactNode
  confirmLabel: string
  confirmVariant?: ButtonVariant
  loading?: boolean
  confirmDisabled?: boolean
  onConfirm: () => void
  onClose: () => void
}

/** 주요 작업 전 확인 창(PRD 8장: 결과와 되돌리는 방법을 보여 줌) */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  confirmVariant = 'primary',
  loading,
  confirmDisabled,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button variant={confirmVariant} loading={loading} disabled={confirmDisabled} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  )
}
