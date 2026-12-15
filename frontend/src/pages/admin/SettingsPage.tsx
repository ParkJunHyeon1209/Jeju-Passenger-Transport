import styled from '@emotion/styled'
import { useSettingsQuery, useUsersQuery } from '@/api/queries'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/Card'
import { Loading } from '@/components/ui/States'
import { Table, TableWrap } from '@/components/ui/Table'
import { toast } from '@/components/ui/Toast'
import { isLongSetting, SHIFT_LABEL } from '@/types/domain'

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
    grid-template-columns: 1fr auto;
    gap: 2px 16px;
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
    grid-template-columns: 1fr;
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

const notReady = () => toast('수정은 시안에서 동작하지 않습니다.', 'info')

/** A-14 사용자, A-15 설정값 */
export function SettingsPage() {
  const users = useUsersQuery()
  const settings = useSettingsQuery()

  return (
    <>
      <PageHeader title="설정" description="사용자 등록·역할과 운영 설정값을 관리합니다. 비밀값(API 키)은 서버 환경변수로만 둡니다." />
      <Grid>
        <Card>
          <CardHeader
            title="사용자"
            description="관리팀이 등록한 이메일로만 로그인할 수 있습니다."
            actions={
              <Button size="sm" variant="primary" icon="plus" onClick={notReady}>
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
          <CardHeader
            title="운영 설정"
            actions={
              <Button size="sm" onClick={notReady}>
                수정
              </Button>
            }
          />
          <CardBody>
            {settings.isPending ? (
              <Loading />
            ) : (
              <SettingList>
                {settings.data?.map((s) =>
                  isLongSetting(s) ? (
                    <div key={s.key} className="long">
                      <dt>{s.label}</dt>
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
                      <small>{s.description}</small>
                    </div>
                  ),
                )}
              </SettingList>
            )}
          </CardBody>
        </Card>
      </Grid>
    </>
  )
}
