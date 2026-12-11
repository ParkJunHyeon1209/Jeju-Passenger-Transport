import { useEffect, useRef, useState } from 'react'

/** 요소 폭을 따라 차트를 다시 그림 */
export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return [ref, width] as const
}

/** 0부터 시작하는 보기 좋은 눈금(정수 건수용) */
export function niceTicks(max: number, target = 4) {
  if (max <= 0) return [0, 1]
  const rough = max / target
  const pow = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? 10 * pow
  const intStep = Math.max(1, Math.round(step))
  const top = Math.ceil(max / intStep) * intStep
  const ticks: number[] = []
  for (let v = 0; v <= top; v += intStep) ticks.push(v)
  return ticks
}

/** 위쪽(데이터 끝)만 4px 둥근 세로 막대. 아래(기준선)는 각지게 */
export function columnPath(x: number, y: number, w: number, h: number, radius = 4) {
  if (h <= 0) return ''
  const r = Math.min(radius, h, w / 2)
  const bottom = y + h
  return `M${x},${bottom}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${bottom}Z`
}

/** 오른쪽(데이터 끝)만 4px 둥근 가로 막대 */
export function barPath(x: number, y: number, w: number, h: number, radius = 4) {
  if (w <= 0) return ''
  const r = Math.min(radius, w, h / 2)
  const right = x + w
  return `M${x},${y}H${right - r}Q${right},${y} ${right},${y + r}V${y + h - r}Q${right},${y + h} ${right - r},${y + h}H${x}Z`
}
