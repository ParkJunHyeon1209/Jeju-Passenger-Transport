import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { useSettingsQuery, useUsersQuery } from '@/api/queries'
import { SettingsBrowser } from '@/components/domain/SettingsBrowser'
import { SettingEditDialog, UserCreateDialog } from '@/components/domain/SettingsDialogs'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/Card'
import { ErrorState, Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { Tabs } from '@/components/ui/Tabs'
import { ROLE_LABEL, SHIFT_LABEL, type SettingItem } from '@/types/domain'

type Tab = 'users' | 'system'

/** A-14 사용자 */
function UsersCard() {
  const users = useUsersQuery()
  const [adding, setAdding] = useState(false)

  return (
    <Card>
      <CardHeader
        title="사용자"
        actions={
          <Button size="sm" variant="primary" icon="plus" onClick={() => setAdding(true)}>
            사용자 추가
          </Button>
        }
      />
      <CardBody>
        {users.isPending ? (
          <Loading />
        ) : users.error ? (
          <ErrorState error={users.error} onRetry={() => users.refetch()} />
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
                {users.data.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <b>{u.name}</b>
                    </td>
                    <td>
                      {u.role === 'SERVER_ADMIN' ? (
                        <Badge tone="warning" icon="settings">
                          {ROLE_LABEL[u.role]}
                        </Badge>
                      ) : (
                        ROLE_LABEL[u.role]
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
      {adding && <UserCreateDialog onClose={() => setAdding(false)} />}
    </Card>
  )
}

/** A-15 운영 설정 */
function SystemSettings({ group, onGroup }: { group: string | null; onGroup: (group: string) => void }) {
  const settings = useSettingsQuery()
  const [editing, setEditing] = useState<SettingItem | null>(null)

  if (settings.isPending) return <Loading />
  if (settings.error) return <ErrorState error={settings.error} onRetry={() => settings.refetch()} />
  return (
    <>
      <SettingsBrowser settings={settings.data} selected={group} onSelect={onGroup} onEdit={setEditing} />
      {editing && <SettingEditDialog setting={editing} onClose={() => setEditing(null)} />}
    </>
  )
}

/** 설정(서버 관리자 전용): 사용자, 운영 설정. 탭과 분류는 주소에 남아 새로고침해도 그대로 */
export function SettingsPage() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'system' ? 'system' : 'users'

  return (
    <>
      <PageHeader title="설정" />
      <div style={{ marginBottom: 16 }}>
        <Tabs<Tab>
          label="설정"
          value={tab}
          onChange={(v) => setParams({ tab: v }, { replace: true })}
          items={[
            { value: 'users', label: '사용자' },
            { value: 'system', label: '운영 설정' },
          ]}
        />
      </div>
      {tab === 'users' ? (
        <UsersCard />
      ) : (
        <SystemSettings
          group={params.get('group')}
          onGroup={(group) => setParams({ tab: 'system', group }, { replace: true })}
        />
      )}
    </>
  )
}
