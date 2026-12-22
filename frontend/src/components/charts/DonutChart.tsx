import styled from '@emotion/styled'
import { Swatch } from './ChartParts'

export interface DonutSlice {
  key: string
  label: string
  value: number
  color: string
}

const Wrap = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 20px 28px;
`

const Ring = styled.div`
  position: relative;
  flex-shrink: 0;
  width: 170px;
  height: 170px;

  svg {
    display: block;
  }
`

const Center = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;

  b {
    ${({ theme }) => theme.typography.pageTitle}
    font-variant-numeric: tabular-nums;
  }

  span {
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

const Rows = styled.ul`
  display: flex;
  flex: 1 1 200px;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
  ${({ theme }) => theme.typography.body}

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  b {
    font-variant-numeric: tabular-nums;
  }
`

const SIZE = 170
const THICK = 26
const RADIUS = (SIZE - THICK) / 2
const ROUND = 2 * Math.PI * RADIUS
/** 조각 사이 흰 틈(px) */
const GAP = 2

/** 비율을 보는 도넛. 이름과 값은 옆 목록에 글자로 적어 색만으로 구분하지 않음 */
export function DonutChart({ slices, centerLabel }: { slices: DonutSlice[]; centerLabel: string }) {
  const total = slices.reduce((sum, s) => sum + s.value, 0)
  const gap = slices.length > 1 ? GAP : 0
  const arcs = slices.map((s, i) => ({
    ...s,
    length: (s.value / total) * ROUND,
    offset: (slices.slice(0, i).reduce((sum, p) => sum + p.value, 0) / total) * ROUND,
  }))

  return (
    <Wrap>
      <Ring>
        {/* 값은 옆 목록이 글자로 읽어 주므로 그림은 건너뜀 */}
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
          <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
            {arcs.map((a) => (
              <circle
                key={a.key}
                cx={SIZE / 2}
                cy={SIZE / 2}
                r={RADIUS}
                fill="none"
                stroke={a.color}
                strokeWidth={THICK}
                strokeDasharray={`${Math.max(1, a.length - gap)} ${ROUND}`}
                strokeDashoffset={-a.offset}
              />
            ))}
          </g>
        </svg>
        <Center>
          <b>{total}</b>
          <span>{centerLabel}</span>
        </Center>
      </Ring>
      <Rows>
        {slices.map((s) => (
          <li key={s.key}>
            <span>
              <Swatch $color={s.color} />
              {s.label}
            </span>
            <b>{s.value}</b>
          </li>
        ))}
      </Rows>
    </Wrap>
  )
}
