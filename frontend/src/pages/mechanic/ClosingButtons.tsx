import { closingBlockedReason, useNow } from '@/lib/closing'
import styled from '@emotion/styled'
import { useState } from 'react'
import { useCloseShiftMutation } from '@/api/queries'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { Icon } from '@/components/ui/Icon'
import { errorMessage } from '@/components/ui/States'
import { toast } from '@/components/ui/Toast'
import { formatDateTime } from '@/lib/format'
import { CLOSING_RESULT_LABEL, SHIFT_LABEL, type ClosingResult, type CurrentShift } from '@/types/domain'

const Grid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
`

const Cell = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;

  button {
    height: 56px;
    ${({ theme }) => theme.typography.rowTitle}
  }

  /* 두 번째(쓴 부품 없음)는 흰 바탕 + 남색 테두리·글자 */
  &[data-outline] button[aria-pressed='false'] {
    background: #fff;
    border-color: ${({ theme }) => theme.colors.primary};
    color: ${({ theme }) => theme.colors.primary};
  }

  &[data-outline] button[aria-pressed='false']:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.primarySoft};
  }
`

/** 고를 수 없는 이유. 정비원이 처리할 일(반려·재촬영)이면 경고색 + 아이콘, 아니면 옅은 글자 */
const Reason = styled.small<{ $action?: boolean }>`
  display: flex;
  align-items: flex-start;
  gap: 4px;
  ${({ theme }) => theme.typography.caption}
  color: ${({ theme, $action }) => ($action ? theme.status.warning.fg : theme.colors.textMuted)};

  svg {
    flex-shrink: 0;
    margin-top: 1px;
  }
`

const Chosen = styled(Reason)`
  color: ${({ theme }) => theme.status.success.fg};
`

type Choice = Extract<ClosingResult, 'REGISTERED_ALL' | 'NO_USAGE'>

const OPTIONS: { value: Choice; label: string }[] = [
  { value: 'REGISTERED_ALL', label: '출고 등록 모두 완료' },
  { value: 'NO_USAGE', label: '쓴 부품 없음' },
]

/** 근무조 마감 두 버튼(PRD M-03). 고를 수 없는 버튼은 이유를 바로 아래에 보여 줌 */
export function ClosingButtons({ shift }: { shift: CurrentShift }) {
  const close = useCloseShiftMutation()
  const [choice, setChoice] = useState<Choice | null>(null)
  const now = useNow()

  const blockedReason = (value: Choice) => closingBlockedReason(shift, value, now)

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
    <>
      <Grid>
        {OPTIONS.map((option, index) => {
          const reason = blockedReason(option.value)
          const selected = shift.result === option.value
          // 반려·재촬영 문서 때문에 막힌 경우: 정비원이 할 일이 있음
          const action =
            option.value === 'REGISTERED_ALL' && shift.openRejectedCount + shift.openRetakeCount > 0
          return (
            <Cell key={option.value} data-outline={index === 1 ? '' : undefined}>
              <Button
                block
                variant={selected ? 'secondary' : 'primary'}
                icon={selected ? 'checkCircle' : undefined}
                disabled={Boolean(reason) || selected}
                onClick={() => setChoice(option.value)}
                aria-pressed={selected}
              >
                {option.label}
              </Button>
              {selected ? (
                <Chosen>
                  <Icon name="check" size={13} />
                  마감한 결과
                </Chosen>
              ) : (
                reason && (
                  <Reason $action={action}>
                    {action && <Icon name="alert" size={13} />}
                    {reason}
                  </Reason>
                )
              )}
            </Cell>
          )
        })}
      </Grid>

      <ConfirmDialog
        open={choice !== null}
        title={choice ? `‘${CLOSING_RESULT_LABEL[choice]}’로 마감할까요?` : ''}
        confirmLabel="마감하기"
        loading={close.isPending}
        onConfirm={submit}
        onClose={() => setChoice(null)}
      >
        {SHIFT_LABEL[shift.shiftType]} 근무조({shift.shiftDate})를 마감합니다. 마감 기한({formatDateTime(shift.deadline)}) 안에는
        다른 결과로 바꿀 수 있습니다.
      </ConfirmDialog>
    </>
  )
}
