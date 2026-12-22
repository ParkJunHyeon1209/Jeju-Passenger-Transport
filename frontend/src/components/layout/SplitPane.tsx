import styled from '@emotion/styled'
import { useState } from 'react'
import { PANE_NAME } from '@/lib/pageWindow'
import { useSplitStore } from '@/stores/useSplitStore'

const Divider = styled.div`
  position: sticky;
  top: 0;
  z-index: 11;
  width: 7px;
  height: 100vh;
  border: solid ${({ theme }) => theme.colors.border};
  border-width: 0 1px;
  background: ${({ theme }) => theme.colors.surface};
  cursor: col-resize;
  touch-action: none;
  transition: background-color 150ms ease;

  &:hover,
  &:focus-visible,
  &.is-dragging {
    background: ${({ theme }) => theme.colors.primary};
    outline: none;
  }
`

const Frame = styled.iframe`
  position: sticky;
  top: 0;
  display: block;
  width: 100%;
  height: 100vh;
  border: none;
  background: ${({ theme }) => theme.colors.canvas};
`

/** 나란히 보기의 경계선과 오른쪽 화면. 경계선은 끌거나 ←→로 옮기고, 두 번 누르면 반반 */
export function SplitPane() {
  const ratio = useSplitStore((s) => s.ratio)
  const setRatio = useSplitStore((s) => s.setRatio)
  // 오른쪽에서 화면을 옮길 때마다 주소가 바뀌는데, src까지 바꾸면 다시 불러오므로 처음 주소만 씀
  const [src] = useState(() => useSplitStore.getState().url ?? '/admin')
  const [dragging, setDragging] = useState(false)

  return (
    <>
      <Divider
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label="나란히 보기 너비 조절"
        aria-valuemin={25}
        aria-valuemax={75}
        aria-valuenow={Math.round(ratio * 100)}
        className={dragging ? 'is-dragging' : undefined}
        onPointerDown={(e) => {
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
          setDragging(true)
        }}
        onPointerMove={(e) => {
          if (!dragging) return
          const left = e.currentTarget.previousElementSibling!.getBoundingClientRect().left
          const right = e.currentTarget.nextElementSibling!.getBoundingClientRect().right
          setRatio((e.clientX - left) / (right - left))
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onDoubleClick={() => setRatio(0.5)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setRatio(ratio - 0.05)
          if (e.key === 'ArrowRight') setRatio(ratio + 0.05)
        }}
      />
      <Frame name={PANE_NAME} title="나란히 보기 오른쪽 화면" src={src} style={dragging ? { pointerEvents: 'none' } : undefined} />
    </>
  )
}
