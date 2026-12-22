import styled from '@emotion/styled'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  fetchOpenRejectedOriginal,
  useMechanicActionByIdMutation,
  useMechanicCancelMutation,
  useMechanicConfirmMutation,
  useMechanicDirectionMutation,
  useMechanicRereadMutation,
  useMyDocumentQuery,
  useWithdrawMutation,
} from '@/api/queries'
import { DirectionLabel } from '@/components/ui/Badge'
import { Button, LinkButton } from '@/components/ui/Button'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Icon } from '@/components/ui/Icon'
import { ErrorState, errorMessage, Loading, Spinner } from '@/components/ui/States'
import { toast } from '@/components/ui/Toast'
import { formatDateTime, formatNumber, formatWon } from '@/lib/format'
import {
  DIRECTION_LABEL,
  DOC_STATUS_LABEL,
  READ_STATUS_LABEL,
  type DocumentDetail,
  type SamePhotoDocument,
} from '@/types/domain'
import { BackLink, MobileLead, MobileTitle, Notice, Panel, Stack } from './mobileUi'
import { RetakeRequest } from './RetakeRequest'

/** 차량 슬라이드 사이 간격(px). 넘긴 자리 계산에도 씀 */
const SLIDE_GAP = 12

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
  ${({ theme }) => theme.typography.caption}
  font-weight: ${({ $state }) => ($state === 'current' ? 700 : 400)};
  color: ${({ theme, $state }) => ($state === 'todo' ? theme.colors.textMuted : theme.colors.text)};
  text-align: center;

  span {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    ${({ theme }) => theme.typography.label}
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
    ${({ theme }) => theme.typography.caption}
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
    ${({ theme }) => theme.typography.sectionTitle}
    color: ${({ theme }) => theme.colors.text};
  }

  small {
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
  }
`

const TitleRow = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
`

const PhotoLink = styled.button`
  flex: none;
  margin-top: 6px;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.primary};
  cursor: pointer;
`

/** AI가 읽었어요 + 남은 시간 */
const TimerBar = styled.div<{ $late: boolean }>`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 14px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme, $late }) => ($late ? theme.status.warning.bg : theme.status.info.bg)};
  color: ${({ theme, $late }) => ($late ? theme.status.warning.fg : theme.status.info.fg)};
  ${({ theme }) => theme.typography.body}

  b {
    ${({ theme }) => theme.typography.sectionTitle}
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
`

/** 차량(출고)·거래처(입고) 카드 */
const Subject = styled.section<{ $unknown: boolean }>`
  padding: 14px 16px;
  border: 2px solid ${({ theme, $unknown }) => ($unknown ? theme.status.danger.border : theme.colors.primary)};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: #fff;

  p {
    margin: 0;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
  }

  p b {
    color: ${({ theme }) => theme.colors.text};
  }

  strong {
    display: block;
    margin: 6px 0 4px;
    ${({ theme }) => theme.typography.mobileTitle}
    color: ${({ theme, $unknown }) => ($unknown ? theme.status.danger.fg : theme.colors.text)};
  }

  span {
    ${({ theme }) => theme.typography.body}
    color: ${({ theme }) => theme.colors.textBody};
  }
`

const Guide = styled.p`
  margin: 0;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textBody};

  b {
    color: ${({ theme }) => theme.colors.text};
  }
`

const Items = styled.ul`
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 4px 16px;
  list-style: none;
  border-radius: ${({ theme }) => theme.radius.lg};
  background: #fff;
  border: 1px solid ${({ theme }) => theme.colors.border};
`

const Item = styled.li`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 0;

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.border};
  }

  div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  strong {
    ${({ theme }) => theme.typography.rowTitle}
    color: ${({ theme }) => theme.colors.text};
  }

  small {
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }

  b {
    ${({ theme }) => theme.typography.sectionTitle}
    color: ${({ theme }) => theme.colors.text};
    white-space: nowrap;
  }
`

