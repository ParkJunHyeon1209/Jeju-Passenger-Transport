import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { useSettingsQuery, useUsersQuery } from '@/api/queries'
import { HealthCard } from '@/components/domain/HealthCard'
import { SettingsBrowser } from '@/components/domain/SettingsBrowser'
import { MyPasswordDialog, SettingEditDialog, UserFormDialog } from '@/components/domain/SettingsDialogs'
import { DeleteUserDialog, HandOverDialog, ReactivateDialog, UnlockDialog } from '@/components/domain/UserAccountDialogs'
import { MenuPageHeader } from '@/components/layout/MenuPageHeader'
import { Badge } from '@/components/ui/Badge'
import { Button, DeleteButton, EditButton } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { Paginated } from '@/components/ui/Pagination'
import { ErrorState, Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { useAuthStore } from '@/stores/useAuthStore'
import { ROLE_LABEL, SHIFT_LABEL, type SettingItem, type UserAccount } from '@/types/domain'

type Tab = 'users' | 'system' | 'health'
const TABS: Tab[] = ['users', 'system', 'health']

const DESCRIPTION: Partial<Record<Tab, string>> = {
  health: '서버가 일하는 데 필요한 연결과 설정을 확인합니다.',
}

type AccountAction = 'unlock' | 'handOver' | 'reactivate' | 'password' | 'edit' | 'delete'

/** 로그인할 수 있는 상태인지. 문제가 없으면 배지 없이 글자만 */
function AccountStatus({ user }: { user: UserAccount }) {
  if (!user.active) return <Badge>사용 중지</Badge>
  if (user.locked) return <Badge tone="danger">잠김</Badge>
  if (!user.passwordSet) return <Badge tone="warning">비밀번호 없음</Badge>
  if (user.passwordTemporary) return <Badge tone="info">임시 비밀번호</Badge>
  return <span className="muted">정상</span>
}

/** 계정 관리 버튼. 자기 계정은 비밀번호 변경과 수정만 할 수 있음 */
function AccountActions({ user, onAction }: { user: UserAccount; onAction: (action: AccountAction) => void }) {
  const myId = useAuthStore((s) => s.user?.id)
  const self = user.id === myId
  const canSignIn = !user.locked && user.passwordSet && !user.passwordTemporary
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 4, whiteSpace: 'nowrap' }}>
      {self && (
        <Button size="sm" aria-label="내 비밀번호 변경" onClick={() => onAction('password')}>
          비밀번호 변경
        </Button>
      )}
      {!self && user.active && user.locked && (
        <Button size="sm" aria-label={`${user.name} 잠금 해제`} onClick={() => onAction('unlock')}>
          잠금 해제
        </Button>
      )}
      {!self && user.active && user.role === 'ADMIN' && (
        <Button
          size="sm"
          disabled={!canSignIn}
          title={canSignIn ? undefined : '비밀번호를 정하고 로그인할 수 있는 사람에게만 넘길 수 있습니다.'}
          aria-label={`${user.name}에게 서버 관리자 넘기기`}
          onClick={() => onAction('handOver')}
        >
          관리자 넘기기
        </Button>
      )}
      {!user.active && (
        <Button size="sm" aria-label={`${user.name} 다시 사용`} onClick={() => onAction('reactivate')}>
          다시 사용
        </Button>
      )}
      {/* 좁은 화면에서 줄이 바뀌어도 수정·삭제는 함께 둠 */}
      <div style={{ display: 'flex', gap: 4 }}>
        <EditButton size="sm" aria-label={`${user.name} 수정`} onClick={() => onAction('edit')} />
        {!self && (
          <DeleteButton size="sm" aria-label={`${user.name} 삭제`} onClick={() => onAction('delete')} />
        )}
      </div>
    </div>
  )
}

const ACCOUNT_DIALOG = {
  unlock: UnlockDialog,
  handOver: HandOverDialog,
  reactivate: ReactivateDialog,
  password: MyPasswordDialog,
  edit: UserFormDialog,
  delete: DeleteUserDialog,
}

/** A-14 계정 관리 */
function UsersCard() {
  const users = useUsersQuery()
  const [adding, setAdding] = useState(false)
  const [target, setTarget] = useState<{ action: AccountAction; user: UserAccount } | null>(null)
  const AccountDialog = target && ACCOUNT_DIALOG[target.action]

  return (
    <Card>
      <CardHeader
        title="계정 관리"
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
          <Paginated items={users.data}>
            {(rows) => (
              <TableWrap>
                <Table>
                  <caption className="sr-only">계정 관리</caption>
                  <thead>
                    <tr>
                      <th scope="col">이름</th>
                      <th scope="col">역할</th>
                      <th scope="col">계정 상태</th>
                      <th scope="col">
                        <span className="sr-only">계정 관리</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <b>{u.name}</b>
                          <div className="muted">{u.email}</div>
                        </td>
                        <td>
                          {u.role === 'SERVER_ADMIN' ? (
                            <Badge tone="warning" icon="settings">
                              {ROLE_LABEL[u.role]}
                            </Badge>
                          ) : (
                            ROLE_LABEL[u.role]
                          )}
                          {u.shiftType && <span className="muted"> · {SHIFT_LABEL[u.shiftType]}</span>}
                        </td>
                        <td>
                          <AccountStatus user={u} />
                        </td>
                        <td>
                          <AccountActions user={u} onAction={(action) => setTarget({ action, user: u })} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </TableWrap>
            )}
          </Paginated>
        )}
      </CardBody>
      {adding && <UserFormDialog onClose={() => setAdding(false)} />}
      {AccountDialog && <AccountDialog user={target.user} onClose={() => setTarget(null)} />}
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

/** 설정(서버 관리자 전용): 계정 관리, 운영 설정, 서버 상태. 탭과 분류는 주소에 남아 새로고침해도 그대로 */
export function SettingsPage() {
  const [params, setParams] = useSearchParams()
  const tab = TABS.find((t) => t === params.get('tab')) ?? 'users'

  return (
    <>
      <MenuPageHeader description={DESCRIPTION[tab]} />
      {tab === 'users' && <UsersCard />}
      {tab === 'health' && <HealthCard />}
      {tab === 'system' && (
        <SystemSettings
          group={params.get('group')}
          onGroup={(group) => setParams({ tab: 'system', group }, { replace: true })}
        />
      )}
    </>
  )
}
