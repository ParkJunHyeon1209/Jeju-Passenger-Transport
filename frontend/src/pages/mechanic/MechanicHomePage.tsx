import styled from '@emotion/styled'
import { Link } from 'react-router'
import { useCurrentShiftQuery, useMyRejectedQuery, useStockAlertsQuery } from '@/api/queries'
import { REFETCH_INTERVAL } from '@/api/queryClient'
import { Badge, DirectionLabel } from '@/components/ui/Badge'
import { Icon } from '@/components/ui/Icon'
import { EmptyState, Loading } from '@/components/ui/States'
import { useAuthStore } from '@/stores/useAuthStore'
import { formatDateLong, formatDateTime } from '@/lib/format'
import { CLOSING_RESULT_LABEL, SHIFT_LABEL } from '@/types/domain'
import { ClosingButtons } from './ClosingButtons'
import { MobileLead, MobileTitle, Panel, PanelHead, RowLink, RowText, Stack } from './mobileUi'

/** 제목 아래 구분선. 바로 아래 목록 줄과 같은 선 */
const DividedHead = styled(PanelHead)`
  margin-bottom: 0;
  padding-bottom: 12px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.border};
`

/** 문서 제목: 구분(출고·입고)과 서류 이름을 같은 크기로 */
const DocTitle = styled.strong`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  ${({ theme }) => theme.typography.rowTitle}
  color: ${({ theme }) => theme.colors.text};

  > span {
    font-size: inherit;
  }
`

/** 오른쪽 끝 화살표: 눌러서 문서로 들어감 */
const RowAction = styled.span`
  display: inline-flex;
  margin-left: auto;
  flex-shrink: 0;
  color: ${({ theme }) => theme.colors.textMuted};
`

/** 섹션 제목 옆 건수 */
const HeadCount = styled.span`
  ${({ theme }) => theme.typography.rowTitle}
  color: ${({ theme }) => theme.status.warning.fg};
`

const RegisterGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
`

const RegisterTile = styled(Link, { shouldForwardProp: (prop) => !prop.startsWith('$') })<{ $direction: 'IN' | 'OUT' }>`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  min-height: 140px;
  padding: 18px 16px;
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme, $direction }) => ($direction === 'IN' ? theme.chart.in : theme.chart.outStrong)};
  color: #fff;
  box-shadow: ${({ theme }) => theme.shadow.card};

  &:active {
    transform: scale(0.98);
  }

  strong {
    ${({ theme }) => theme.typography.sectionTitle}
  }

  small {
    ${({ theme }) => theme.typography.bodySub}
    color: inherit;
  }
`

const TileIcon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.2);
`

const Figures = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-bottom: 12px;
`

const Figure = styled.div<{ $alert?: boolean }>`
  padding: 10px 12px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme, $alert }) => ($alert ? theme.status.warning.bg : theme.colors.surfaceSoft)};

  span {
    display: block;
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }

  strong {
    ${({ theme }) => theme.typography.sectionTitle}
    color: ${({ theme, $alert }) => ($alert ? theme.status.warning.fg : theme.colors.text)};
  }
`

/** 다시 찍어야 하는 까닭 한 줄(누가 요청했는지 + 사유, 길면 말줄임) */
const Reason = styled.small`
  display: block;
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: ${({ theme }) => theme.status.warning.fg} !important;

  b {
    margin-right: 4px;
    font-weight: 700;
  }
