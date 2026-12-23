import { Button } from '@/components/ui/Button'
import { Input, Label, Toolbar, ToolbarPresets } from '@/components/ui/Field'
import { monthsAgo, PERIOD_PRESETS } from '@/lib/period'

interface PeriodToolbarProps {
  /** 시작일·종료일(YYYY-MM-DD, 양 끝 포함) */
  from: string
  to: string
  /** 화면을 연 날. 종료일은 이날까지만 고를 수 있음 */
  today: string
  onChange: (period: { from: string; to: string }) => void
}

/** 표 위 기간 줄: 왼쪽 빠른 선택(최근 n개월), 오른쪽 시작일·종료일 직접 입력 */
export function PeriodToolbar({ from, to, today, onChange }: PeriodToolbarProps) {
  return (
    <Toolbar>
      <ToolbarPresets>
        {PERIOD_PRESETS.map((p) => {
          const presetFrom = monthsAgo(p.months)
          const active = from === presetFrom && to === today
          return (
            <Button
              key={p.months}
              size="sm"
              variant={active ? 'primary' : 'ghost'}
              aria-pressed={active}
              onClick={() => onChange({ from: presetFrom, to: today })}
            >
              {p.label}
            </Button>
          )
        })}
      </ToolbarPresets>
      <Label>
        시작일
        <Input type="date" value={from} max={to} onChange={(e) => e.target.value && onChange({ from: e.target.value, to })} />
      </Label>
      <Label>
        종료일
        <Input
          type="date"
          value={to}
          min={from}
          max={today}
          onChange={(e) => e.target.value && onChange({ from, to: e.target.value })}
        />
      </Label>
    </Toolbar>
  )
}
