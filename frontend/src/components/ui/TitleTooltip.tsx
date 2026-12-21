import styled from '@emotion/styled'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

/**
 * 브라우저 기본 title 툴팁 대신 바로 뜨는 툴팁.
 * 앱 어디서든 title 속성을 그대로 쓰면 된다. 마우스를 올리면(또는 키보드로 고르면)
 * 그 요소의 title을 잠시 떼어 내 기본 툴팁이 뜨지 않게 하고, 이 툴팁을 즉시 보여 준다.
 * 마우스가 나가면 title을 되돌려 놓는다(React가 값을 관리하므로).
 */

const GAP = 6
const EDGE = 8

const Tip = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  z-index: 300;
  width: max-content;
  max-width: 280px;
  padding: 6px 10px;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.colors.text};
  color: #fff;
  ${({ theme }) => theme.typography.caption}
  text-align: left;
  white-space: pre-line;
  word-break: keep-all;
  overflow-wrap: anywhere;
  pointer-events: none;
`

interface Active {
  el: HTMLElement | SVGElement
  text: string
}

function findTitled(target: EventTarget | null): HTMLElement | SVGElement | null {
  if (!(target instanceof Element)) return null
  const el = target.closest('[title]')
  if (!(el instanceof HTMLElement || el instanceof SVGElement)) return null
  return el.getAttribute('title')?.trim() ? el : null
}

export function TitleTooltip() {
  const [active, setActive] = useState<Active | null>(null)
  const activeRef = useRef<Active | null>(null)
  const tipRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const show = (el: HTMLElement | SVGElement) => {
      if (activeRef.current?.el === el) return
      hide()
      const text = el.getAttribute('title') ?? ''
      // 기본 툴팁이 뜨지 않도록 잠시 떼어 둠. 화면낭독기용 이름이 없으면 aria-label로 대신 남김
      el.removeAttribute('title')
      if (!el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby') && !el.textContent?.trim()) {
        el.setAttribute('aria-label', text)
        el.dataset.titleTipAria = ''
      }
      const next = { el, text }
      activeRef.current = next
      setActive(next)
    }

    const hide = () => {
      const cur = activeRef.current
      if (!cur) return
      // 보이는 동안 React가 새 title을 넣었으면 그 값을 존중
      if (!cur.el.hasAttribute('title')) cur.el.setAttribute('title', cur.text)
      if (cur.el.dataset.titleTipAria !== undefined) {
        cur.el.removeAttribute('aria-label')
        delete cur.el.dataset.titleTipAria
      }
      activeRef.current = null
      setActive(null)
    }

    const onOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const el = findTitled(e.target)
      if (el) show(el)
      else if (activeRef.current && !activeRef.current.el.contains(e.target as Node)) hide()
    }

    const onOut = (e: PointerEvent) => {
      const cur = activeRef.current
      if (!cur || document.activeElement === cur.el) return
      const to = e.relatedTarget as Node | null
      if (!to || !cur.el.contains(to)) hide()
    }

    const onFocusIn = (e: FocusEvent) => {
      const el = findTitled(e.target)
      if (el && el === e.target && el.matches(':focus-visible')) show(el)
    }

    const onFocusOut = (e: FocusEvent) => {
      if (activeRef.current?.el === e.target) hide()
    }

    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && hide()

    document.addEventListener('pointerover', onOver, true)
    document.addEventListener('pointerout', onOut, true)
    document.addEventListener('pointerdown', hide, true)
    document.addEventListener('focusin', onFocusIn, true)
    document.addEventListener('focusout', onFocusOut, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    window.addEventListener('blur', hide)
    return () => {
      hide()
      document.removeEventListener('pointerover', onOver, true)
      document.removeEventListener('pointerout', onOut, true)
      document.removeEventListener('pointerdown', hide, true)
      document.removeEventListener('focusin', onFocusIn, true)
      document.removeEventListener('focusout', onFocusOut, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
      window.removeEventListener('blur', hide)
    }
  }, [])

  // 요소 아래 가운데에 두고, 화면 밖으로 나가면 위로 올리거나 옆으로 밀어 넣음
  useLayoutEffect(() => {
    const tip = tipRef.current
    if (!active || !tip) return
    if (!active.el.isConnected) return
    const r = active.el.getBoundingClientRect()
    const w = tip.offsetWidth
    const h = tip.offsetHeight
    const vw = window.innerWidth
    const vh = window.innerHeight
    let top = r.bottom + GAP
    if (top + h > vh - EDGE && r.top - GAP - h >= EDGE) top = r.top - GAP - h
    const left = Math.min(Math.max(r.left + r.width / 2 - w / 2, EDGE), vw - w - EDGE)
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`
  }, [active])

  if (!active) return null
  return createPortal(
    <Tip ref={tipRef} role="tooltip" aria-hidden="true">
      {active.text}
    </Tip>,
    document.body,
  )
}
