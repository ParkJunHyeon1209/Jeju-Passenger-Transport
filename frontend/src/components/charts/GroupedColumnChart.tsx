import { useTheme } from '@emotion/react'
import { useState } from 'react'
import { ChartBox, Legend, Swatch, Tooltip } from './ChartParts'
import { columnPath, niceTicks, useElementWidth } from './chartUtils'

export interface ColumnSeries {
  key: string
  name: string
  color: string
  values: number[]
}

interface GroupedColumnChartProps {
  categories: string[]
  /** 툴팁 머리에 쓰는 긴 이름(없으면 categories) */
  categoryTitles?: string[]
  series: ColumnSeries[]
  unit: string
  ariaLabel: string
  height?: number
}

const AXIS_W = 30
const AXIS_H = 26
const TOP_PAD = 18
const MAX_BAR = 24
const GAP = 2

/** 묶음 세로 막대. 범례는 위에, 값은 마지막 묶음에만 적고 나머지는 툴팁으로 봄 */
export function GroupedColumnChart({
  categories,
  categoryTitles,
  series,
  unit,
  ariaLabel,
  height = 240,
}: GroupedColumnChartProps) {
  const theme = useTheme()
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)

  const max = Math.max(1, ...series.flatMap((s) => s.values))
  const ticks = niceTicks(max)
  const top = ticks[ticks.length - 1]
  const plotW = Math.max(0, width - AXIS_W)
  const plotH = height - AXIS_H - TOP_PAD
  const band = categories.length ? plotW / categories.length : 0
  const barW = Math.max(4, Math.min(MAX_BAR, (band * 0.62 - GAP * (series.length - 1)) / series.length))
  const groupW = barW * series.length + GAP * (series.length - 1)
  const y = (v: number) => TOP_PAD + plotH - (v / top) * plotH
  const last = categories.length - 1

  const summary = `${ariaLabel}: ${categories
    .map((c, i) => `${c} ${series.map((s) => `${s.name} ${s.values[i]}${unit}`).join(' ')}`)
    .join(', ')}`

  return (
    <>
      <Legend aria-hidden="true">
        {series.map((s) => (
          <li key={s.key}>
            <Swatch $color={s.color} />
            {s.name}
          </li>
        ))}
      </Legend>
      <ChartBox ref={ref} onMouseLeave={() => setHover(null)}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={summary}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={AXIS_W} x2={width} y1={y(t)} y2={y(t)} stroke={t === 0 ? theme.chart.axis : theme.chart.grid} strokeWidth={1} />
                <text x={AXIS_W - 8} y={y(t)} dy="0.35em" fontSize={theme.typeScale.micro.size} fill={theme.colors.textMuted} textAnchor="end">
                  {t}
                </text>
              </g>
            ))}

            {categories.map((c, i) => {
              const bandX = AXIS_W + i * band
              const groupX = bandX + (band - groupW) / 2
              return (
                <g key={c} onMouseEnter={() => setHover(i)}>
                  {hover === i && (
                    <rect x={bandX + 2} y={TOP_PAD - 8} width={band - 4} height={plotH + 8} fill={theme.colors.surface} rx={4} />
                  )}
                  {series.map((s, si) => {
                    const v = s.values[i]
                    const bx = groupX + si * (barW + GAP)
                    return (
                      <g key={s.key}>
                        <path d={columnPath(bx, y(v), barW, y(0) - y(v))} fill={s.color} />
                        {i === last && (
                          <text
                            x={bx + barW / 2}
                            y={y(v) - 5}
                            fontSize={theme.typeScale.micro.size}
                            fontWeight={600}
                            fill={theme.colors.text}
                            textAnchor="middle"
                          >
                            {v}
                          </text>
                        )}
                      </g>
                    )
                  })}
                  <text
                    x={bandX + band / 2}
                    y={height - 8}
                    fontSize={theme.typeScale.caption.size}
                    fill={i === last ? theme.colors.text : theme.colors.textMuted}
                    fontWeight={i === last ? 700 : 400}
                    textAnchor="middle"
                  >
                    {c}
                  </text>
                  <rect x={bandX} y={0} width={band} height={height} fill="transparent" />
                </g>
              )
            })}
          </svg>
        )}

        {hover !== null && (
          <Tooltip
            style={{
              left: Math.max(0, Math.min(AXIS_W + hover * band + band / 2 - 70, width - 150)),
              top: 0,
            }}
          >
            <strong>{(categoryTitles ?? categories)[hover]}</strong>
            {series.map((s) => (
              <div key={s.key}>
                <span>
                  <Swatch $color={s.color} />
                  {s.name}
                </span>
                <b>
                  {s.values[hover]}
                  {unit}
                </b>
              </div>
            ))}
          </Tooltip>
        )}
      </ChartBox>
    </>
  )
}
