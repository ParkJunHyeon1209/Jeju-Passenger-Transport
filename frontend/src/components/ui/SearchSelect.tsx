import styled from '@emotion/styled'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { findKeyword } from '@/lib/search'
import { Input } from './Field'
import { Icon } from './Icon'
import { Item, List, useListPosition } from './listbox'

export interface SearchOption<T extends string | number> {
  value: T
  text: string
  /** 오른쪽에 흐리게 붙이는 설명. 다른 이름(별칭)으로 찾았을 때 그 이름 */
  note?: string
}

interface SearchSelectProps<T extends string | number> {
  value: T
  /** 고른 값의 이름. 안 골랐으면 빈 글 */
  selectedText: string
  /** 적은 글과 관련된 항목을 관련 있는 순서로 돌려줌 */
  search: (text: string) => SearchOption<T>[]
  /** 고르면 그 값, 칸을 비우면 null */
  onChange: (value: T | null) => void
  /** 적은 글을 새 항목으로 추가할 수 있으면 목록 맨 아래에 보일 글. 추가할 수 없으면 null */
  createLabel?: (text: string) => string | null
  /** 맨 아래 추가 항목을 고름 */
  onCreate?: (text: string) => void
  placeholder?: string
  disabled?: boolean
  /** 확인이 필요한 칸(빨간 테두리) */
  invalid?: boolean
  'aria-label'?: string
}

const Box = styled.span`
  position: relative;
  display: block;

  > svg {
    position: absolute;
    top: 12px;
    left: 12px;
    color: ${({ theme }) => theme.colors.textMuted};
    pointer-events: none;
  }

  > input {
    padding-left: 36px;
  }
`

const Note = styled.small`
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  ${({ theme }) => theme.typography.caption}
  color: ${({ theme }) => theme.colors.textMuted};
`

const Empty = styled.li`
  padding: 8px 10px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};
`

/** 목록 맨 아래의 새로 추가하기 */
const CreateItem = styled(Item)`
  color: ${({ theme }) => theme.colors.primary};
  font-weight: 600;

  &:not(:first-of-type) {
    margin-top: 4px;
    border-top: 1px solid ${({ theme }) => theme.colors.border};
    border-radius: 0 0 4px 4px;
  }
`

/** 이름에서 적은 글과 같은 부분만 굵게 */
function Highlight({ text, query }: { text: string; query: string }) {
  const found = query ? findKeyword(text, query) : null
  if (!found) return text
  const { at, length } = found
  return (
    <>
      {text.slice(0, at)}
      <b>{text.slice(at, at + length)}</b>
      {text.slice(at + length)}
    </>
  )
}

/**
 * 글을 적으면 관련된 항목이 아래에 뜨고, 그중에서 고르는 검색칸. 목록에 없는 글은 값이 되지 않아 칸을 떠나면 고른 이름으로 돌아감.
 * 키보드: ↑↓ 이동(빈칸에서 ↓는 전체 목록), Enter 고르기, Esc 목록 닫기.
 */
export function SearchSelect<T extends string | number>({
  value,
  selectedText,
  search,
  onChange,
  createLabel,
  onCreate,
  placeholder,
  disabled,
  invalid,
  'aria-label': ariaLabel,
}: SearchSelectProps<T>) {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  /** 적는 중인 글. null이면 고른 이름을 보여 줌 */
  const [text, setText] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const query = text?.trim() ?? ''
  const options = open ? search(query) : []
  const creating = open && query ? (createLabel?.(query) ?? null) : null
  /** 고를 수 있는 줄 수. 추가 항목은 맨 마지막 줄 */
  const rows = options.length + (creating ? 1 : 0)
  const pos = useListPosition(open, inputRef, listRef, options.length ? rows : rows + 1)

  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active, pos])

  const close = () => {
    setOpen(false)
    setText(null)
  }
  const choose = (index: number) => {
    const option = options[index]
    if (!option && !(creating && index === options.length)) return
    close()
    if (!option) return onCreate?.(query)
    if (option.value !== value) onChange(option.value)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' && open) {
      // 창(Dialog)이 같이 닫히지 않게 막음
      e.preventDefault()
      e.stopPropagation()
      e.nativeEvent.stopImmediatePropagation()
      close()
      return
    }
    // 한글을 조합하는 중의 Enter·화살표는 글자를 끝맺는 것이라 고르기로 보지 않음
    if (e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) {
        setActive(0)
        setOpen(true)
      } else {
        const step = e.key === 'ArrowDown' ? 1 : -1
        setActive((i) => Math.max(0, Math.min(rows - 1, i + step)))
      }
    } else if (e.key === 'Enter' && open) {
      // 창이 저장되지 않게 막고 고르기만 함
      e.preventDefault()
      choose(active)
    }
  }

  return (
    <Box>
      <Icon name="search" size={16} />
      <Input
        ref={inputRef}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open && rows > 0 ? `${id}-${active}` : undefined}
        aria-label={ariaLabel}
        aria-invalid={invalid}
        autoComplete="off"
        placeholder={placeholder}
        disabled={disabled}
        value={text ?? selectedText}
        // 고른 이름 위에 바로 새로 적을 수 있게 함
        onFocus={(e) => e.target.select()}
        onBlur={close}
        onChange={(e) => {
          const next = e.target.value
          setText(next)
          setActive(0)
          setOpen(next.trim() !== '')
          if (!next && selectedText) onChange(null)
        }}
        onKeyDown={onKeyDown}
      />
      {open &&
        createPortal(
          <List
            ref={listRef}
            id={`${id}-list`}
            role="listbox"
            aria-label={ariaLabel}
            style={pos ?? { visibility: 'hidden' }}
            // 목록을 눌러도 입력칸의 포커스를 뺏지 않음
            onMouseDown={(e) => e.preventDefault()}
          >
            {options.map((option, index) => (
              <Item
                key={String(option.value)}
                id={`${id}-${index}`}
                data-index={index}
                role="option"
                aria-selected={option.value === value}
                $active={index === active}
                $selected={option.value === value}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(index)}
              >
                <span>
                  <Highlight text={option.text} query={query} />
                </span>
                {option.note && <Note>별칭 {option.note}</Note>}
              </Item>
            ))}
            {options.length === 0 && <Empty role="presentation">‘{query}’ 관련 항목이 없습니다.</Empty>}
            {creating && (
              <CreateItem
                id={`${id}-${options.length}`}
                data-index={options.length}
                role="option"
                aria-selected={false}
                $active={active === options.length}
                $selected={false}
                onMouseEnter={() => setActive(options.length)}
                onClick={() => choose(options.length)}
              >
                <span>{creating}</span>
                <Icon name="plus" size={16} />
              </CreateItem>
            )}
          </List>,
          document.body,
        )}
    </Box>
  )
}