/** 구분 오류 안내(M-05): 안내 문구 + 구분 바꾸기 버튼 */
const Mismatch = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.status.warning.bg};
  color: ${({ theme }) => theme.status.warning.fg};
  ${({ theme }) => theme.typography.bodySub}

  p {
    display: flex;
    gap: 8px;
    margin: 0;
  }

  p svg {
    flex-shrink: 0;
    margin-top: 1px;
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

  /* 차량이 여러 대일 때 '모두 확인'은 한 줄을 다 씀 */
  & > .all {
    grid-column: 1 / -1;
  }
`

/** 차량 넘기기: 이전 · 차량 n / N + 점 · 다음 */
const SlideNav = styled.div`
  display: grid;
  grid-template-columns: 48px 1fr 48px;
  align-items: center;
  gap: 8px;
`

const NavButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  padding: 0;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: #fff;
  color: ${({ theme }) => theme.colors.text};
  cursor: pointer;

  &:disabled {
    color: ${({ theme }) => theme.colors.textMuted};
    background: ${({ theme }) => theme.colors.surface};
    cursor: default;
  }
`

const SlideCount = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};

  b {
    color: ${({ theme }) => theme.colors.text};
  }
`

const Dots = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 2px;
`

/** 누르는 범위는 넉넉히, 보이는 점은 작게. 확인한 차량은 초록 */
const Dot = styled.button<{ $active: boolean; $checked: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;

  &::after {
    content: '';
    width: ${({ $active }) => ($active ? '18px' : '8px')};
    height: 8px;
    border-radius: 4px;
    background: ${({ theme, $active, $checked }) =>
      $checked ? theme.status.success.fg : $active ? theme.colors.primary : theme.colors.border};
    transition: width 0.15s;
  }
`

/** 차량마다 한 장씩 옆으로 넘기는 칸(손가락으로 밀거나 화살표·점으로 이동) */
const Track = styled.div`
  display: flex;
  gap: ${SLIDE_GAP}px;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
`

const Slide = styled.section`
  display: flex;
  flex: 0 0 100%;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  scroll-snap-align: start;
`

/** 취소한 차량 슬라이드: 안내 + 이 차량 다시 찍기 */
const ReshootVehicle = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.status.warning.bg};

  p {
    margin: 0;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.status.warning.fg};
  }
`

/** 차량 카드 오른쪽 위: 확인함 · 관리팀 검토 중 등 */
const SlideBadge = styled.em<{ $tone: 'success' | 'muted' }>`
  float: right;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-style: normal;
  ${({ theme }) => theme.typography.caption}
  font-weight: 700;
  background: ${({ theme, $tone }) => ($tone === 'success' ? theme.status.success.bg : theme.colors.surface)};
  color: ${({ theme, $tone }) => ($tone === 'success' ? theme.status.success.fg : theme.colors.textBody)};
`

/** 확인 기한까지 남은 시간(초). 1초마다 다시 셈 */
function useRemaining(deadline: string | null) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!deadline) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [deadline])
  if (!deadline) return null
  return Math.max(0, Math.ceil((new Date(deadline).getTime() - now) / 1000))
}

/** 출고 차량 한 대(이 서류 또는 같은 사진에서 나온 다른 서류) */
type VehicleSlide = Pick<
  SamePhotoDocument,
  'id' | 'docNo' | 'status' | 'rawPlate' | 'vehicleId' | 'plateNo' | 'vehicleLabel' | 'items' | 'reshotAs'
>

/** 이 서류 + 같은 사진에서 나온 다른 서류를 서류 번호 순(사진에 적힌 차량 순서)으로 */
function vehicleSlides(doc: DocumentDetail | undefined): VehicleSlide[] {
  if (!doc) return []
  return [doc, ...(doc.samePhotoDocs ?? [])].sort((a, b) => a.id - b.id)
}


