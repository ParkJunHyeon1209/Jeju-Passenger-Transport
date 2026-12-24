import styled from '@emotion/styled'
import { useState } from 'react'
import { Link } from 'react-router'
import { useMyDocumentQuery, useMyDocumentsQuery } from '@/api/queries'
import { DirectionLabel, DocStatusBadge, ReadStatusBadge } from '@/components/ui/Badge'
import { Icon } from '@/components/ui/Icon'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState, ErrorState, Loading } from '@/components/ui/States'
import { formatDateTime } from '@/lib/format'
import { quantityText } from '@/lib/units'
import { MAPPING_METHOD_LABEL, type DocumentSummary } from '@/types/domain'
import { MobileLead, MobileTitle, Panel, Stack } from './mobileUi'

const Row = styled.li`
  border-top: 1px solid ${({ theme }) => theme.colors.border};

  &:first-of-type {
    border-top: none;
  }
`

const Toggle = styled.button`
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 60px;
  padding: 8px 0;
  border: none;
  background: none;
  text-align: left;

  > div {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  small {
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }

  > svg {
    flex-shrink: 0;
    color: ${({ theme }) => theme.colors.textMuted};
    transition: transform 0.15s;
  }

  &[aria-expanded='true'] > svg {
    transform: rotate(90deg);
  }
`

const Detail = styled.div`
  margin: 0 0 12px;
  padding: 12px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.colors.surface};
  ${({ theme }) => theme.typography.bodySub}

  ul {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  li {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }

  li > b {
    white-space: nowrap;
  }

  span {
    color: ${({ theme }) => theme.colors.textBody};
  }

  a {
    display: inline-block;
    margin-top: 10px;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.primary};
  }
`

function DocItems({ id }: { id: number }) {
  const { data, isPending } = useMyDocumentQuery(id)
  if (isPending || !data) return <Loading label="품목 불러오는 중…" />
  return (
    <Detail>
      {data.items.length === 0 ? (
        <span>읽힌 품목이 없습니다.</span>
      ) : (
        <ul>
          {data.items.map((item) => (
            <li key={item.id}>
              <div>
                <b>{item.rawName}</b>
                <br />
                <span>
                  {item.partName ?? '연결된 부품 없음'} · {MAPPING_METHOD_LABEL[item.mappingMethod]}
                </span>
              </div>
              <b>{quantityText(item)}</b>
            </li>
          ))}
        </ul>
      )}
      <Link to={`/mechanic/documents/${id}`}>문서 보기 →</Link>
    </Detail>
  )
}

function HistoryRow({ doc }: { doc: DocumentSummary }) {
  const [open, setOpen] = useState(false)
  const reading = doc.readStatus !== 'DONE'
  return (
    <Row>
      <Toggle type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <div>
          <strong>
            <DirectionLabel direction={doc.direction} /> {doc.docType}
          </strong>
          <small>
            {formatDateTime(doc.registeredAt)} · {doc.plateNo ?? doc.vendorName ?? doc.docNo}
          </small>
        </div>
        {reading ? <ReadStatusBadge status={doc.readStatus} /> : <DocStatusBadge status={doc.status} />}
        <Icon name="chevronRight" size={18} />
      </Toggle>
      {open && <DocItems id={doc.id} />}
    </Row>
  )
}

/** M-04 내 등록 내역(최근 15건) */
export function HistoryPage() {
  const { data, isPending, error, refetch } = useMyDocumentsQuery()

  return (
    <Stack>
      <div>
        <MobileTitle>내 등록 내역</MobileTitle>
        <MobileLead>최근 15건 · 누르면 읽힌 품목과 연결된 부품을 볼 수 있습니다.</MobileLead>
      </div>
      <Panel>
        {isPending ? (
          <Loading />
        ) : error ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : !data?.length ? (
          <EmptyState icon="list">등록한 문서가 없습니다.</EmptyState>
        ) : (
          <Paginated items={data}>
            {(docs) => (
              <ul>
                {docs.map((doc) => (
                  <HistoryRow key={doc.id} doc={doc} />
                ))}
              </ul>
            )}
          </Paginated>
        )}
      </Panel>
    </Stack>
  )
}
