import styled from '@emotion/styled'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  useMechanicCancelMutation,
  useMechanicConfirmMutation,
  useMyDocumentQuery,
  useWithdrawMutation,
} from '@/api/queries'
import { DirectionLabel, DocStatusBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Icon } from '@/components/ui/Icon'
import { ErrorState, errorMessage, Loading, Spinner } from '@/components/ui/States'
import { toast } from '@/components/ui/Toast'
import { formatDateTime, formatNumber, formatTime, formatWon } from '@/lib/format'
import { READ_STATUS_LABEL, type DocumentDetail } from '@/types/domain'
import { BackLink, MobileLead, MobileTitle, Notice, Panel, Stack } from './mobileUi'

const Steps = styled.ol`
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
`

const Step = styled.li<{ $state: 'done' | 'current' | 'todo' }>`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: ${({ $state }) => ($state === 'current' ? 700 : 500)};
  color: ${({ theme, $state }) => ($state === 'todo' ? theme.colors.textMuted : theme.colors.text)};
  text-align: center;

  span {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    font-size: 13px;
    font-weight: 700;
    background: ${({ theme, $state }) =>
      $state === 'done' ? theme.status.success.fg : $state === 'current' ? theme.colors.primary : theme.colors.border};
    color: ${({ $state }) => ($state === 'todo' ? '#8a96a3' : '#fff')};
  }
`

const Thumb = styled.button`
  position: relative;
  display: block;
  width: 100%;
  padding: 0;
  border: none;
  border-radius: ${({ theme }) => theme.radius.md};
  overflow: hidden;
  background: #000;

  img {
    display: block;
    width: 100%;
    height: 160px;
    object-fit: cover;
    opacity: 0.92;
  }

  span {
    position: absolute;
    right: 8px;
    bottom: 8px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 8px;
    border-radius: 6px;
    background: rgba(0, 0, 0, 0.6);
    color: #fff;
    font-size: 12px;
  }
`

const Reading = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 24px 8px;
  text-align: center;

  strong {
    font-size: 17px;
  }

  small {
    font-size: 13px;
    color: ${({ theme }) => theme.colors.textSub};
  }
`

const Meta = styled.dl`
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 6px 12px;
  margin: 0 0 12px;
  font-size: 14px;

  dt {
    color: ${({ theme }) => theme.colors.textSub};
  }

  dd {
    margin: 0;
    font-weight: 600;
  }
`

const Items = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 8px;
`

const Item = styled.li`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.colors.surface};

  div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  strong {
    font-size: 15px;
  }

  small {
    font-size: 12px;
    color: ${({ theme }) => theme.colors.textSub};
  }

  b {
    font-size: 18px;
    white-space: nowrap;
  }
`

const ActionBar = styled.div`
  position: sticky;
  bottom: 76px;
  display: grid;
  grid-template-columns: 1fr 2fr;
  gap: 8px;
  padding: 12px 0 4px;
  background: ${({ theme }) => theme.colors.surface};
`

function stepStates(doc: DocumentDetail) {
  const reading = doc.readStatus === 'WAITING' || doc.readStatus === 'READING'
  if (reading) return ['done', 'current', 'todo', 'todo'] as const
  if (doc.status === 'MECHANIC_PENDING') return ['done', 'done', 'current', 'todo'] as const
  if (doc.status === 'REVIEW_PENDING') return ['done', 'done', 'done', 'current'] as const
  return ['done', 'done', 'done', 'done'] as const
}

