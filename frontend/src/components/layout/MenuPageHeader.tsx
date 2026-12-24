import styled from '@emotion/styled'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { PageHeader } from '@/components/ui/Card'
import { CountBadge } from '@/components/ui/CountBadge'
import { Icon } from '@/components/ui/Icon'
import { useIsServerAdmin } from '@/hooks/useIsServerAdmin'
import { ADMIN_MENU, pageOf } from '@/lib/adminMenu'
import { IN_PANE } from '@/lib/pageWindow'
import { menuLink, usePageTabsStore } from '@/stores/usePageTabsStore'

const Path = styled.nav`
  margin-bottom: 6px;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textBody};

  ol {
    display: flex;
    align-items: center;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  a:hover {
    text-decoration: underline;
  }

  select {
    height: 28px;
    padding: 0 6px;
    border: 1px solid ${({ theme }) => theme.colors.borderStrong};
    border-radius: ${({ theme }) => theme.radius.sm};
    background: ${({ theme }) => theme.colors.background};
    color: inherit;
    font: inherit;
  }
`

const Title = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 8px;
`

interface MenuPageHeaderProps {
  /** 제목 옆 개수 */
  count?: number
  description?: ReactNode
  actions?: ReactNode
}

/**
 * 하위 메뉴 화면의 머리. 제목은 주소로 찾은 메뉴 이름이라 왼쪽 메뉴·위쪽 탭과 늘 같고, 위에 '대메뉴 › 하위 메뉴' 경로를 둠.
 * 나란히 보기의 오른쪽에는 왼쪽 메뉴가 없으므로, 거기서만 경로의 하위 메뉴를 골라 옮길 수 있음
 */
export function MenuPageHeader({ count, description, actions }: MenuPageHeaderProps) {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const isServerAdmin = useIsServerAdmin()
  const tabs = usePageTabsStore((s) => s.tabs)
  const page = pageOf(pathname, search)
  const group = ADMIN_MENU.find((m) => m.to === page?.group)
  if (!page || !group) return null

  const open = (key: string) => {
    const { to, state } = menuLink(tabs, key, group.to)
    navigate(to, { state })
  }

  return (
    <>
      <Path aria-label="현재 위치">
        <ol>
          <li>{group.param ? group.label : <Link to={group.to}>{group.label}</Link>}</li>
          <li>
            <Icon name="chevronRight" size={14} />
            {IN_PANE && group.param ? (
              <select aria-label={`${group.label} 화면 고르기`} value={page.key} onChange={(e) => open(e.target.value)}>
                {group.children?.map((c) => {
                  const denied = !!c.serverAdminOnly && !isServerAdmin
                  return (
                    <option key={c.to} value={c.to} disabled={denied}>
                      {c.label}
                      {denied && ' (권한 없음)'}
                    </option>
                  )
                })}
              </select>
            ) : (
              <span aria-current="page">{page.title}</span>
            )}
          </li>
        </ol>
      </Path>
      <PageHeader
        title={
          count === undefined ? (
            page.title
          ) : (
            <Title>
              {page.title}
              <CountBadge count={count} />
            </Title>
          )
        }
        description={description}
        actions={actions}
      />
    </>
  )
}
