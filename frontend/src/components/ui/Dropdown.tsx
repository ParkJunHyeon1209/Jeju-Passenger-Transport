import { css } from '@emotion/react'
import styled from '@emotion/styled'
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { DeniedLabel, deniedStyle } from './Denied'
import { Icon } from './Icon'

export interface DropdownOption<T extends string | number> {
  value: T
  label: ReactNode
  /** 글자로 찾기(타자로 이동)에 쓰는 글. label이 글자가 아니면 넣어 주세요 */
  text?: string
  /** 권한이 없어 고를 수 없는 항목. 가리키면 ‘권한 없음’을 보여 줌 */
  denied?: boolean
}

interface DropdownProps<T extends string | number> {
  value: T
  options: DropdownOption<T>[]
  onChange: (value: T) => void
  /** 고른 값이 목록에 없을 때 보이는 글 */
  placeholder?: string
  disabled?: boolean
  'aria-label'?: string
  /** 버튼 최소 너비(px). 기본은 내용에 맞춤 */
  minWidth?: number
  /** 부모 너비를 꽉 채움 */
  block?: boolean
  /** 버튼에 고른 항목 대신 보여 줄 내용(두 줄 표시 등) */
  renderValue?: ReactNode
  /** 확인이 필요한 칸(빨간 테두리) */
  invalid?: boolean
  /** 테두리 없이 둘레 글자와 같은 모양. 경로처럼 글 사이에 둘 때 */
  plain?: boolean
}

const Trigger = styled.button<{ $open: boolean; $block: boolean; $invalid: boolean; $plain: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: ${({ $block }) => ($block ? '100%' : 'auto')};
  min-height: 40px;
  padding: 0 10px 0 12px;
  border: 1px solid
    ${({ theme, $open, $invalid }) =>
      $open ? theme.colors.primary : $invalid ? theme.status.danger.border : theme.colors.borderStrong};
  border-radius: 6px;
  background: #fff;
  font: inherit;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.text};
  text-align: left;
  cursor: pointer;
  outline: ${({ theme, $open }) => ($open ? `3px solid ${theme.colors.primarySoft}` : 'none')};

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 1px;
    border-color: ${({ theme }) => theme.colors.primary};
  }

  &:disabled {
    cursor: not-allowed;
    background: ${({ theme }) => theme.colors.surface};
    color: ${({ theme }) => theme.colors.textMuted};
  }

  > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  > svg {
    flex: none;
    color: ${({ theme }) => theme.colors.textBody};
    transform: rotate(${({ $open }) => ($open ? '180deg' : '0')});
    transition: transform 0.15s;
  }

  ${({ $plain, $open, theme }) =>
    $plain &&
    css`
      gap: 2px;
      min-height: 0;
      /* 눌리는 자리는 넓히되 글자 줄 높이와 자리는 그대로 */
      margin: -4px -4px -4px -2px;
      padding: 4px 4px 4px 2px;
      border: none;
      background: ${$open ? theme.colors.border : 'transparent'};
      font: inherit;
      color: inherit;
      outline: none;

      &:hover {
        background: ${theme.colors.border};
      }
    `}
`

const Placeholder = styled.span`
  color: ${({ theme }) => theme.colors.textBody};
`

const List = styled.ul`
  position: fixed;
  z-index: 150;
  width: max-content;
  max-width: calc(100vw - 16px);
  max-height: 280px;
  margin: 0;
  padding: 4px;
  overflow-y: auto;
  list-style: none;
  background: #fff;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};
  box-shadow: ${({ theme }) => theme.shadow.raised};
`

const Item = styled.li<{ $active: boolean; $selected: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px;
  border-radius: 4px;
  ${({ theme }) => theme.typography.body}
  white-space: nowrap;
  cursor: pointer;
  color: ${({ theme, $selected }) => ($selected ? theme.colors.primary : theme.colors.text)};
  font-weight: ${({ $selected }) => ($selected ? 600 : 400)};
  background: ${({ theme, $active }) => ($active ? theme.colors.primarySoft : 'transparent')};

  > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  > svg {
    flex: none;
  }

  &[aria-disabled] {
    ${deniedStyle}
    color: ${({ theme }) => theme.colors.textMuted};
  }

  &[aria-disabled][data-active] .denied {
    opacity: 1;
  }
`

interface Position {
  left: number
  top: number
  minWidth: number
  maxHeight: number
}

const GAP = 4
const MAX_HEIGHT = 280

/**
 * 기본 select 대신 쓰는 드롭다운.
 * 목록은 body에 붙여 창(Dialog)의 스크롤 영역에 잘리지 않게 하고, 아래 공간이 모자라면 위로 엶.
 * 키보드: ↑↓ 이동, Enter·Space 고르기, Esc 닫기, Home·End, 글자를 치면 그 글자로 시작하는 항목으로 이동.
 */
