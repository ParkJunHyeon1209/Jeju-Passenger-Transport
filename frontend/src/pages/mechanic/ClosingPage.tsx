import styled from '@emotion/styled'
import { useState } from 'react'
import { Link } from 'react-router'
import { useCloseShiftMutation, useCurrentShiftQuery } from '@/api/queries'
import { Badge } from '@/components/ui/Badge'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { Icon } from '@/components/ui/Icon'
import { ErrorState, errorMessage, Loading } from '@/components/ui/States'
import { toast } from '@/components/ui/Toast'
import { formatDateLong, formatDateTime } from '@/lib/format'
import { CLOSING_RESULT_LABEL, SHIFT_LABEL, type ClosingResult } from '@/types/domain'
import { MobileLead, MobileTitle, Notice, Panel, Stack } from './mobileUi'

const Facts = styled.dl`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 0;

  div {
    padding: 12px;
    border-radius: ${({ theme }) => theme.radius.md};
    background: ${({ theme }) => theme.colors.surface};
  }

  dt {
    font-size: 12px;
    color: ${({ theme }) => theme.colors.textSub};
  }

  dd {
    margin: 2px 0 0;
    font-size: 17px;
    font-weight: 700;
  }

  .alert {
    background: ${({ theme }) => theme.status.danger.bg};
  }

  .alert dd {
    color: ${({ theme }) => theme.status.danger.fg};
  }
`

const Option = styled.button<{ $selected: boolean }>`
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  min-height: 84px;
  padding: 16px;
  border-radius: ${({ theme }) => theme.radius.lg};
  border: 2px solid ${({ theme, $selected }) => ($selected ? theme.colors.primary : theme.colors.border)};
  background: ${({ theme, $selected }) => ($selected ? theme.colors.primarySoft : '#fff')};
  text-align: left;

  > svg {
    flex-shrink: 0;
    color: ${({ theme, $selected }) => ($selected ? theme.colors.primary : theme.colors.textMuted)};
  }

  div {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  strong {
    font-size: 17px;
    color: ${({ theme }) => theme.colors.text};
  }

  small {
    font-size: 13px;
    color: ${({ theme }) => theme.colors.textSub};
  }

  &:disabled {
    cursor: not-allowed;
    background: ${({ theme }) => theme.colors.surface};

    strong {
      color: ${({ theme }) => theme.colors.textMuted};
    }
  }
`

const Blocked = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px !important;
  font-weight: 600;
  color: ${({ theme }) => theme.status.danger.fg} !important;
`

const OPTIONS: { value: Extract<ClosingResult, 'DONE' | 'NO_USE'>; title: string; text: string }[] = [
  { value: 'DONE', title: '출고 등록 모두 완료', text: '이번 근무조에 쓴 부품을 모두 등록했습니다.' },
  { value: 'NO_USE', title: '쓴 부품 없음', text: '이번 근무조에는 부품을 쓰지 않았습니다.' },
]

export function ClosingPage() {
  const { data: shift, isPending, error, refetch } = useCurrentShiftQuery()
  const close = useCloseShiftMutation()
  const [choice, setChoice] = useState<ClosingResult | null>(null)

  if (isPending) return <Loading />
  if (error || !shift) return <ErrorState error={error} onRetry={refetch} />

  const blockedReason = (value: ClosingResult) => {
    if (value === 'DONE' && shift.pendingConfirmCount > 0) return `확인하지 않은 문서 ${shift.pendingConfirmCount}건이 있습니다`
    if (value === 'NO_USE' && shift.outCount > 0) return `출고 등록이 ${shift.outCount}건 있습니다`
    return null
  }

  const submit = async () => {
    if (!choice) return
    try {
      await close.mutateAsync(choice)
      toast(`‘${CLOSING_RESULT_LABEL[choice]}’로 마감했습니다.`)
      setChoice(null)
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  return (
    <Stack>
      <div>
        <MobileTitle>근무조 마감</MobileTitle>
        <MobileLead>
          {formatDateLong(shift.shiftDate)} · {SHIFT_LABEL[shift.shiftType]} {shift.shiftTime}
        </MobileLead>
      </div>

      <Panel>
        <Facts>
          <div>
            <dt>출고 등록</dt>
            <dd>{shift.outCount}건</dd>
          </div>
          <div className={shift.pendingConfirmCount > 0 ? 'alert' : undefined}>
            <dt>확인 대기</dt>
            <dd>{shift.pendingConfirmCount}건</dd>
          </div>
          <div>
            <dt>마감 기한</dt>
            <dd>{formatDateTime(shift.deadline)}</dd>
          </div>
          <div>
            <dt>지금 상태</dt>
            <dd>
              {shift.result ? (
                <Badge tone="success" icon="checkCircle">
                  마감 완료
                </Badge>
              ) : (
                <Badge tone="warning" icon="clock">
                  마감 전
                </Badge>
              )}
            </dd>
          </div>
        </Facts>
      </Panel>

      {shift.pendingConfirmCount > 0 && (
        <Notice $tone="warning">
          <Icon name="alert" size={16} />
          <span>
            확인하지 않은 문서가 있으면 ‘출고 등록 모두 완료’을 고를 수 없습니다. <Link to="/mechanic">홈에서 확인하기 →</Link>
          </span>
        </Notice>
      )}

      {OPTIONS.map((option) => {
        const reason = blockedReason(option.value)
        const selected = shift.result === option.value
        return (
          <Option
            key={option.value}
            type="button"
            $selected={selected}
            disabled={Boolean(reason) || selected}
            onClick={() => setChoice(option.value)}
            aria-pressed={selected}
          >
            <Icon name={selected ? 'checkCircle' : 'calendarCheck'} size={28} />
            <div>
              <strong>{option.title}</strong>
              <small>{option.text}</small>
              {reason && (
                <Blocked>
                  <Icon name="minusCircle" size={13} />
                  {reason}
                </Blocked>
              )}
              {selected && <small>선택한 결과입니다</small>}
            </div>
          </Option>
        )
      })}

      <Notice>
        <Icon name="clock" size={16} />
        마감 기한({formatDateTime(shift.deadline)}) 안에는 결과만 바꿀 수 있습니다. 기한까지 마감하지 않으면 관리팀의 ‘정비원별 마감 현황’에 ‘미확인’으로
        표시됩니다.
      </Notice>

      <ConfirmDialog
        open={choice !== null}
        title={choice ? `‘${CLOSING_RESULT_LABEL[choice]}’로 마감할까요?` : ''}
        confirmLabel="마감하기"
        loading={close.isPending}
        onConfirm={submit}
        onClose={() => setChoice(null)}
      >
        {SHIFT_LABEL[shift.shiftType]} 근무조({shift.shiftDate})를 마감합니다. 기한 안에는 다른 결과로 바꿀 수 있습니다.
      </ConfirmDialog>
    </Stack>
  )
}
