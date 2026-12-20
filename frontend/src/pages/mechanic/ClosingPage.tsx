import { closingBlockedReason, closingWindow, formatKst, useNow } from '@/lib/closing'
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
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
  }

  dd {
    margin: 8px 0 0;
    ${({ theme }) => theme.typography.sectionTitle}
    color: ${({ theme }) => theme.colors.text};
  }

  .alert {
    background: ${({ theme }) => theme.status.warning.bg};
  }

  .alert dd {
    color: ${({ theme }) => theme.status.warning.fg};
  }
`

/** 남는 높이를 채워 안내 상자를 하단 탭바 바로 위에 붙임. 내용이 화면보다 길면 그대로 이어짐 */
const Page = styled(Stack)`
  flex: 1;
`

const BottomNotice = styled(Notice)`
  margin-top: auto;
`

/** 따옴표로 묶은 이름이 따옴표 앞뒤에서 줄바꿈되지 않게 */
const NoWrap = styled.span`
  white-space: nowrap;
`

const Option = styled.button<{ $selected: boolean }>`
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  position: relative;
  min-height: 84px;
  padding: 16px;
  border-radius: ${({ theme }) => theme.radius.lg};
  border: 2px solid ${({ theme, $selected }) => ($selected ? theme.status.success.border : theme.chart.outStrong)};
  background: ${({ theme, $selected }) => ($selected ? theme.status.success.bg : '#fff')};
  box-shadow: ${({ theme, $selected }) => ($selected ? 'none' : `0 3px 0 ${theme.chart.outStrongHover}22, ${theme.shadow.card}`)};
  text-align: left;
  cursor: pointer;
  transition:
    transform 0.08s ease,
    box-shadow 0.08s ease,
    background 0.15s ease;

  .icon {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    color: #fff;
    background: ${({ theme, $selected }) => ($selected ? theme.status.success.fg : theme.chart.outStrong)};
  }

  .body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .go {
    position: absolute;
    top: 50%;
    right: 8px;
    transform: translateY(-50%);
    color: ${({ theme }) => theme.chart.outStrong};
  }

  strong {
    ${({ theme }) => theme.typography.sectionTitle}
    color: ${({ theme, $selected }) => ($selected ? theme.status.success.fg : theme.chart.outStrong)};
  }

  small {
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
  }

  &:not(:disabled):hover {
    background: ${({ theme }) => theme.chart.outSoft};
  }

  &:not(:disabled):active {
    transform: translateY(2px);
    box-shadow: ${({ theme }) => theme.shadow.card};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.chart.outStrong};
    outline-offset: 3px;
  }

  &:disabled {
    cursor: not-allowed;
  }

  &:disabled:not([aria-pressed='true']) {
    border-color: ${({ theme }) => theme.colors.border};
    background: ${({ theme }) => theme.colors.surface};
    box-shadow: none;

    .icon {
      background: ${({ theme }) => theme.colors.borderStrong};
    }

    strong {
      color: ${({ theme }) => theme.colors.textMuted};
    }
  }
`

const Blocked = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: ${({ theme }) => theme.typeScale.tag.size}px !important;
  font-weight: ${({ theme }) => theme.typeScale.tag.weight};
  color: ${({ theme }) => theme.status.danger.fg} !important;
`

const OPTIONS: { value: Extract<ClosingResult, 'REGISTERED_ALL' | 'NO_USAGE'>; title: string; text: string }[] = [
  { value: 'REGISTERED_ALL', title: '출고 등록 모두 완료', text: '이번 근무조에 쓴 부품을 모두 등록했습니다.' },
  { value: 'NO_USAGE', title: '쓴 부품 없음', text: '이번 근무조에는 부품을 쓰지 않았습니다.' },
]

export function ClosingPage() {
  const { data: shift, isPending, error, refetch } = useCurrentShiftQuery()
  const close = useCloseShiftMutation()
  const [choice, setChoice] = useState<ClosingResult | null>(null)
  const now = useNow()

  if (isPending) return <Loading />
  if (error || !shift) return <ErrorState error={error} onRetry={refetch} />

  const blockedReason = (value: 'REGISTERED_ALL' | 'NO_USAGE') => closingBlockedReason(shift, value, now)
  const closingTime = closingWindow(shift)

  const submit = async () => {
    if (!choice) return
    try {
      await close.mutateAsync({ shiftDate: shift.shiftDate, result: choice })
      toast(`‘${CLOSING_RESULT_LABEL[choice]}’로 마감했습니다.`)
      setChoice(null)
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  return (
    <Page>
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
          <div className={shift.openRejectedCount + shift.openRetakeCount > 0 ? 'alert' : undefined}>
            <dt>다시 찍을 문서</dt>
            <dd>{shift.openRejectedCount + shift.openRetakeCount}건</dd>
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

      {shift.openRejectedCount + shift.openRetakeCount > 0 && (
        <Notice $tone="warning">
          <Icon name="alert" size={16} />
          <span>
            관리팀이 반려했거나 AI 판독이 다시 찍기를 요청한 문서를 다시 찍거나 등록 취소해야 ‘출고 등록 모두 완료’를
            고를 수 있습니다. <Link to="/mechanic">홈에서 다시 찍어야 할 문서 보기 →</Link>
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
            <span className="icon">
              <Icon name={selected ? 'checkCircle' : 'calendarCheck'} size={24} />
            </span>
            <div className="body">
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
            {!reason && !selected && <Icon name="chevronRight" size={22} className="go" />}
          </Option>
        )
      })}

      <BottomNotice>
        <Icon name="clock" size={16} />
        <span>
          마감은 {formatKst(closingTime.opensAt)} ~ {formatKst(closingTime.closesAt)}(퇴근 1시간 전부터 다음 날 07:00 마감
          기한까지)에만 할 수 있고, 그 안에는 결과를 바꿀 수 있습니다. 기한까지 마감하지 않으면 관리팀의{' '}
          <NoWrap>‘정비원별 마감 현황’에</NoWrap> <NoWrap>‘미확인’으로</NoWrap> 표시됩니다.
        </span>
      </BottomNotice>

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
    </Page>
  )
}