export function MechanicDocumentPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const { data: doc, isPending, error, refetch } = useMyDocumentQuery(id)
  const confirm = useMechanicConfirmMutation(id)
  const cancel = useMechanicCancelMutation(id)
  const withdraw = useWithdrawMutation(id)
  const [dialog, setDialog] = useState<'cancel' | 'withdraw' | 'photo' | null>(null)

  if (isPending) return <Loading />
  if (error || !doc) return <ErrorState error={error} onRetry={refetch} />

  const reading = doc.readStatus === 'WAITING' || doc.readStatus === 'READING'
  const states = stepStates(doc)
  const isIn = doc.direction === 'IN'

  const onConfirm = async () => {
    try {
      await confirm.mutateAsync(undefined)
      toast('확인했습니다. 관리팀 검토로 넘어갔습니다.')
      navigate('/mechanic', { replace: true })
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  const onCancel = async () => {
    try {
      await cancel.mutateAsync(undefined)
      setDialog(null)
      toast('취소했습니다. 다시 찍어 주세요.', 'warning')
      navigate(`/mechanic/register/${doc.direction}`, { replace: true })
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  const onWithdraw = async () => {
    try {
      await withdraw.mutateAsync(undefined)
      setDialog(null)
      toast('등록을 취소했습니다.', 'warning')
      navigate('/mechanic', { replace: true })
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  const openReject = doc.status === 'REJECTED' && !doc.rejectResolution

  return (
    <Stack>
      <BackLink to="/mechanic">
        <Icon name="chevronLeft" size={18} />홈
      </BackLink>
      <div>
        <MobileTitle>
          <DirectionLabel direction={doc.direction} /> {doc.docType}
        </MobileTitle>
        <MobileLead>
          {doc.docNo} · {formatDateTime(doc.registeredAt)} 등록
        </MobileLead>
      </div>

      <Steps aria-label="진행 단계">
        {['등록', 'AI 판독', '내 확인', '관리팀 검토'].map((label, i) => (
          <Step key={label} $state={states[i]} aria-current={states[i] === 'current' ? 'step' : undefined}>
            <span>{states[i] === 'done' ? <Icon name="check" size={15} /> : i + 1}</span>
            {label}
          </Step>
        ))}
      </Steps>

      <Thumb type="button" onClick={() => setDialog('photo')} aria-label="원본 사진 크게 보기">
        {doc.photoUrl && <img src={doc.photoUrl} alt="" />}
        <span>
          <Icon name="zoom" size={14} />
          원본 보기
        </span>
      </Thumb>

      {reading && (
        <Panel>
          <Reading role="status">
            <Spinner $size={36} />
            <strong>{READ_STATUS_LABEL[doc.readStatus]}</strong>
            <small>
              AI가 서류를 읽고 있습니다. 화면을 닫아도 계속 진행됩니다.
              <br />
              판독이 끝나고 3분 안에 확인하지 않으면 자동으로 관리팀 검토로 넘어갑니다.
            </small>
          </Reading>
        </Panel>
      )}

      {doc.readStatus === 'FAILED' && (
        <>
          <Notice $tone="danger">
            <Icon name="alertCircle" size={16} />
            서류를 읽지 못했습니다. 흐리거나 잘린 사진일 수 있으니 다시 찍어 주세요.
          </Notice>
          {doc.status === 'MECHANIC_PENDING' && (
            <Button variant="primary" size="lg" block icon="camera" onClick={() => setDialog('cancel')}>
              다시 촬영
            </Button>
          )}
        </>
      )}

      {doc.readStatus === 'DONE' && (
        <Panel aria-labelledby="result-title">
          <h2 id="result-title" style={{ margin: '0 0 12px', fontSize: 16 }}>
            AI가 읽은 내용
          </h2>
          <Meta>
            {isIn ? (
              <>
                <dt>거래처</dt>
                <dd>{doc.vendorName ?? '-'}</dd>
              </>
            ) : (
              <>
                <dt>차량번호</dt>
                <dd>
                  {doc.plateNo ?? '-'} {doc.vehicleLabel && <small>({doc.vehicleLabel})</small>}
                </dd>
              </>
            )}
            <dt>서류 일자</dt>
            <dd>{doc.docDate}</dd>
          </Meta>
          <Items>
            {doc.items.map((item) => (
              <Item key={item.id}>
                <div>
                  <strong>{item.partKind ?? item.rawName}</strong>
                  <small>
                    서류 표기: {item.rawName}
                    {isIn && ` · 단가 ${formatWon(item.unitPrice)}`}
                  </small>
                </div>
                <b>{item.quantity == null ? '수량 ?' : `${formatNumber(item.quantity)}`}</b>
              </Item>
            ))}
          </Items>
        </Panel>
      )}

      {doc.readStatus === 'DONE' && doc.status === 'MECHANIC_PENDING' && (
        <>
          <Notice>
            <Icon name="alertCircle" size={16} />
            <span>
              서류와 같으면 <b>확인</b>을, 틀렸으면 <b>취소</b> 후 다시 찍어 주세요. 정비원은 항목을 고치지 않습니다.
              {' '}
              {doc.mechanicDeadlineAt ? <b>{formatTime(doc.mechanicDeadlineAt)}</b> : '3분 뒤'}까지 확인하지 않으면 자동으로
              관리팀 검토로 넘어갑니다.
            </span>
          </Notice>
          <ActionBar>
            <Button size="lg" variant="danger" onClick={() => setDialog('cancel')}>
              취소
            </Button>
            <Button size="lg" variant="primary" icon="check" loading={confirm.isPending} onClick={onConfirm}>
              확인
            </Button>
          </ActionBar>
        </>
      )}

      {doc.status === 'REJECTED' && (
        <>
          <Notice $tone="warning">
            <Icon name="alertCircle" size={16} />
            <span>
              <DocStatusBadge status={doc.status} /> 관리팀이 돌려보냈습니다. 사유: <b>{doc.rejectReason ?? '-'}</b>
              {doc.rejectResolution === 'RESHOT' && ' · 다시 찍어 새 문서로 등록했습니다.'}
              {doc.rejectResolution === 'WITHDRAWN' && ' · 등록을 취소했습니다.'}
            </span>
          </Notice>
          {openReject && (
            <ActionBar>
              <Button size="lg" variant="danger" onClick={() => setDialog('withdraw')}>
                등록 취소
              </Button>
              <Button
                size="lg"
                variant="primary"
                icon="camera"
                onClick={() => navigate(`/mechanic/register/${doc.direction}?reshoot=${doc.id}`)}
              >
                다시 찍기
              </Button>
            </ActionBar>
          )}
        </>
      )}

      {doc.status !== 'MECHANIC_PENDING' && doc.status !== 'REJECTED' && !reading && (
        <Notice $tone={doc.status === 'MECHANIC_CANCELLED' ? 'warning' : 'success'}>
          <Icon name={doc.status === 'MECHANIC_CANCELLED' ? 'x' : 'checkCircle'} size={16} />
          <span>
            <DocStatusBadge status={doc.status} />{' '}
            {doc.status === 'REVIEW_PENDING' && '관리팀이 검토하고 있습니다. 승인되면 재고에 반영됩니다.'}
            {doc.status === 'CONFIRMED' && '승인되어 재고에 반영됐습니다.'}
            {doc.status === 'MECHANIC_CANCELLED' && '취소된 문서입니다. 재고에 반영되지 않습니다.'}
          </span>
        </Notice>
      )}

      <ConfirmDialog
        open={dialog === 'cancel'}
        title="이 문서를 취소하고 다시 찍을까요?"
        confirmLabel="취소하고 다시 찍기"
        confirmVariant="danger"
        loading={cancel.isPending}
        onConfirm={onCancel}
        onClose={() => setDialog(null)}
      >
        이 문서는 취소 상태가 되어 재고에 반영되지 않습니다. 촬영 화면으로 이동합니다.
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'withdraw'}
        title="반려된 문서의 등록을 취소할까요?"
        confirmLabel="등록 취소"
        confirmVariant="danger"
        loading={withdraw.isPending}
        onConfirm={onWithdraw}
        onClose={() => setDialog(null)}
      >
        다시 찍지 않고 이 문서를 없던 것으로 합니다. 재고에 반영되지 않습니다.
      </ConfirmDialog>
      <Dialog open={dialog === 'photo'} title="원본 사진" onClose={() => setDialog(null)} wide>
        {doc.photoUrl && (
          <img src={doc.photoUrl} alt={`${doc.docType} 원본 사진`} style={{ width: '100%', borderRadius: 8 }} />
        )}
      </Dialog>
    </Stack>
  )
}
