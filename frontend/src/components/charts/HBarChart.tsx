import { useTheme } from '@emotion/react'
import { useState } from 'react'
import { ChartBox, Swatch, Tooltip } from './ChartParts'
import { barPath, niceTicks, useElementWidth } from './chartUtils'

interface HBarChartProps {
  data: { label: string; value: number }[]
  color: string
  /** 툴팁에 쓰는 계열 이름(예: 출고 등록) */
  seriesName: string
  unit: string
  ariaLabel: string
  /** 한 줄 높이(px). 옆 카드와 높이를 맞출 때 키움 */
  rowHeight?: number
}

const LABEL_W = 64
const VALUE_W = 44
const BAR_H = 18
const AXIS_H = 22

/** 가로 막대(순위 비교). 한 계열이라 범례 없이 막대 끝에 값을 적음 */
export function HBarChart({ data, color, seriesName, unit, ariaLabel, rowHeight: ROW_H = 36 }: HBarChartProps) {
  const theme = useTheme()
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)

  const ticks = niceTicks(Math.max(...data.map((d) => d.value), 1))
  const top = ticks[ticks.length - 1]
  const plotW = Math.max(0, width - LABEL_W - VALUE_W)
  const height = data.length * ROW_H + AXIS_H
  const x = (v: number) => LABEL_W + (v / top) * plotW

  const summary = `${ariaLabel}: ${data.map((d) => `${d.label} ${d.value}${unit}`).join(', ')}`

  return (
    <ChartBox ref={ref} onMouseLeave={() => setHover(null)}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={summary}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={0} y2={data.length * ROW_H} stroke={theme.chart.grid} strokeWidth={1} />
              <text x={x(t)} y={height - 6} fontSize={theme.typeScale.micro.size} fill={theme.colors.textMuted} textAnchor="middle">
                {t}
              </text>
            </g>
          ))}

          {data.map((d, i) => {
            const y = i * ROW_H
            const barY = y + (ROW_H - BAR_H) / 2
            const end = x(d.value)
            return (
              <g key={d.label} onMouseEnter={() => setHover(i)}>
                {hover === i && <rect x={0} y={y} width={width} height={ROW_H} fill={theme.colors.surface} rx={4} />}
                <text
                  x={LABEL_W - 10}
                  y={y + ROW_H / 2}
                  dy="0.35em"
                  fontSize={theme.typeScale.bodySub.size}
                  fill={theme.colors.text}
                  textAnchor="end"
                >
                  {d.label}
                </text>
                <path d={barPath(LABEL_W, barY, end - LABEL_W, BAR_H)} fill={color} />
                <text
                  x={end + 6}
                  y={y + ROW_H / 2}
                  dy="0.35em"
                  fontSize={theme.typeScale.bodySub.size}
                  fontWeight={600}
                  fill={theme.colors.text}
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {d.value}
                  {unit}
                </text>
                {/* 막대보다 넓은 마우스 영역 */}
                <rect x={0} y={y} width={width} height={ROW_H} fill="transparent" />
              </g>
            )
          })}

          <line x1={LABEL_W} x2={LABEL_W} y1={0} y2={data.length * ROW_H} stroke={theme.chart.axis} strokeWidth={1} />
        </svg>
      )}

      {hover !== null && data[hover] && (
        <Tooltip
          style={{
            left: Math.min(x(data[hover].value) + 52, width - 150),
            top: hover * ROW_H - 4,
          }}
        >
          <strong>{data[hover].label}</strong>
          <div>
            <span>
              <Swatch $color={color} />
              {seriesName}
            </span>
            <b>
              {data[hover].value}
              {unit}
            </b>
          </div>
        </Tooltip>
      )}
    </ChartBox>
  )
}
