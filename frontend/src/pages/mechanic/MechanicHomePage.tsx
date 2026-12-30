import styled from '@emotion/styled'
import { Link } from 'react-router'
import { useCurrentShiftQuery, useMyRejectedQuery, useStockAlertsQuery } from '@/api/queries'
import { REFETCH_INTERVAL } from '@/api/queryClient'
import { Badge, DirectionLabel } from '@/components/ui/Badge'
import { Icon } from '@/components/ui/Icon'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState, Loading } from '@/components/ui/States'
import { useAuthStore } from '@/stores/useAuthStore'
import { formatDateTime } from '@/lib/format'
import { CLOSING_RESULT_LABEL } from '@/types/domain'
import { ClosingButtons } from './ClosingButtons'
import { MobileTitle, Panel, PanelHead, RowLink, RowText, Stack } from './mobileUi'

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
  color: ${({ theme }) => theme.colors.text};
`

/** 섹션 제목 옆 건수 */
const HeadCount = styled.span`
  && {
    ${({ theme }) => theme.typography.rowTitle}
    color: ${({ theme }) => theme.colors.text};
  }
`

/** 근무조 마감 제목 오른쪽: 상태 배지 + 마감 화면으로 가는 화살표 */
const HeadSide = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;

  > a {
    display: inline-flex;
    /* 화살표 자리는 그대로 두고 누르는 범위만 48px로 */
    padding: 14px;
    margin: -10px -14px -10px -10px;
    color: ${({ theme }) => theme.colors.text};
  }
`

/** 오른쪽 위 글자 링크(표로 보기) */
const HeadLink = styled(Link)`
  && {
    /* 글자 자리는 그대로 두고 누르는 범위만 48px로 */
    display: inline-flex;
    align-items: center;
    min-height: 48px;
    margin: -14px -8px;
    padding: 0 8px;
    ${({ theme }) => theme.typography.bodyStrong}
    color: ${({ theme }) => theme.colors.text};
  }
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
  border-radius: ${({ theme }) => theme.radius.sm};
  /* 입고는 파랑 + 흰 글자, 출고는 노랑 + 먹색 글자(노랑 위 흰 글자는 대비가 낮음) */
  background: ${({ theme, $direction }) => ($direction === 'IN' ? theme.chart.in : theme.chart.out)};
  color: ${({ theme, $direction }) => ($direction === 'IN' ? '#fff' : theme.colors.text)};

  &:active {
    transform: scale(0.98);
  }

  strong {
    margin-top: auto;
    ${({ theme }) => theme.typography.mobileTitle}
  }

  small {
    ${({ theme }) => theme.typography.bodySub}
    color: inherit;
  }
`

const TileIcon = styled.span<{ $direction: 'IN' | 'OUT' }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ $direction }) => ($direction === 'IN' ? 'rgba(255, 255, 255, 0.2)' : 'rgba(0, 0, 0, 0.1)')};
`

const Figures = styled.div<{ $single?: boolean }>`
  display: grid;
  grid-template-columns: ${({ $single }) => ($single ? '1fr' : '1fr 1fr')};
  gap: 8px;
  margin-bottom: 12px;
`

/** 숫자 상자. 음수 재고처럼 문제가 있으면 위험색 */
const Figure = styled.div<{ $danger?: boolean }>`
  padding: 12px 14px;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme, $danger }) => ($danger ? theme.status.danger.bg : theme.colors.surfaceSoft)};

  span {
    display: block;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme, $danger }) => ($danger ? theme.status.danger.fg : theme.colors.textBody)};
  }

  strong {
    display: block;
    margin-top: 4px;
    ${({ theme }) => theme.typography.mobileTitle}
    color: ${({ theme, $danger }) => ($danger ? theme.status.danger.fg : theme.colors.text)};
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
      <MobileTitle>{user?.name} 님, 안녕하세요</MobileTitle>

      <RegisterGrid>
        <RegisterTile to="/mechanic/register/IN" $direction="IN">
          <TileIcon $direction="IN">
            <Icon name="boxIn" size={26} />
          </TileIcon>
          <strong>입고 등록</strong>
          <small>거래명세서·영수증 촬영</small>
        </RegisterTile>
        <RegisterTile to="/mechanic/register/OUT" $direction="OUT">
          <TileIcon $direction="OUT">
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
          <Paginated items={rejectedDocs}>
            {(docs) =>
              docs.map((d) => {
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
                    <Icon name="arrowRight" size={20} />
                  </RowAction>
                </RowLink>
                )
              })
            }
          </Paginated>
        )}
      </Panel>

      <Panel aria-labelledby="closing-title">
        <PanelHead>
          <h2 id="closing-title">근무조 마감</h2>
          <HeadSide>
            {shift.data?.result ? (
              <Badge tone="success" icon="checkCircle">
                {CLOSING_RESULT_LABEL[shift.data.result]}
              </Badge>
            ) : (
              <Badge tone="neutral" icon="clock">
                마감 전
              </Badge>
            )}
            <Link to="/mechanic/closing" aria-label="근무조 마감 화면으로">
              <Icon name="arrowRight" size={20} />
            </Link>
          </HeadSide>
        </PanelHead>
        {/* 다시 찍을 문서는 위 목록과 마감 버튼 아래 이유로 보여 줌 */}
        {shift.data && (
          <Figures $single>
            <Figure>
              <span>오늘 출고 등록</span>
              <strong>{shift.data.outCount}건</strong>
            </Figure>
          </Figures>
        )}
        {shift.data && <ClosingButtons shift={shift.data} />}
      </Panel>

      <Panel aria-labelledby="stock-title">
        <PanelHead>
          <h2 id="stock-title">부족·음수 재고</h2>
          <HeadLink to="/mechanic/stock">표로 보기</HeadLink>
        </PanelHead>
        <Figures>
          <Figure $danger={negative > 0}>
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
