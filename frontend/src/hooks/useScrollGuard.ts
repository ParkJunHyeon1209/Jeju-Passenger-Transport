import { useEffect } from 'react'
import { IN_PANE } from '@/lib/pageWindow'

/** 이 표시가 있는 영역(왼쪽 메뉴, 열린 탭 띠) 위에서는 휠을 굴려도 본문이 움직이지 않음 */
export const SCROLL_GUARD = { 'data-scroll-guard': '' }

/** 위아래로 실제 넘치는 스크롤 상자인지. 옆으로만 넘치는 표는 해당 없음(본문이 스크롤돼야 함) */
function scrollsVertically(el: Element) {
  if (el.scrollHeight <= el.clientHeight + 1) return false
  const { overflowY } = getComputedStyle(el)
  return overflowY === 'auto' || overflowY === 'scroll'
}

/** 그 방향으로 더 움직일 수 있는지. 확대 비율에 따라 생기는 1px 미만 차이는 끝으로 봄 */
function canScroll(el: Element, deltaY: number) {
  return deltaY < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1
}

/**
 * 마우스가 있는 자리를 보고 본문이 따라 스크롤되는 것을 막음.
 * - 메뉴·목록·표처럼 안에서 스크롤되는 상자 위: 그 상자만 움직이고, 끝까지 가도 본문으로 넘어가지 않음
 * - SCROLL_GUARD 영역 위: 더 움직일 것이 없으면 아무것도 움직이지 않음
 * - 그 밖: 평소처럼 본문이 움직임
 */
export function useScrollGuard() {
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      // 확대·축소(ctrl·트랙패드 벌리기)와 옆으로 스크롤은 건드리지 않음
      if (e.ctrlKey || e.shiftKey || !e.cancelable || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
      for (let el = e.target as Element | null; el && el !== document.body; el = el.parentElement) {
        if (scrollsVertically(el)) {
          if (!canScroll(el, e.deltaY)) e.preventDefault()
          return
        }
        if (el.hasAttribute('data-scroll-guard')) {
          e.preventDefault()
          return
        }
      }
      // 나란히 보기의 오른쪽: 끝까지 내렸거나 창이 떠서 멈춘 때 왼쪽 본문이 대신 움직이지 않게
      const root = document.documentElement
      if (IN_PANE && (document.body.style.overflow === 'hidden' || !canScroll(root, e.deltaY))) e.preventDefault()
    }
    // 드롭다운 목록은 본문 밖(body)에 그려지므로 document에서 받음. preventDefault를 쓰려면 passive가 아니어야 함
    document.addEventListener('wheel', onWheel, { passive: false })
    return () => document.removeEventListener('wheel', onWheel)
  }, [])
}