export function Dropdown<T extends string | number>({
  value,
  options,
  onChange,
  placeholder = '선택',
  disabled,
  'aria-label': ariaLabel,
  minWidth,
  block = false,
  renderValue,
  invalid = false,
  plain = false,
}: DropdownProps<T>) {
  const id = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [pos, setPos] = useState<Position | null>(null)
  const typed = useRef({ text: '', at: 0 })

  const selectedIndex = options.findIndex((o) => o.value === value)
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null

  const openList = () => {
    if (disabled) return
    setActive(selectedIndex >= 0 ? selectedIndex : 0)
    setOpen(true)
  }
  const close = (focus = true) => {
    setOpen(false)
    if (focus) triggerRef.current?.focus()
  }
  const choose = (index: number) => {
    const option = options[index]
    if (!option || option.denied) return
    close()
    if (option.value !== value) onChange(option.value)
  }

  // 버튼 위치에 맞춰 목록을 놓음(아래가 좁으면 위로)
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const below = window.innerHeight - rect.bottom - GAP - 8
      const above = rect.top - GAP - 8
      const upward = below < Math.min(MAX_HEIGHT, 160) && above > below
      const maxHeight = Math.min(MAX_HEIGHT, upward ? above : below)
      const height = Math.min(listRef.current?.scrollHeight ?? MAX_HEIGHT, maxHeight)
      // 목록이 버튼보다 넓어 오른쪽이 화면 밖으로 나가면 버튼 오른쪽 끝에 맞춤
      const width = Math.max(listRef.current?.offsetWidth ?? rect.width, rect.width)
      const overflows = rect.left + width > window.innerWidth - 8
      setPos({
        left: Math.max(8, overflows ? Math.min(rect.right, window.innerWidth - 8) - width : rect.left),
        top: upward ? rect.top - GAP - height : rect.bottom + GAP,
        minWidth: rect.width,
        maxHeight,
      })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, options.length])

  // 바깥을 누르면 닫음
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (triggerRef.current?.contains(target) || listRef.current?.contains(target)) return
      close(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  // 고른 항목이 보이게 스크롤
  useEffect(() => {
    if (!open || active < 0) return
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active, pos])

  const jumpByText = (key: string) => {
    const now = Date.now()
    typed.current = { text: now - typed.current.at > 700 ? key : typed.current.text + key, at: now }
    const query = typed.current.text.toLowerCase()
    const start = open ? active + 1 : selectedIndex + 1
    const order = [...options.keys()].map((i) => (start + i) % options.length)
    const found = order.find((i) => optionText(options[i]).toLowerCase().startsWith(query))
    if (found == null) return
    if (open) setActive(found)
    else if (options[found].value !== value && !options[found].denied) onChange(options[found].value)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const last = options.length - 1
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        e.preventDefault()
        if (!open) return openList()
        const step = e.key === 'ArrowDown' ? 1 : -1
        setActive((i) => Math.min(last, Math.max(0, i + step)))
        return
      }
      case 'Home':
      case 'End':
        if (!open) return
        e.preventDefault()
        setActive(e.key === 'Home' ? 0 : last)
        return
      case 'Enter':
      case ' ':
        e.preventDefault()
        if (open) choose(active)
        else openList()
        return
      case 'Escape':
        if (!open) return
        // 창(Dialog)이 같이 닫히지 않게 막음
        e.preventDefault()
        e.stopPropagation()
        e.nativeEvent.stopImmediatePropagation()
        close()
        return
      case 'Tab':
        if (open) close(false)
        return
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) jumpByText(e.key)
    }
  }

  return (
    <>
      <Trigger
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        $open={open}
        $block={block}
        $invalid={invalid}
        $plain={plain}
        style={minWidth ? { minWidth } : undefined}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onKeyDown}
      >
        {renderValue ? (
          <span>{renderValue}</span>
        ) : selected ? (
          <span>{selected.label}</span>
        ) : (
          <Placeholder>{placeholder}</Placeholder>
        )}
        <Icon name="chevronDown" size={16} />
      </Trigger>
      {open &&
        createPortal(
          <List
            ref={listRef}
            id={`${id}-list`}
            role="listbox"
            aria-label={ariaLabel}
            style={
              pos
                ? { left: pos.left, top: pos.top, minWidth: pos.minWidth, maxHeight: pos.maxHeight }
                : { visibility: 'hidden' }
            }
            // 목록을 눌러도 버튼의 포커스를 뺏지 않음
            onMouseDown={(e) => e.preventDefault()}
          >
            {options.map((option, index) => (
              <Item
                key={String(option.value)}
                id={`${id}-${index}`}
                data-index={index}
                role="option"
                aria-selected={option.value === value}
                aria-disabled={option.denied || undefined}
                data-active={index === active || undefined}
                $active={index === active}
                $selected={option.value === value}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(index)}
              >
                <span>{option.label}</span>
                {option.value === value && <Icon name="check" size={16} />}
                {option.denied && <DeniedLabel />}
              </Item>
            ))}
          </List>,
          document.body,
        )}
    </>
  )
}

function optionText(option: DropdownOption<string | number>) {
  if (option.text != null) return option.text
  return typeof option.label === 'string' || typeof option.label === 'number' ? String(option.label) : ''
}
