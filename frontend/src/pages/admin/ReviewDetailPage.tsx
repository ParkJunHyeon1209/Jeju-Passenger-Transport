import styled from '@emotion/styled'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ApiError } from '@/api/client'
import {
  useApproveMutation,
  useCancelDocumentMutation,
  useDocumentQuery,
  useStocksQuery,
  useUpdateItemMutation,
  type ItemPatch,
} from '@/api/queries'
import { Badge, DirectionLabel, DocStatusBadge, IssueCountBadge, ReadStatusBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { Checkbox, Input, Label, Textarea } from '@/components/ui/Field'
import { Icon } from '@/components/ui/Icon'
import { ErrorState, errorMessage, Loading, Spinner } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { toast } from '@/components/ui/Toast'
import { countIssues, documentIssues, itemIssue } from '@/lib/documentRules'
import { formatDateTime, formatNumber, formatWon } from '@/lib/format'
import { MAPPING_METHOD_LABEL, type DocumentDetail, type DocumentItem, type StockItem } from '@/types/domain'

const Back = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-bottom: 12px;
  font-size: 14px;
  color: ${({ theme }) => theme.colors.textSub};
`

const Head = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 20px;

  h1 {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    font-size: 24px;
    font-weight: 800;
  }

  p {
    margin: 6px 0 0;
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 14px;
    color: ${({ theme }) => theme.colors.textSub};
  }
`

const Actions = styled.div`
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
`

const BlockedHint = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  color: ${({ theme }) => theme.status.danger.fg};
`

const Layout = styled.div`
  display: grid;
  grid-template-columns: minmax(240px, 320px) minmax(0, 1fr);
  gap: 16px;
  align-items: start;

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: 1fr;
  }
`

const PhotoCard = styled(Card)`
  position: sticky;
  top: 72px;
`

const Photo = styled.button`
  position: relative;
  display: block;
  width: 100%;
  padding: 0;
  border: none;
  background: #111;
  cursor: zoom-in;

  img {
    display: block;
    width: 100%;
    max-height: 520px;
    object-fit: contain;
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
    background: rgba(0, 0, 0, 0.65);
    color: #fff;
    font-size: 12px;
  }
`

const Meta = styled.dl`
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px 16px;
  margin: 0;
  font-size: 14px;

  dt {
    color: ${({ theme }) => theme.colors.textSub};
  }

  dd {
    margin: 0;
    font-weight: 600;
  }
`

const Raw = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;

  code {
    font-size: 11px;
    color: ${({ theme }) => theme.colors.textSub};
  }

  small {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px;
    color: ${({ theme }) => theme.colors.textSub};
  }
`

const Method = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.textSub};
`

const IssueRow = styled.tr<{ $issue: boolean; $muted: boolean }>`
  background: ${({ theme, $issue }) => ($issue ? theme.status.danger.bg : 'transparent')};
  opacity: ${({ $muted }) => ($muted ? 0.55 : 1)};
`

const Sum = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 24px;
  padding: 12px 4px 0;
  font-size: 14px;

  b {
    font-size: 16px;
  }
`

const ReadingBox = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 24px;
  color: ${({ theme }) => theme.colors.textSub};
`

/* ---------- 줄 수정(A-03) ---------- */

const Section = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 18px;

  h3 {
    margin: 0;
    font-size: 14px;
    font-weight: 700;
  }

  p {
    margin: 0;
    font-size: 13px;
    color: ${({ theme }) => theme.colors.textSub};
  }
`

const Choices = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`

const Choice = styled.button<{ $selected: boolean; $bad?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1px solid ${({ theme, $selected }) => ($selected ? theme.colors.primary : theme.colors.border)};
  background: ${({ theme, $selected }) => ($selected ? theme.colors.primarySoft : '#fff')};
  font-size: 13px;
  text-align: left;
  color: ${({ theme, $bad }) => ($bad ? theme.colors.textMuted : theme.colors.text)};

  code {
    font-size: 11px;
    color: ${({ theme }) => theme.colors.textSub};
  }
`

