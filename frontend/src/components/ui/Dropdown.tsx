import { css } from '@emotion/react'
import styled from '@emotion/styled'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { findKeyword } from '@/lib/search'
import { DeniedLabel } from './Denied'
import { Input } from './Field'
import { Icon } from './Icon'
import { Item, List, useListPosition } from './listbox'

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
  /** 넣으면 목록 맨 위에 검색칸이 생김. 적은 글과 관련된 항목을 관련 있는 순서로 돌려줌 */
  search?: (text: string) => DropdownOption<T>[]
  searchPlaceholder?: string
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

/** 검색칸과 목록을 함께 담는 창 */
const SearchPanel = styled(List.withComponent('div'))`
  padding-top: 0;

  > ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* 위로 옮겨 갈 때 검색칸에 가리지 않게 함 */
  [role='option'] {
    scroll-margin-top: 56px;
  }
`

const Empty = styled.div`
  padding: 8px 10px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};
`

const SearchBox = styled.div`
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 8px 4px;
  background: #fff;

  > svg {
    position: absolute;
    top: 20px;
    left: 16px;
    color: ${({ theme }) => theme.colors.textMuted};
    pointer-events: none;
  }

  > input {
    padding-left: 36px;
  }
`

/**
 * 기본 select 대신 쓰는 드롭다운.
 * 목록은 body에 붙여 창(Dialog)의 스크롤 영역에 잘리지 않게 하고, 아래 공간이 모자라면 위로 엶.
 * search를 넣으면 목록을 열 때 검색칸으로 포커스가 가고, 적은 글과 관련된 항목만 남음.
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
  search,
  searchPlaceholder = '검색',
  plain = false,
}: DropdownProps<T>) {
  const id = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  /** 펼친 창 전체. 검색칸이 없으면 목록 자체 */
  const listRef = useRef<HTMLElement | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  /** 지금 목록에 보이는 항목 */
  const shown = search && query.trim() ? search(query.trim()) : options
  const pos = useListPosition(open, triggerRef, listRef, shown.length)
  const placed = pos != null
  const typed = useRef({ text: '', at: 0 })

  const selectedIndex = options.findIndex((o) => o.value === value)
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null

  const openList = () => {
    if (disabled) return
    setQuery('')
    setActive(selectedIndex >= 0 ? selectedIndex : 0)
    setOpen(true)
  }
  const close = (focus = true) => {
    setOpen(false)
    if (focus) triggerRef.current?.focus()
  }
  const choose = (index: number) => {
    const option = shown[index]
    if (!option || option.denied) return
    close()
    if (option.value !== value) onChange(option.value)
  }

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

  // 자리를 잡아 목록이 보이면 검색칸에 바로 적을 수 있게 함
  useEffect(() => {
    if (open && placed) searchRef.current?.focus({ preventScroll: true })
  }, [open, placed])

  // 고른 항목이 보이게 스크롤
  useEffect(() => {
    if (!open || active < 0) return
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active, pos])

  const jumpByText = (key: string) => {
    const now = Date.now()
    typed.current = { text: now - typed.current.at > 700 ? key : typed.current.text + key, at: now }
    const query = typed.current.text
    const start = open ? active + 1 : selectedIndex + 1
    const order = [...options.keys()].map((i) => (start + i) % options.length)
    const found = order.find((i) => findKeyword(optionText(options[i]), query)?.at === 0)
    if (found == null) return
    if (open) setActive(found)
    else if (options[found].value !== value && !options[found].denied) onChange(options[found].value)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const last = shown.length - 1
    const typing = e.target === searchRef.current
    // 한글을 조합하는 중의 Enter·화살표와, 검색칸에서 글을 적고 옮겨 다니는 키는 입력칸에 맡김
    if (typing && (e.nativeEvent.isComposing || e.key === ' ' || e.key === 'Home' || e.key === 'End')) return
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
        if (!typing && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) jumpByText(e.key)
    }
  }

  const style = pos ?? { visibility: 'hidden' as const }
  const items = shown.map((option, index) => (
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
  ))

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
          search ? (
            <SearchPanel
              ref={(el: HTMLDivElement | null) => {
                listRef.current = el
              }}
              style={style}
              // 검색칸 밖을 눌러도 검색칸의 포커스를 뺏지 않음
              onMouseDown={(e) => e.target !== searchRef.current && e.preventDefault()}
              // 포털이어도 클릭은 부모 컴포넌트(표의 줄 등)로 올라가므로 막음
              onClick={(e) => e.stopPropagation()}
            >
              <SearchBox>
                <Icon name="search" size={16} />
                <Input
                  ref={searchRef}
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded
                  aria-controls={`${id}-list`}
                  aria-activedescendant={shown.length > 0 && active >= 0 ? `${id}-${active}` : undefined}
                  aria-label={searchPlaceholder}
                  autoComplete="off"
                  placeholder={searchPlaceholder}
                  value={query}
                  onChange={(e) => {
                    const next = e.target.value
                    setQuery(next)
                    setActive(!next.trim() && selectedIndex >= 0 ? selectedIndex : 0)
                  }}
                  onKeyDown={onKeyDown}
                />
              </SearchBox>
              <ul id={`${id}-list`} role="listbox" aria-label={ariaLabel}>
                {items}
              </ul>
              {shown.length === 0 && <Empty role="status">‘{query.trim()}’ 관련 항목이 없습니다.</Empty>}
            </SearchPanel>
          ) : (
            <List
              ref={(el: HTMLUListElement | null) => {
                listRef.current = el
              }}
              id={`${id}-list`}
              role="listbox"
              aria-label={ariaLabel}
              style={style}
              // 목록을 눌러도 버튼의 포커스를 뺏지 않음
              onMouseDown={(e) => e.preventDefault()}
            >
              {items}
            </List>
          ),
          document.body,
        )}
    </>
  )
}

function optionText(option: DropdownOption<string | number>) {
  if (option.text != null) return option.text
  return typeof option.label === 'string' || typeof option.label === 'number' ? String(option.label) : ''
}
