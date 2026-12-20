import styled from '@emotion/styled'
import { useRef, useState } from 'react'
import type { ImportAction, ImportResult, MasterCsvType } from '@/api/dto'
import { downloadMasterCsv, MASTER_CSV_COLUMNS, useMasterImportMutation } from '@/api/queries'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { errorMessage } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { toast } from '@/components/ui/Toast'
import type { StatusTone } from '@/styles/theme'

const MASTER_LABEL: Record<MasterCsvType, string> = {
  aliases: '별칭',
  parts: '부품',
  vehicles: '차량',
  vendors: '거래처',
}

/** 첫 열(이 값이 같으면 기존 항목을 고침) 설명 */
const KEY_HINT: Record<MasterCsvType, string> = {
  aliases: '별칭(+고정거래처)',
  parts: '표준코드',
  vehicles: '차량번호',
  vendors: '거래처명',
}

const ACTION: Record<ImportAction, { label: string; tone: StatusTone }> = {
  CREATE: { label: '추가', tone: 'success' },
  UPDATE: { label: '변경', tone: 'info' },
  SAME: { label: '그대로', tone: 'neutral' },
  ERROR: { label: '오류', tone: 'danger' },
}

const Section = styled.section`
  margin-bottom: 16px;

  p {
    margin: 0 0 8px;
    color: ${({ theme }) => theme.colors.textBody};
    ${({ theme }) => theme.typography.body}
  }
`

const Columns = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;

  code {
    padding: 2px 8px;
    border-radius: 6px;
    background: ${({ theme }) => theme.colors.surface};
    ${({ theme }) => theme.typography.bodySub}
  }
`

/** 안내 글과 양식 내려받기 버튼을 한 줄에, 세로 가운데로 */
const TemplateRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-top: 8px;

  p {
    margin: 0;
  }
`

const Picker = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 16px;
  border: 1px dashed ${({ theme }) => theme.colors.border};
  border-radius: 12px;

  span {
    color: ${({ theme }) => theme.colors.textBody};
    ${({ theme }) => theme.typography.body}
  }
`

/** 미리보기 숫자 요약: 배지 대신 글자 한 줄. 오류가 있을 때만 빨강 */
const Summary = styled.p`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 12px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};

  b {
    color: ${({ theme }) => theme.colors.text};
  }

  b.bad {
    color: ${({ theme }) => theme.status.danger.fg};
  }

  span {
    margin: 0 2px;
    color: ${({ theme }) => theme.colors.borderStrong};
  }
`

const Notice = styled.p<{ $tone: StatusTone }>`
  margin: 0 0 12px;
  padding: 10px 12px;
  border-radius: 8px;
  ${({ theme }) => theme.typography.body}
  background: ${({ theme, $tone }) => theme.status[$tone].bg};
  color: ${({ theme, $tone }) => theme.status[$tone].fg};
`

const Changes = styled.ul`
  margin: 0;
  padding-left: 16px;
  ${({ theme }) => theme.typography.bodySub}