`

/** 다시 찍으라고 한 쪽과 사유: AI 판독(재촬영 요구) 또는 관리팀 반려 */
const retakeSource = (d: { retakeReason?: string | null; rejectReason: string | null }) =>
  d.retakeReason
    ? { label: 'AI 판독', reason: d.retakeReason }
    : { label: '관리팀 반려', reason: d.rejectReason ?? '-' }

export function MechanicHomePage() {
  const user = useAuthStore((s) => s.user)
  const shift = useCurrentShiftQuery()
  const rejected = useMyRejectedQuery()
  const lowStocks = useStockAlertsQuery(REFETCH_INTERVAL.mechanicStock)

  // 다시 찍거나 등록 취소해야 할 문서: 관리팀 반려 + AI 판독의 재촬영 요구(둘 다 근무조 마감을 막음)
  const rejectedDocs = rejected.data ?? []
  const negative = lowStocks.data?.filter((s) => s.status === 'NEGATIVE').length ?? 0
  const shortage = lowStocks.data?.filter((s) => s.status === 'SHORTAGE').length ?? 0

  return (
    <Stack>
      <div>
        <MobileTitle>{user?.name} 님, 안녕하세요</MobileTitle>
        <MobileLead>
          {formatDateLong(new Date())}
          {shift.data && ` · ${SHIFT_LABEL[shift.data.shiftType]} ${shift.data.shiftTime}`}
        </MobileLead>
      </div>

      <RegisterGrid>
        <RegisterTile to="/mechanic/register/IN" $direction="IN">
          <TileIcon>
            <Icon name="boxIn" size={26} />
          </TileIcon>
          <strong>입고 등록</strong>
          <small>거래명세서·영수증 촬영</small>
        </RegisterTile>
        <RegisterTile to="/mechanic/register/OUT" $direction="OUT">
          <TileIcon>
            <Icon name="boxOut" size={26} />
          </TileIcon>
          <strong>출고 등록</strong>
          <small>정비일지 촬영</small>
        </RegisterTile>
      </RegisterGrid>

      <Panel aria-labelledby="rejected-title">
        <DividedHead>
          <h2 id="rejected-title">다시 찍어야 할 문서</h2>
          {rejectedDocs.length > 0 && <HeadCount>{rejectedDocs.length}건</HeadCount>}
        </DividedHead>
        {rejected.isPending ? (
          <Loading />
        ) : rejectedDocs.length === 0 ? (
          <EmptyState>다시 찍어야 할 문서가 없습니다.</EmptyState>
        ) : (
          rejectedDocs.map((d) => {
            const source = retakeSource(d)
            return (
            <RowLink key={d.id} to={`/mechanic/documents/${d.id}`}>
              <RowText>
                <DocTitle>
                  <DirectionLabel direction={d.direction} /> {d.docType}
                </DocTitle>
                <small>
                  {d.docNo} · {formatDateTime(d.registeredAt)}
                </small>
                <Reason>
                  <b>{source.label}</b>
                  {source.reason}
                </Reason>
              </RowText>
              <RowAction aria-hidden="true">
                <Icon name="chevronRight" size={20} />
              </RowAction>
            </RowLink>
            )
          })
        )}
      </Panel>

      <Panel aria-labelledby="closing-title">
        <PanelHead>
          <h2 id="closing-title">
            근무조 마감 <Link to="/mechanic/closing">자세히</Link>
          </h2>
          {shift.data?.result ? (
            <Badge tone="success" icon="checkCircle">
              {CLOSING_RESULT_LABEL[shift.data.result]}
            </Badge>
          ) : (
            <Badge tone="warning" icon="clock">
              마감 전
            </Badge>
          )}
        </PanelHead>
        {shift.data && (
          <Figures>
            <Figure>
              <span>오늘 출고 등록</span>
              <strong>{shift.data.outCount}건</strong>
            </Figure>
            <Figure $alert={shift.data.openRejectedCount + shift.data.openRetakeCount > 0}>
              <span>다시 찍을 문서</span>
              <strong>{shift.data.openRejectedCount + shift.data.openRetakeCount}건</strong>
            </Figure>
          </Figures>
        )}
        {shift.data && <ClosingButtons shift={shift.data} />}
      </Panel>

      <Panel aria-labelledby="stock-title">
        <PanelHead>
          <h2 id="stock-title">부족·음수 재고</h2>
          <Link to="/mechanic/stock">표로 보기</Link>
        </PanelHead>
        <Figures>
          <Figure $alert={negative > 0}>
            <span>음수 재고</span>
            <strong>{negative}품목</strong>
          </Figure>
          <Figure>
            <span>부족 재고</span>
            <strong>{shortage}품목</strong>
          </Figure>
        </Figures>
      </Panel>
    </Stack>
  )
}
