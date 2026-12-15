import styled from '@emotion/styled'
import { useState } from 'react'
import { useSettingsQuery, useUsersQuery } from '@/api/queries'
import { SettingEditDialog, UserCreateDialog } from '@/components/domain/SettingsDialogs'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/Card'
import { Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { useAuthStore } from '@/stores/useAuthStore'
import { isLongSetting, SHIFT_LABEL, type SettingItem } from '@/types/domain'

const Grid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: 1fr;
  }
`

const SettingList = styled.dl`
  margin: 0;

  div {
    display: grid;
    grid-template-columns: 1fr auto auto;
    align-items: start;
    gap: 2px 12px;
    padding: 12px 0;
    border-top: 1px solid ${({ theme }) => theme.colors.border};
  }

  div:first-of-type {
    border-top: none;
    padding-top: 0;
  }

  dt {
    font-weight: 600;
  }

  dd {
    margin: 0;
    max-width: 240px;
    font-weight: 700;
    text-align: right;
    overflow-wrap: anywhere;
  }

  small {
    grid-column: 1 / -1;
    font-size: 12px;
    color: ${({ theme }) => theme.colors.textSub};
  }

  /* 긴 값(판독 결과 JSON, AI 프롬프트): 이름·키 아래에 전체 폭으로 펼침 */
  div.long {
    grid-template-columns: 1fr auto;
  }

  div.long dd {
    order: 3;
    max-width: none;
    margin-top: 6px;
    text-align: left;
  }
`

const LongValue = styled.pre`
  margin: 0;
  max-height: 220px;
  overflow: auto;
  padding: 10px 12px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.colors.surface};
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
`

/** JSON이면 들여쓰기해 읽기 쉽게, 아니면(프롬프트 등) 그대로 */
function prettyValue(value: string, type: string) {
  if (type !== 'JSON') return value
  try {
    return JSON.stringify(JSON.parse(value), null, 2)
  } catch {
    return value
  }
}

/** A-14 사용자, A-15 설정값 */
export function SettingsPage() {
  const users = useUsersQuery()
  const settings = useSettingsQuery()
  const isServerAdmin = useAuthStore((s) => s.user?.isServerAdmin ?? false)
  const [addingUser, setAddingUser] = useState(false)
  const [editing, setEditing] = useState<SettingItem | null>(null)

  /** 줄 끝 수정 버튼. AI 연결 설정은 서버 관리 담당만 바꿀 수 있음 */
  const editButton = (s: SettingItem) => {
    const locked = s.serverAdminOnly && !isServerAdmin
    return (
      <Button
        size="sm"
        variant="ghost"
        icon="edit"
        onClick={() => setEditing(s)}
        disabled={locked}
        title={locked ? 'AI 연결 설정은 서버 관리 담당만 바꿀 수 있습니다.' : undefined}
        aria-label={`${s.label} 수정`}
      >
        수정
      </Button>
    )
  }

  return (
    <>
      <PageHeader title="설정" description="사용자 등록·역할과 운영 설정값을 관리합니다. 비밀값(API 키)은 서버 환경변수로만 둡니다." />
      <Grid>
        <Card>
          <CardHeader
            title="사용자"
            description="관리팀이 등록한 이메일로만 로그인할 수 있습니다."
            actions={
              <Button size="sm" variant="primary" icon="plus" onClick={() => setAddingUser(true)}>
                사용자 추가
              </Button>
            }
          />
          <CardBody>
            {users.isPending ? (
              <Loading />
            ) : (
              <TableWrap>
                <Table>
                  <caption className="sr-only">사용자</caption>
                  <thead>
                    <tr>
                      <th scope="col">이름</th>
                      <th scope="col">역할</th>
                      <th scope="col">근무</th>
                      <th scope="col">이메일</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.data?.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <b>{u.name}</b>
                        </td>
                        <td>
                          {u.role === 'ADMIN' ? <Badge tone="info">관리팀</Badge> : <Badge>정비원</Badge>}
                          {u.isServerAdmin && (
                            <>
                              {' '}
                              <Badge tone="warning" icon="settings">
                                서버 관리
                              </Badge>
                            </>
                          )}
                        </td>
                        <td className="muted">{u.shiftType ? SHIFT_LABEL[u.shiftType] : '-'}</td>
                        <td className="muted">{u.email}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableWrap>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="운영 설정" description="비워 두거나 ‘기본값으로’를 누르면 기본값을 씁니다. 바꾼 값은 수정이력에 남습니다." />
          <CardBody>
            {settings.isPending ? (
              <Loading />
            ) : (
              <SettingList>
                {settings.data?.map((s) =>
                  isLongSetting(s) ? (
                    <div key={s.key} className="long">
                      <dt>{s.label}</dt>
                      {editButton(s)}
                      <small>{s.description}</small>
                      <dd>
                        <LongValue tabIndex={0} aria-label={`${s.label} 값`}>
                          {prettyValue(s.value, s.type)}
                        </LongValue>
                      </dd>
                    </div>
                  ) : (
                    <div key={s.key}>
                      <dt>{s.label}</dt>
                      <dd>{s.value || '-'}</dd>
                      {editButton(s)}
                      <small>{s.description}</small>
                    </div>
                  ),
                )}
              </SettingList>
            )}
          </CardBody>
        </Card>
      </Grid>
      {addingUser && <UserCreateDialog onClose={() => setAddingUser(false)} />}
      {editing && <SettingEditDialog setting={editing} onClose={() => setEditing(null)} />}
    </>
  )
}