const Fit = styled.span<{ $ok: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme, $ok }) => ($ok ? theme.status.success.fg : theme.status.danger.fg)};
`

const Row2 = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
`

function partLabel(parts: StockItem[] | undefined, code: string) {
  const part = parts?.find((p) => p.partCode === code)
  return part ? part.partName : code
}

interface EditLineProps {
  doc: DocumentDetail
  item: DocumentItem
  parts: StockItem[] | undefined
  onClose: () => void
}

function EditLineDialog({ doc, item, parts, onClose }: EditLineProps) {
  const update = useUpdateItemMutation(doc.id)
  const isIn = doc.direction === 'IN'
  const [code, setCode] = useState(item.partCode ?? '')
  const [viaRecommendation, setViaRecommendation] = useState(false)
  const [search, setSearch] = useState('')
  const [quantity, setQuantity] = useState(item.quantity?.toString() ?? '')
  const [unitPrice, setUnitPrice] = useState(item.unitPrice?.toString() ?? '')
  const [notPart, setNotPart] = useState(item.notPart)
  const [remember, setRemember] = useState(false)

  const searchResults = useMemo(() => {
    const k = search.trim().toLowerCase()
    if (!k || !parts) return []
    return parts.filter((p) => p.partCode.toLowerCase().includes(k) || p.partName.toLowerCase().includes(k)).slice(0, 8)
  }, [parts, search])

  const pick = (next: string, recommended = false) => {
    setCode(next)
    setViaRecommendation(recommended)
  }

  const save = async () => {
    const patch: ItemPatch = { itemId: item.id, notPart }
    if (!notPart) {
      if (code !== (item.partCode ?? '')) {
        patch.partCode = code || null
        patch.viaRecommendation = viaRecommendation
        patch.remember = remember
      }
      patch.quantity = quantity === '' ? null : Number(quantity)
      if (isIn) patch.unitPrice = unitPrice === '' ? null : Number(unitPrice)
    }
    try {
      await update.mutateAsync(patch)
      toast(`${item.lineNo}번 줄을 고쳤습니다.`)
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  return (
    <Dialog
      open
      wide
      title={`${item.lineNo}번 줄 수정 · ${item.rawName}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" loading={update.isPending} onClick={save}>
            저장
          </Button>
        </>
      }
    >
      <Section>
        <p>
          서류 표기 <b>{item.rawName}</b>
          {item.rawPartNo && ` · 품번 ${item.rawPartNo}`} · 원문은 증빙이라 고치지 않습니다.
        </p>
        <Checkbox>
          <input type="checkbox" checked={notPart} onChange={(e) => setNotPart(e.target.checked)} />
          부품 아님(운반비·공임 등) — 재고와 승인 검사에서 뺍니다
        </Checkbox>
      </Section>

      {!notPart && (
        <>
          {item.recommendations.length > 0 && (
            <Section>
              <h3>
                <Icon name="sparkle" size={14} /> AI 추천
              </h3>
              <Choices>
                {item.recommendations.map((rec) => (
                  <Choice key={rec} type="button" $selected={code === rec && viaRecommendation} onClick={() => pick(rec, true)}>
                    {partLabel(parts, rec)} <code>{rec}</code>
                  </Choice>
                ))}
              </Choices>
            </Section>
          )}

          {item.candidates.length > 0 && (
            <Section>
              <h3>‘{item.partKind}’ 후보</h3>
              {!isIn && <p>차량({doc.plateNo ?? '미확인'})에 맞는 부품은 ✓, 맞지 않는 부품은 ✗로 표시합니다.</p>}
              <Choices>
                {item.candidates.map((c) => (
                  <Choice
                    key={c.code}
                    type="button"
                    $selected={code === c.code && !viaRecommendation}
                    $bad={c.fitsVehicle === false}
                    onClick={() => pick(c.code)}
                  >
                    {c.fitsVehicle !== null && (
                      <Fit $ok={c.fitsVehicle} aria-label={c.fitsVehicle ? '차량에 맞음' : '차량에 맞지 않음'}>
                        <Icon name={c.fitsVehicle ? 'check' : 'x'} size={13} />
                      </Fit>
                    )}
                    {c.name} <code>{c.code}</code>
                  </Choice>
                ))}
              </Choices>
            </Section>
          )}

          <Section>
            <h3>표준코드 직접 찾기</h3>
            <Input
              type="search"
              placeholder="품명이나 코드로 검색"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="표준코드 검색"
            />
            {searchResults.length > 0 && (
              <Choices>
                {searchResults.map((p) => (
                  <Choice key={p.partCode} type="button" $selected={code === p.partCode && !viaRecommendation} onClick={() => pick(p.partCode)}>
                    {p.partName} <code>{p.partCode}</code>
                  </Choice>
                ))}
              </Choices>
            )}
            <p>
              선택한 코드: <b>{code ? `${partLabel(parts, code)} (${code})` : '없음'}</b>
            </p>
            {code && code !== item.partCode && (
              <Checkbox>
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                ‘{item.rawName}’을(를) 별칭으로 기억 — 다음부터 자동으로 연결합니다
              </Checkbox>
            )}
          </Section>

          <Row2>
            <Label>
              수량
              <Input type="number" min={0} inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </Label>
            {isIn && (
              <Label>
                단가(원)
                <Input type="number" min={0} inputMode="numeric" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
              </Label>
            )}
          </Row2>
        </>
      )}
    </Dialog>
  )
}

/* ---------- 화면 ---------- */

export function ReviewDetailPage() {
  const id = Number(useParams().id)
  const { data: doc, isPending, error, refetch } = useDocumentQuery(id)
  const { data: parts } = useStocksQuery()
  const approve = useApproveMutation(id)
  const cancel = useCancelDocumentMutation(id)
  const [editing, setEditing] = useState<DocumentItem | null>(null)
  const [dialog, setDialog] = useState<'approve' | 'cancel' | 'photo' | null>(null)
  const [reason, setReason] = useState('')

  if (isPending) return <Loading />
  if (error || !doc) return <ErrorState error={error} onRetry={refetch} />

  const isIn = doc.direction === 'IN'
  const docProblems = documentIssues(doc, doc.items)
  const lineProblems = countIssues(doc.items, doc.direction)
  const blockedText = [
    ...docProblems,
    ...(lineProblems > 0 ? [`확인이 필요한 줄 ${lineProblems}개`] : []),
  ].join(' · ') + ' — 해결해야 승인할 수 있습니다'
  const reviewing = doc.status === 'REVIEW_PENDING'
  const reading = doc.readStatus === 'WAITING' || doc.readStatus === 'READING'
  const total = doc.items.reduce((sum, i) => sum + (!i.notPart && i.quantity && i.unitPrice ? i.quantity * i.unitPrice : 0), 0)

  const onApprove = async () => {
    try {
      await approve.mutateAsync(doc.version)
      setDialog(null)
      toast(`${doc.docNo}를 승인했습니다. 재고에 반영됐습니다.`, 'success')
    } catch (e) {
      setDialog(null)
      toast(errorMessage(e), 'danger')
      if (e instanceof ApiError && e.status === 409) refetch()
    }
  }

  const onCancel = async () => {
    try {
      await cancel.mutateAsync(reason.trim())
      setDialog(null)
      setReason('')
      toast(doc.status === 'CONFIRMED' ? '승인을 취소했습니다. 재고에서 빠졌습니다.' : '문서를 취소했습니다.', 'warning')
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  return (
    <>
      <Back to="/admin/review">
        <Icon name="chevronLeft" size={18} />
        검토 목록
      </Back>

      <Head>
        <div>
          <h1>
            <DirectionLabel direction={doc.direction} /> {doc.docType}
            <DocStatusBadge status={doc.status} />
            {doc.autoForwarded && (
              <Badge tone="warning" icon="clock">
                정비원 미확인
              </Badge>
            )}
          </h1>
          <p>
            <span className="code">{doc.docNo}</span>· {doc.registeredBy} · {formatDateTime(doc.registeredAt)} 등록
            {doc.approvedAt && ` · ${doc.approvedBy} ${formatDateTime(doc.approvedAt)} 승인`}
          </p>
        </div>
        <Actions>
          {reviewing && doc.issueCount > 0 && (
            <BlockedHint>
              <Icon name="alertCircle" size={15} />
              {blockedText}
            </BlockedHint>
          )}
          {(reviewing || doc.status === 'CONFIRMED' || doc.status === 'MECHANIC_PENDING') && (
            <Button variant="danger" onClick={() => setDialog('cancel')}>
              {doc.status === 'CONFIRMED' ? '승인 취소' : '문서 취소'}
            </Button>
          )}
          {reviewing && (
            <Button variant="primary" icon="check" disabled={doc.issueCount > 0} onClick={() => setDialog('approve')}>
              승인
            </Button>
          )}
        </Actions>
      </Head>

      <Layout>
        <PhotoCard>
          <Photo type="button" onClick={() => setDialog('photo')} aria-label="원본 사진 크게 보기">
            <img src={doc.photoUrl} alt="" />
            <span>
              <Icon name="zoom" size={14} />
              크게 보기
            </span>
          </Photo>
          <CardBody>
            <Meta>
              <dt>{isIn ? '거래처' : '차량번호'}</dt>
              <dd>
                {isIn ? (doc.vendorName ?? '미확인') : (doc.plateNo ?? '미확인')}
                {!isIn && doc.vehicleLabel && <small> · {doc.vehicleLabel}</small>}
              </dd>
              <dt>서류 일자</dt>
              <dd>{doc.docDate}</dd>
              <dt>판독</dt>
              <dd>
                <ReadStatusBadge status={doc.readStatus} />
              </dd>
            </Meta>
          </CardBody>
        </PhotoCard>

        <Card>
          <CardHeader
            title="문서 품목"
            description={reviewing ? '빨간 줄은 승인을 막습니다. ‘수정’을 눌러 고쳐 주세요.' : '검토 대기 문서만 고칠 수 있습니다.'}
            actions={reviewing ? <IssueCountBadge count={doc.issueCount} /> : null}
          />
          <CardBody>
            {reading ? (
              <ReadingBox role="status">
                <Spinner /> AI가 아직 서류를 읽고 있습니다.
              </ReadingBox>
            ) : (
              <>
                <TableWrap>
                  <Table>
                    <caption className="sr-only">문서 품목</caption>
                    <thead>
                      <tr>
                        <th scope="col" className="num">
                          #
                        </th>
                        <th scope="col">서류 표기</th>
                        <th scope="col">연결된 부품 · 방법</th>
                        <th scope="col" className="num">
                          수량
                        </th>
                        {isIn && (
                          <>
                            <th scope="col" className="num">
                              단가
                            </th>
                            <th scope="col" className="num">
                              금액
                            </th>
                          </>
                        )}
                        <th scope="col">확인</th>
                        {reviewing && <th scope="col" />}
                      </tr>
                    </thead>
                    <tbody>
                      {doc.items.map((item) => {
                        const issue = itemIssue(item, doc.direction)
                        return (
                          <IssueRow key={item.id} $issue={Boolean(issue)} $muted={item.notPart}>
                            <td className="num muted">{item.lineNo}</td>
                            <td>
                              <Raw>
                                {item.rawName}
                                {item.rawPartNo && <small>{item.rawPartNo}</small>}
                              </Raw>
                            </td>
                            <td>
                              <Raw>
                                {item.notPart ? (
                                  <span className="muted">부품 아님</span>
                                ) : item.partCode ? (
                                  <span>
                                    {item.partName} <code>{item.partCode}</code>
                                  </span>
                                ) : (
                                  <span className="muted">{item.partKind ? `${item.partKind} (코드 미정)` : '연결 없음'}</span>
                                )}
                                <Method>{MAPPING_METHOD_LABEL[item.mappingMethod]}</Method>
                              </Raw>
                            </td>
                            <td className="num">{formatNumber(item.quantity)}</td>
                            {isIn && (
                              <>
                                <td className="num">{formatWon(item.unitPrice)}</td>
                                <td className="num">
                                  {item.quantity != null && item.unitPrice != null ? formatWon(item.quantity * item.unitPrice) : '-'}
                                </td>
                              </>
                            )}
                            <td>
                              {issue ? (
                                <Badge tone="danger" icon="alertCircle">
                                  {issue}
                                </Badge>
                              ) : item.warnings.length > 0 ? (
                                <Badge tone="warning" icon="alert">
                                  {item.warnings[0]}
                                </Badge>
                              ) : (
                                <Badge tone="success" icon="check">
                                  OK
                                </Badge>
                              )}
                            </td>
                            {reviewing && (
                              <td>
                                <Button size="sm" variant={issue ? 'primary' : 'ghost'} onClick={() => setEditing(item)}>
                                  수정
                                </Button>
                              </td>
                            )}
                          </IssueRow>
                        )
                      })}
                    </tbody>
                  </Table>
                </TableWrap>
                {isIn && (
                  <Sum>
                    <span>합계</span>
                    <b>{formatWon(total)}</b>
                  </Sum>
                )}
              </>
            )}
          </CardBody>
        </Card>
      </Layout>

      {editing && <EditLineDialog doc={doc} item={editing} parts={parts} onClose={() => setEditing(null)} />}

      <ConfirmDialog
        open={dialog === 'approve'}
        title={`${doc.docNo}를 승인할까요?`}
        confirmLabel="승인"
        loading={approve.isPending}
        onConfirm={onApprove}
        onClose={() => setDialog(null)}
      >
        {doc.items.filter((i) => !i.notPart).length}개 줄이 {isIn ? '입고' : '출고'}로 재고에 반영됩니다. 승인한 문서는 고칠 수
        없고, 잘못 승인했다면 ‘승인 취소’(사유 필수) 후 다시 처리합니다.
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === 'cancel'}
        title={doc.status === 'CONFIRMED' ? '승인을 취소할까요?' : '문서를 취소할까요?'}
        confirmLabel={doc.status === 'CONFIRMED' ? '승인 취소' : '문서 취소'}
        confirmVariant="danger"
        confirmDisabled={!reason.trim()}
        loading={cancel.isPending}
        onConfirm={onCancel}
        onClose={() => setDialog(null)}
      >
        <p style={{ marginTop: 0 }}>
          {doc.status === 'CONFIRMED'
            ? '재고에 반영된 수량이 빠집니다. 취소한 문서는 되살릴 수 없으니 필요하면 정비원이 다시 등록합니다.'
            : '이 문서는 재고에 반영되지 않습니다. 취소한 문서는 되살릴 수 없으니 필요하면 다시 등록합니다.'}
        </p>
        <Label>
          취소 사유(필수)
          <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 같은 서류 중복 등록" />
        </Label>
      </ConfirmDialog>

      <Dialog open={dialog === 'photo'} title={`${doc.docNo} 원본 사진`} onClose={() => setDialog(null)} wide>
        <img src={doc.photoUrl} alt={`${doc.docType} 원본 사진`} style={{ width: '100%', borderRadius: 8 }} />
      </Dialog>
    </>
  )
}