`

interface Props {
  type: MasterCsvType
  onClose: () => void
}

/**
 * 기준 정보 파일 가져오기(A-16). 파일을 고르면 먼저 미리보기(DB는 그대로)를 보여 주고,
 * 오류 줄이 없을 때만 ‘반영’할 수 있음. 첫 열이 같은 항목은 고치고, 없으면 추가함.
 */
export function MasterImportDialog({ type, onClose }: Props) {
  const label = MASTER_LABEL[type]
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ImportResult | null>(null)
  const [downloading, setDownloading] = useState(false)
  const importer = useMasterImportMutation(type)

  const choose = async (next: File | undefined) => {
    if (!next) return
    setFile(next)
    setPreview(null)
    try {
      setPreview(await importer.mutateAsync({ file: next, apply: false }))
    } catch (e) {
      toast(errorMessage(e), 'danger')
      setFile(null)
    }
  }

  const apply = async () => {
    if (!file) return
    try {
      const result = await importer.mutateAsync({ file, apply: true })
      if (!result.applied) {
        setPreview(result)
        toast('오류 줄이 있어 반영하지 않았습니다. 고친 뒤 다시 올려 주세요.', 'danger')
        return
      }
      toast(`${label} ${result.created}건 추가, ${result.updated}건 변경했습니다.`, 'success')
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'danger')
    }
  }

  const template = async () => {
    setDownloading(true)
    try {
      await downloadMasterCsv(type, label)
    } catch (e) {
      toast(errorMessage(e), 'danger')
    } finally {
      setDownloading(false)
    }
  }

  const reset = () => {
    setFile(null)
    setPreview(null)
    if (input.current) input.current.value = ''
  }

  const changed = preview ? preview.created + preview.updated : 0
  const shownRows = preview?.rows.filter((r) => r.action !== 'SAME') ?? []

  return (
    <Dialog
      open
      wide
      title={`${label} 파일로 가져오기`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          {preview && (
            <Button variant="secondary" onClick={reset}>
              다른 파일 고르기
            </Button>
          )}
          <Button
            variant="primary"
            icon="check"
            disabled={!preview || preview.errors > 0 || changed === 0}
            loading={importer.isPending && preview != null}
            onClick={apply}
          >
            {preview && changed > 0 ? `${changed}건 반영` : '반영'}
          </Button>
        </>
      }
    >
      <Section>
        <p>
          엑셀(.xlsx, .xls)이나 CSV 파일의 첫 줄에 아래 열 이름이 있어야 합니다. <b>{KEY_HINT[type]}</b>이(가) 이미 있으면
          그 항목을 고치고, 없으면 새로 추가합니다. 지우지는 않습니다(‘사용’ 열에 ‘중지’로 적으면 사용 중지).
        </p>
        <Columns>
          {MASTER_CSV_COLUMNS[type].map((c) => (
            <code key={c}>{c}</code>
          ))}
        </Columns>
        <TemplateRow>
          <p>지금 목록을 내려받아 줄을 더하거나 고친 뒤 올리면 편합니다.</p>
          <Button size="sm" variant="ghost" icon="download" loading={downloading} onClick={template}>
            양식 내려받기(지금 목록)
          </Button>
        </TemplateRow>
      </Section>

      {!preview && (
        <Picker>
          <input
            ref={input}
            type="file"
            accept=".csv,.xlsx,.xls"
            hidden
            onChange={(e) => choose(e.target.files?.[0])}
            aria-label={`${label} 파일 고르기`}
          />
          <Button icon="file" loading={importer.isPending} onClick={() => input.current?.click()}>
            파일 고르기
          </Button>
          <span>{importer.isPending ? `${file?.name} 확인 중…` : '고르면 반영 전에 바뀔 내용을 먼저 보여 줍니다.'}</span>
        </Picker>
      )}

      {preview && (
        <Section aria-live="polite">
          <p>
            <b>{preview.fileName}</b> 미리보기 · 아직 반영하지 않았습니다.
          </p>
          <Summary aria-label="미리보기 요약">
            추가 <b>{preview.created}</b>
            <span aria-hidden="true">·</span>
            변경 <b>{preview.updated}</b>
            <span aria-hidden="true">·</span>
            그대로 <b>{preview.same}</b>
            <span aria-hidden="true">·</span>
            오류 <b className={preview.errors ? 'bad' : undefined}>{preview.errors}</b>
          </Summary>
          {preview.errors > 0 ? (
            <Notice $tone="danger">
              오류 줄이 {preview.errors}개 있어 반영할 수 없습니다. 파일을 고친 뒤 ‘다른 파일 고르기’로 다시 올려 주세요.
            </Notice>
          ) : changed === 0 ? (
            <Notice $tone="info">바뀌는 내용이 없습니다. 모든 줄이 지금 등록된 것과 같습니다.</Notice>
          ) : null}
          {shownRows.length > 0 && (
            <TableWrap style={{ maxHeight: 360, overflow: 'auto' }}>
              <Table>
                <caption className="sr-only">가져오기 미리보기</caption>
                <thead>
                  <tr>
                    <th scope="col" className="num">
                      줄
                    </th>
                    <th scope="col">{MASTER_CSV_COLUMNS[type][0]}</th>
                    <th scope="col">결과</th>
                    <th scope="col">내용</th>
                  </tr>
                </thead>
                <tbody>
                  {shownRows.map((r) => (
                    <tr key={r.lineNo}>
                      <td className="num muted">{r.lineNo}</td>
                      <td>{r.name ?? '-'}</td>
                      <td>
                        <Badge tone={ACTION[r.action].tone}>{ACTION[r.action].label}</Badge>
                      </td>
                      <td>
                        {r.error ? (
                          r.error
                        ) : (
                          <Changes>
                            {r.changes.map((c) => (
                              <li key={c}>{c}</li>
                            ))}
                          </Changes>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          )}
          {preview.same > 0 && <p style={{ marginTop: 8 }}>바뀌지 않는 {preview.same}줄은 목록에서 뺐습니다.</p>}
        </Section>
      )}
    </Dialog>
  )
}