/**
 * 차량별로 '확인'을 누른 서류 id. 서버의 정비원 확인은 같은 사진의 서류를 한꺼번에 넘기므로,
 * 차량마다 누른 확인은 화면에만 두고 모든 차량을 확인하면 그때 서버로 보냄.
 * 화면을 나갔다 와도 이어서 하도록 sessionStorage에 둠(같은 사진의 첫 서류 id로 묶음)
 */
function useCheckedVehicles(groupId: number | null) {
  const key = groupId == null ? null : `mechanic.checkedVehicles.${groupId}`
  const [checked, setChecked] = useState<number[]>([])
  useEffect(() => {
    if (!key) return
    try {
      setChecked(JSON.parse(sessionStorage.getItem(key) ?? '[]'))
    } catch {
      setChecked([])
    }
  }, [key])
  const check = useCallback(
    (id: number) =>
      setChecked((prev) => {
        const next = prev.includes(id) ? prev : [...prev, id]
        if (key) sessionStorage.setItem(key, JSON.stringify(next))
        return next
      }),
    [key],
  )
  const clear = useCallback(() => {
    if (key) sessionStorage.removeItem(key)
  }, [key])
  return { checked, check, clear }
}

const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`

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
  const reread = useMechanicRereadMutation(id)
  const changeDirection = useMechanicDirectionMutation(id)
  // 차량이 여러 대일 때: 보고 있는 차량(다른 서류일 수 있음)을 취소하고, 남은 차량이 모두 확인됐으면 확인을 보냄
  const cancelById = useMechanicActionByIdMutation('cancel')
  const confirmById = useMechanicActionByIdMutation('confirm')
  const [dialog, setDialog] = useState<'cancel' | 'withdraw' | 'photo' | null>(null)
  const remaining = useRemaining(doc?.mechanicDeadlineAt ?? null)
  const confirming = doc?.readStatus === 'DONE' && doc.status === 'MECHANIC_PENDING'

  // 출고 한 장에 차량이 여러 대면 차량마다 서류가 나뉨(같은 사진). 차량마다 옆으로 넘겨 봄
  const slides = useMemo(() => vehicleSlides(doc), [doc])
  const multi = doc?.direction === 'OUT' && doc.readStatus === 'DONE' && slides.length > 1
  const { checked, check, clear } = useCheckedVehicles(multi ? slides[0].id : null)
  const trackRef = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const slideCount = slides.length

  const goTo = useCallback((i: number, smooth = true) => {
    const track = trackRef.current
    if (!track) return
    track.scrollTo({ left: i * (track.clientWidth + SLIDE_GAP), behavior: smooth ? 'smooth' : 'auto' })
    setIndex(i)
  }, [])

  // 처음 열 때 지금 서류의 차량부터 보여 줌(홈에서 둘째 차량 서류를 눌러도 그 차량부터)
  useEffect(() => {
    if (!multi) return
    goTo(Math.max(0, slides.findIndex((s) => s.id === id)), false)
    // 차량 수가 바뀔 때만(10초마다 다시 받아도 보던 자리를 지킴)
  }, [multi, slideCount, id, goTo])

  const onTrackScroll = () => {
    const track = trackRef.current
    if (!track) return
    setIndex(Math.round(track.scrollLeft / (track.clientWidth + SLIDE_GAP)))
  }

  // 기한이 지나면 서버가 관리팀 검토로 넘기므로 상태를 다시 받음
  useEffect(() => {
    if (confirming && remaining === 0) refetch()
  }, [confirming, remaining, refetch])

  if (isPending) return <Loading />
  if (error || !doc) return <ErrorState error={error} onRetry={refetch} />

  const reading = doc.readStatus === 'WAITING' || doc.readStatus === 'READING'
  const states = stepStates(doc)
  const isIn = doc.direction === 'IN'

  /** 확인을 기다리는 차량(이미 관리팀에 넘어간 차량은 빠짐) */
  const pendingSlides = slides.filter((s) => s.status === 'MECHANIC_PENDING')
  const current = multi ? slides[Math.min(index, slides.length - 1)] : undefined
  const currentChecked = current ? checked.includes(current.id) : false

  // 서버로 보냄: 같은 사진의 확인 대기 서류(차량)가 모두 관리팀 검토로 넘어감
  const onConfirm = async () => {
    try {
      await confirm.mutateAsync(undefined)
      clear()
      toast(
        multi
          ? `차량 ${pendingSlides.length}대를 확인했습니다. 관리팀 검토로 넘어갔습니다.`
          : '확인했습니다. 관리팀 검토로 넘어갔습니다.',
      )
      navigate('/mechanic', { replace: true })
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  // 차량이 여러 대일 때 '확인': 보고 있는 차량만 확인함으로 표시하고 다음 차량으로. 마지막 차량이면 서버로 보냄
  const onConfirmVehicle = () => {
    if (!current) return
    const left = pendingSlides.filter((s) => s.id !== current.id && !checked.includes(s.id))
    if (left.length === 0) {
      check(current.id)
      onConfirm()
      return
    }
    check(current.id)
    toast(`${current.plateNo ?? '차량 미확인'} 확인했어요. 남은 차량 ${left.length}대`)
    const next = slides.findIndex((s, i) => i > index && left.some((l) => l.id === s.id))
    goTo(next >= 0 ? next : slides.findIndex((s) => s.id === left[0].id))
  }

  // 차량이 여러 대일 때 '취소': 보고 있는 차량 한 대만 취소하고, 가장 가까운 확인 안 한 차량으로 넘어감
  const onCancelVehicle = async () => {
    if (!current) return
    const plate = current.plateNo ?? '차량 미확인'
    const left = pendingSlides.filter((s) => s.id !== current.id)
    try {
      await cancelById.mutateAsync(current.id)
      setDialog(null)
      if (left.length === 0) {
        // 확인할 차량이 더 없으면 취소한 차량에 머물러 바로 다시 찍을 수 있게 함
        clear()
        toast(`${plate} 차량을 취소했습니다. 이 차량만 다시 찍을 수 있어요.`, 'warning')
        navigate(`/mechanic/documents/${current.id}`, { replace: true })
        return
      }
      const unchecked = left.filter((s) => !checked.includes(s.id))
      if (unchecked.length === 0) {
        // 남은 차량을 모두 확인함으로 표시해 뒀으면 바로 관리팀으로 넘김
        await confirmById.mutateAsync(left[0].id)
        clear()
        toast(`${plate} 차량을 빼고 ${left.length}대를 확인했습니다. 관리팀 검토로 넘어갔습니다.`)
        navigate('/mechanic', { replace: true })
        return
      }
      const at = slides.findIndex((s) => s.id === current.id)
      const pos = (s: VehicleSlide) => slides.findIndex((x) => x.id === s.id)
      // 거리가 같으면 뒤쪽 차량 먼저(넘겨 가며 보던 방향)
      const nearest = [...unchecked].sort(
        (a, b) => Math.abs(pos(a) - at) - Math.abs(pos(b) - at) || pos(b) - pos(a),
      )[0]
      toast(`${plate} 차량을 취소했어요. 남은 차량 ${left.length}대`, 'warning')
      navigate(`/mechanic/documents/${nearest.id}`, { replace: true })
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  const onCancel = async () => {
    try {
      await cancel.mutateAsync(undefined)
      // 반려 문서를 다시 찍은 문서였다면, 다시 열린 반려 문서와 이어서 찍게 함(근무조 날짜도 물려받음)
      const original = doc.reshootOfId ? await fetchOpenRejectedOriginal(doc.reshootOfId) : null
      setDialog(null)
      toast('취소했습니다. 다시 찍어 주세요.', 'warning')
      navigate(`/mechanic/register/${doc.direction}${original ? `?reshoot=${original.id}` : ''}`, { replace: true })
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  // 취소하지 않고 이미 찍은 사진을 다시 읽음. 이 화면이 그대로 판독 중으로 바뀜
  const onReread = async () => {
    try {
      await reread.mutateAsync(undefined)
      setDialog(null)
      toast('AI가 사진을 다시 읽고 있습니다.')
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  // 문서종류로 짐작한 구분과 등록한 구분이 다를 때 짐작한 쪽으로 바꿈. 서버가 부품을 처음부터 다시 맞춤
  const onChangeDirection = async () => {
    const next = isIn ? 'OUT' : 'IN'
    try {
      await changeDirection.mutateAsync(next)
      toast(`${DIRECTION_LABEL[next]}로 바꿨습니다. 내용을 다시 확인해 주세요.`)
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
  /** AI 판독이 재촬영을 요구했는데 아직 처리하지 않음(반려처럼 다시 찍거나 등록 취소) */
  const openRetake = doc.status === 'MECHANIC_PENDING' && Boolean(doc.retakeReason)
  const reshoot = () => navigate(`/mechanic/register/${doc.direction}?reshoot=${doc.id}`)

  const dialogs = (
    <>
      <Dialog
        open={dialog === 'cancel' && multi}
        title={`이 차량(${current?.plateNo ?? '차량 미확인'})만 취소할까요?`}
        onClose={() => setDialog(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              닫기
            </Button>
            <Button
              variant="danger"
              loading={cancelById.isPending || confirmById.isPending}
              onClick={onCancelVehicle}
            >
              이 차량 취소
            </Button>
          </>
        }
      >
        이 차량의 문서만 취소되어 재고에 반영되지 않습니다. 같은 사진의 다른 차량은 그대로 남고, 취소한 뒤 확인하지
        않은 가장 가까운 차량으로 넘어갑니다. 취소한 차량은 나중에 <b>그 차량만 다시 찍을</b> 수 있어요.
      </Dialog>
      <Dialog
        open={dialog === 'cancel' && !multi}
        title="이 문서를 취소하고 다시 찍을까요?"
        onClose={() => setDialog(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              닫기
            </Button>
            <Button variant="secondary" loading={reread.isPending} disabled={cancel.isPending} onClick={onReread}>
              재판독
            </Button>
            <Button variant="danger" loading={cancel.isPending} disabled={reread.isPending} onClick={onCancel}>
              취소하고 다시 찍기
            </Button>
          </>
        }
      >
        이 문서는 취소 상태가 되어 재고에 반영되지 않습니다. 촬영 화면으로 이동합니다.
        <br />
        사진은 괜찮은데 잘못 읽었다면 <b>재판독</b>으로 같은 사진을 다시 읽을 수 있습니다.
      </Dialog>
      <ConfirmDialog
        open={dialog === 'withdraw'}
        title={openRetake ? '이 문서의 등록을 취소할까요?' : '반려된 문서의 등록을 취소할까요?'}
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
    </>
  )

  // 판독이 다시 찍기를 요청한 문서는 읽은 내용이 없으므로 진행 단계·품목 대신 다시 찍기 화면만 보여 줌
  if (openRetake) {
    return (
      <Stack>
        <BackLink to="/mechanic">
          <Icon name="chevronLeft" size={18} />홈
        </BackLink>
        <RetakeRequest
          doc={doc}
          onReshoot={reshoot}
          onWithdraw={() => setDialog('withdraw')}
          onPhoto={() => setDialog('photo')}
        />
        {dialogs}
      </Stack>
    )
  }

  return (
    <Stack>
      <BackLink to="/mechanic">
        <Icon name="chevronLeft" size={18} />홈
      </BackLink>
      <TitleRow>
        <div>
          <MobileTitle>
            <DirectionLabel direction={doc.direction} /> {doc.docType}
          </MobileTitle>
          <MobileLead>
            {doc.docNo} · {formatDateTime(doc.registeredAt)} 등록
          </MobileLead>
        </div>
        {confirming && doc.photoUrl && (
          <PhotoLink type="button" onClick={() => setDialog('photo')}>
            원본 사진 보기
          </PhotoLink>
        )}
      </TitleRow>

      {!confirming && (
        <>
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
        </>
      )}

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

      {doc.readStatus === 'FAILED' && !doc.retakeReason && (
        <>
          <Notice $tone="warning">
            <Icon name="alertCircle" size={16} />
            서류를 읽지 못했습니다. 흐리거나 잘린 사진이면 다시 찍어 주세요. 사진에 문제가 없으면 관리팀으로 넘기면
            관리팀이 직접 입력합니다.
          </Notice>
          {doc.status === 'MECHANIC_PENDING' && (
            <ActionBar>
              <Button size="lg" variant="danger" onClick={() => setDialog('cancel')}>
                취소 · 다시 찍기
              </Button>
              <Button size="lg" variant="primary" icon="check" loading={confirm.isPending} onClick={onConfirm}>
                관리팀으로 넘기기
              </Button>
            </ActionBar>
          )}
        </>
      )}

      {confirming && (
        <TimerBar $late={remaining === 0} role="status">
          <span>
            {remaining === 0
              ? '확인 시간이 지났어요'
              : multi
                ? `차량 ${slides.length}대를 읽었어요. 넘겨 가며 확인해 주세요`
                : 'AI가 읽었어요. 확인해 주세요'}
          </span>
          {remaining != null && <b>{remaining === 0 ? '관리팀으로' : `${mmss(remaining)} 남음`}</b>}
        </TimerBar>
      )}

      {confirming && doc.directionMismatch && (
        <Mismatch role="alert">
          <p>
            <Icon name="alertCircle" size={16} />
            <span>
              서류가 <b>‘{doc.docType}’</b>라서 <b>{DIRECTION_LABEL[isIn ? 'OUT' : 'IN']}</b> 서류로 보여요. 지금은{' '}
              <b>{DIRECTION_LABEL[doc.direction]}</b>로 등록돼 있어요.
            </span>
          </p>
          <Button
            variant="secondary"
            icon="refresh"
            loading={changeDirection.isPending}
            disabled={confirm.isPending}
            onClick={onChangeDirection}
          >
            {DIRECTION_LABEL[isIn ? 'OUT' : 'IN']}로 바꾸기
          </Button>
        </Mismatch>
      )}

      {doc.readStatus === 'DONE' && (
        <>
          {isIn ? (
            <Subject $unknown={!doc.vendorName} aria-label="거래처">
              <p>
                거래처 · 서류에 적힌 이름 <b>‘{doc.rawVendor ?? '-'}’</b>
              </p>
              <strong>{doc.vendorId ? doc.vendorName : '거래처 미확인'}</strong>
              <span>서류 일자 {doc.docDate ?? '-'}</span>
            </Subject>
          ) : multi ? (
            <>
              <SlideNav>
                <NavButton type="button" aria-label="이전 차량" disabled={index === 0} onClick={() => goTo(index - 1)}>
                  <Icon name="chevronLeft" size={20} />
                </NavButton>
                <SlideCount>
                  <span>
                    <b>차량 {index + 1}</b> / {slides.length}대
                    {confirming &&
                      ` · 확인 ${pendingSlides.filter((s) => checked.includes(s.id)).length}/${pendingSlides.length}`}
                  </span>
                  <Dots role="tablist" aria-label="차량 고르기">
                    {slides.map((s, i) => (
                      <Dot
                        key={s.id}
                        type="button"
                        role="tab"
                        aria-selected={i === index}
                        aria-label={`차량 ${i + 1} ${s.plateNo ?? '차량 미확인'}${checked.includes(s.id) ? ' 확인함' : ''}`}
                        $active={i === index}
                        $checked={confirming && checked.includes(s.id)}
                        onClick={() => goTo(i)}
                      />
                    ))}
                  </Dots>
                </SlideCount>
                <NavButton
                  type="button"
                  aria-label="다음 차량"
                  disabled={index >= slides.length - 1}
                  onClick={() => goTo(index + 1)}
                >
                  <Icon name="chevronRight" size={20} />
                </NavButton>
              </SlideNav>
              <Track ref={trackRef} onScroll={onTrackScroll} aria-label="차량별 부품">
                {slides.map((s, i) => (
                  <Slide key={s.id} aria-label={`차량 ${i + 1} / ${slides.length}`} aria-hidden={i !== index}>
                    <VehicleCard
                      slide={s}
                      badge={
                        s.status !== 'MECHANIC_PENDING' ? (
                          <SlideBadge $tone="muted">{DOC_STATUS_LABEL[s.status]}</SlideBadge>
                        ) : checked.includes(s.id) ? (
                          <SlideBadge $tone="success">
                            <Icon name="check" size={13} />
                            확인함
                          </SlideBadge>
                        ) : null
                      }
                    />
                    <ItemList items={s.items} isIn={false} />
                    {/* 확인 중에는 다시 찍기 버튼이 아래 버튼줄에 있음(스크롤하지 않아도 보이게) */}
                    {s.status === 'MECHANIC_CANCELLED' &&
                      (s.reshotAs ? (
                        !confirming && (
                          <LinkButton to={`/mechanic/documents/${s.reshotAs.id}`} size="lg" icon="chevronRight" block>
                            다시 찍은 문서 보기 · {s.reshotAs.docNo}
                          </LinkButton>
                        )
                      ) : (
                        <ReshootVehicle>
                          <p>
                            취소한 차량이에요. 같은 종이를 통째로 찍어도 <b>이 차량만</b> 새로 등록돼요.
                          </p>
                          {!confirming && (
                            <Button
                              size="lg"
                              variant="primary"
                              icon="camera"
                              block
                              onClick={() => navigate(`/mechanic/register/OUT?reshoot=${s.id}`)}
                            >
                              이 차량 다시 찍기
                            </Button>
                          )}
                        </ReshootVehicle>
                      ))}
                  </Slide>
                ))}
              </Track>
            </>
          ) : (
            <VehicleCard slide={doc} />
          )}

          {!multi && <ItemList items={doc.items} isIn={isIn} />}
        </>
      )}

      {confirming && multi && (
        <>
          <Guide>
            차량마다 부품·수량이 서류와 같으면 <b>확인</b>을 눌러 주세요. 모든 차량을 확인하면 관리팀으로 넘어가요.
            한 번에 넘기려면 <b>모두 확인</b>, 잘못 읽은 차량은 <b>이 차량 취소</b>를 눌러 주세요.
          </Guide>
          <ActionBar>
            {current?.status === 'MECHANIC_CANCELLED' ? (
              // 취소한 차량을 보는 중: 쓸 수 없는 취소·확인 대신 다시 찍기
              current.reshotAs ? (
                <LinkButton
                  className="all"
                  to={`/mechanic/documents/${current.reshotAs.id}`}
                  size="lg"
                  icon="chevronRight"
                  block
                >
                  다시 찍은 문서 보기 · {current.reshotAs.docNo}
                </LinkButton>
              ) : (
                <Button
                  className="all"
                  size="lg"
                  variant="primary"
                  icon="camera"
                  onClick={() => navigate(`/mechanic/register/OUT?reshoot=${current.id}`)}
                >
                  이 차량 다시 찍기
                </Button>
              )
            ) : (
              <>
                <Button
                  size="lg"
                  variant="danger"
                  disabled={confirm.isPending || current?.status !== 'MECHANIC_PENDING'}
                  onClick={() => setDialog('cancel')}
                >
                  이 차량 취소
                </Button>
                <Button
                  size="lg"
                  variant="primary"
                  icon="check"
                  loading={confirm.isPending}
                  disabled={currentChecked || current?.status !== 'MECHANIC_PENDING'}
                  onClick={onConfirmVehicle}
                >
                  {currentChecked ? '확인함' : '확인'}
                </Button>
              </>
            )}
            <Button
              className="all"
              size="lg"
              variant="secondary"
              icon="checkCircle"
              loading={confirm.isPending}
              onClick={onConfirm}
            >
              모두 확인 ({pendingSlides.length}대)
            </Button>
          </ActionBar>
        </>
      )}

      {confirming && !multi && (
        <>
          <Guide>
            {isIn ? '거래처' : '차량'}·부품·수량이 서류와 같으면 <b>확인</b>, 다르면 <b>취소</b> 후 다시 찍어 주세요.
            3분이 지나면 ‘정비원 미확인’으로 관리팀에 넘어가요.
          </Guide>
          <ActionBar>
            <Button size="lg" variant="danger" onClick={() => setDialog('cancel')}>
              취소 · 다시 찍기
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
              관리팀이 돌려보냈습니다. 사유: <b>{doc.rejectReason ?? '-'}</b>
              {doc.rejectResolution === 'RESHOT' && ' · 다시 찍어 새 문서로 등록했습니다.'}
              {doc.rejectResolution === 'WITHDRAWN' && ' · 등록을 취소했습니다.'}
            </span>
          </Notice>
          {openReject && (
            <ActionBar>
              <Button size="lg" variant="danger" onClick={() => setDialog('withdraw')}>
                등록 취소
              </Button>
              <Button size="lg" variant="primary" icon="camera" onClick={reshoot}>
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
            {doc.status === 'REVIEW_PENDING' && '관리팀이 검토하고 있습니다. 승인되면 재고에 반영됩니다.'}
            {doc.status === 'CONFIRMED' && '승인되어 재고에 반영됐습니다.'}
            {doc.status === 'MECHANIC_CANCELLED' && '취소된 문서입니다. 재고에 반영되지 않습니다.'}
          </span>
        </Notice>
      )}

      {dialogs}
    </Stack>
  )
}

/** 출고 차량 카드: 서류에 적힌 번호 → 연결된 차량 */
function VehicleCard({ slide, badge }: { slide: VehicleSlide; badge?: ReactNode }) {
  return (
    <Subject $unknown={!slide.vehicleId} aria-label="차량">
      {badge}
      <p>
        차량 · 서류에 적힌 번호 <b>‘{slide.rawPlate ?? '-'}’</b>
      </p>
      <strong>{slide.vehicleId ? slide.plateNo : '차량 미확인'}</strong>
      <span>
        {slide.vehicleId ? (slide.vehicleLabel ?? '-') : '등록된 차량과 맞지 않아요. 다르면 취소 후 다시 찍어 주세요.'}
      </span>
    </Subject>
  )
}

/** AI가 읽은 부품 목록 */
function ItemList({ items, isIn }: { items: DocumentDetail['items']; isIn: boolean }) {
  return (
    <Items aria-label="AI가 읽은 부품">
      {items.map((item) => (
        <Item key={item.id}>
          <div>
            <strong>{item.partName ?? item.partKind ?? item.rawName}</strong>
            <small>
              서류 표기: {item.rawName}
              {isIn && ` · 단가 ${formatWon(item.unitPrice)}`}
            </small>
          </div>
          <b>{item.quantity == null ? '수량 ?' : `${formatNumber(item.quantity)}`}</b>
        </Item>
      ))}
      {items.length === 0 && (
        <Item>
          <small>읽은 부품이 없습니다.</small>
        </Item>
      )}
    </Items>
  )
}
