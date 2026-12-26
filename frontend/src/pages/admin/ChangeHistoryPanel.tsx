import styled from '@emotion/styled'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { AUDIT_LOG_LIMIT, useAuditLogsQuery } from '@/api/queries'
import { MenuPageHeader } from '@/components/layout/MenuPageHeader'
import { Card, CardBody } from '@/components/ui/Card'
import { Dropdown } from '@/components/ui/Dropdown'
import { Input, Toolbar, ToolbarSearch } from '@/components/ui/Field'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState, ErrorState, Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { AUDIT_GROUPS, auditChanges, auditGroupOf, type AuditGroup } from '@/lib/auditLog'
import { formatDateTime } from '@/lib/format'
import { includesKeyword } from '@/lib/search'

const Changes = styled.td`
  min-width: 200px;
  overflow-wrap: anywhere;

  small {
    display: block;
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

const Limit = styled.p`
  margin: 12px 0 0;
  ${({ theme }) => theme.typography.caption}
  color: ${({ theme }) => theme.colors.textMuted};
`

type Filter = 'ALL' | AuditGroup

/**
 * 변경 이력(DB 관리 > 변경 이력). 별칭·부품·사용자 같은 기준 정보를 누가 언제 어떻게 바꿨는지 봄(PRD 인수 기준 6).
 * 서버가 문서 이력까지 합쳐 최근 200건만 주므로, 문서를 뺀 나머지를 여기서 걸러 보여 줌
 */
export function ChangeHistoryPanel() {
  const logs = useAuditLogsQuery()
  const [params, setParams] = useSearchParams()
  const [keyword, setKeyword] = useState('')
  const filter: Filter = AUDIT_GROUPS.find((g) => g.value === params.get('target'))?.value ?? 'ALL'
  const setFilter = (next: Filter) =>
    setParams({ tab: 'history', ...(next !== 'ALL' && { target: next }) }, { replace: true })

  const all = (logs.data ?? []).flatMap((log) => {
    const group = auditGroupOf(log)
    return group ? [{ log, group, changes: auditChanges(log) }] : []
  })
  const rows = all.filter(
    ({ log, group, changes }) =>
      (filter === 'ALL' || group.value === filter) &&
      includesKeyword(keyword, log.targetLabel, log.actionLabel, log.user?.name, log.reason, ...changes),
  )

  return (
    <>
      <MenuPageHeader />
      <Card>
        <CardBody>
          <Toolbar>
            <Dropdown<Filter>
              aria-label="대상"
              minWidth={130}
              value={filter}
              onChange={setFilter}
              options={[{ value: 'ALL', label: '전체 대상' }, ...AUDIT_GROUPS.map(({ value, label }) => ({ value, label }))]}
            />
            <ToolbarSearch>
              <Input
                type="search"
                placeholder="작업·대상·내용·바꾼 사람 검색"
                aria-label="검색"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
            </ToolbarSearch>
          </Toolbar>
          {logs.isPending ? (
            <Loading />
          ) : logs.error ? (
            <ErrorState error={logs.error} onRetry={() => logs.refetch()} />
          ) : (
            <>
              {rows.length === 0 ? (
                <EmptyState>{keyword.trim() ? '검색 결과가 없습니다.' : '최근에 바꾼 기록이 없습니다.'}</EmptyState>
              ) : (
                <Paginated items={rows} resetKey={`${filter}|${keyword}`}>
                  {(page) => (
                    <TableWrap>
                      <Table>
                        <caption className="sr-only">변경 이력</caption>
                        <thead>
                          <tr>
                            <th scope="col">일시</th>
                            <th scope="col">작업</th>
                            <th scope="col">대상</th>
                            <th scope="col">내용</th>
                            <th scope="col" className="col-wide">바꾼 사람</th>
                          </tr>
                        </thead>
                        <tbody>
                          {page.map(({ log, group, changes }) => (
                            <tr key={log.id}>
                              <td className="muted nowrap">
                                {formatDateTime(log.at)}
                                <span className="narrow-sub">{log.user?.name ?? '시스템'}</span>
                              </td>
                              <td className="nowrap">{log.actionLabel}</td>
                              <td>
                                <b>{log.targetLabel ?? '-'}</b>
                                <div className="muted">{group.label}</div>
                              </td>
                              <Changes>
                                {changes.map((c) => (
                                  <div key={c}>{c}</div>
                                ))}
                                {log.reason && <small>사유: {log.reason}</small>}
                                {changes.length === 0 && !log.reason && <span className="muted">-</span>}
                              </Changes>
                              <td className="nowrap col-wide">{log.user?.name ?? '시스템'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    </TableWrap>
                  )}
                </Paginated>
              )}
              {logs.data.length >= AUDIT_LOG_LIMIT && (
                <Limit>문서 수정이력까지 합친 최근 {AUDIT_LOG_LIMIT}건 안에서 보여 줍니다. 더 오래된 기록은 나오지 않습니다.</Limit>
              )}
            </>
          )}
        </CardBody>
      </Card>
    </>
  )
}
