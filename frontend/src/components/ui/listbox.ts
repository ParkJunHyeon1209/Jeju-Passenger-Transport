import styled from '@emotion/styled'
import { useLayoutEffect, useState, type RefObject } from 'react'
import { deniedStyle } from './Denied'

/* Dropdown과 SearchSelect가 함께 쓰는 펼침 목록 */

export const List = styled.ul`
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

export const Item = styled.li<{ $active: boolean; $selected: boolean }>`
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

/** 펼침 목록을 놓을 자리. 아직 재지 못했으면 null. 항목 수(count)가 바뀌면 다시 잼 */
export function useListPosition(
  open: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  listRef: RefObject<HTMLElement | null>,
  count: number,
) {
  const [pos, setPos] = useState<Position | null>(null)

  // 버튼·입력칸 위치에 맞춰 목록을 놓음(아래가 좁으면 위로)
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const rect = anchorRef.current?.getBoundingClientRect()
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
  }, [open, count, anchorRef, listRef])

  return pos
}
