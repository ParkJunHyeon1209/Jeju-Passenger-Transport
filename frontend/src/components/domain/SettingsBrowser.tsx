import styled from '@emotion/styled'
import { useState } from 'react'
import { Badge } from '@/components/ui/Badge'
import { Button, EditButton } from '@/components/ui/Button'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { Input } from '@/components/ui/Field'
import { Paginated } from '@/components/ui/Pagination'
import { EmptyState } from '@/components/ui/States'
import { SETTING_GROUPS, type SettingGroup, type SettingItem } from '@/types/domain'
import { GroupLayout, KindButton, KindList } from './GroupedStockTable'

const Search = styled.div`
  max-width: 360px;
  margin-bottom: 16px;
`

const List = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
`

const Row = styled.li`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, auto) auto;
  align-items: center;
  gap: 4px 16px;
  padding: 14px 0;
  border-top: 1px solid ${({ theme }) => theme.colors.border};

  &:first-of-type {
    border-top: none;
    padding-top: 0;
  }

  .name {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    font-weight: 600;
  }

  .value {
    max-width: 280px;
    font-weight: 700;
    text-align: right;
    overflow-wrap: anywhere;
  }

  .wide {
    grid-column: 1 / -1;
    margin: 0;
    max-width: 80ch;
    overflow-wrap: anywhere;
  }

  p {
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
  }

  small {
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`

const LongValue = styled.pre`
  grid-column: 1 / -1;
  margin: 4px 0 0;
  max-height: 360px;
  overflow: auto;
  padding: 10px 12px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.colors.surface};
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  ${({ theme }) => theme.typography.caption}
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

/** 접어 두는 값: JSON과 긴 문장(AI 프롬프트). 재촬영 안내처럼 한두 문장은 그대로 보임 */
const isFolded = (s: SettingItem, value: string) => s.type === 'JSON' || value.length > 120

function SettingRow({ setting: s, onEdit }: { setting: SettingItem; onEdit: () => void }) {
  const [open, setOpen] = useState(false)
  const value = s.value || s.defaultValue
  const folded = isFolded(s, value)
  const sentence = !folded && s.type === 'TEXT'

  return (
    <Row>
      <span className="name">
        {s.label}
        {s.changed && <Badge tone="info">기본값에서 바뀜</Badge>}
      </span>
      <span className="value">
        {folded ? (
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={open}
            aria-label={`${s.label} 내용 ${open ? '접기' : '보기'}`}
            onClick={() => setOpen(!open)}
          >
            {open ? '접기' : '내용 보기'}
          </Button>
        ) : (
          !sentence && (value || '비어 있음')
        )}
      </span>
      <EditButton size="sm" onClick={onEdit} aria-label={`${s.label} 수정`} />
      {sentence && <b className="wide">{value}</b>}
      {s.description && <p className="wide">{s.description}</p>}
      <small className="wide">
        {s.key}
        {s.changed && !folded && !sentence && ` · 기본값 ${s.defaultValue || '비어 있음'}`}
      </small>
      {folded && open && (
        <LongValue tabIndex={0} aria-label={`${s.label} 값`}>
          {prettyValue(value, s.type)}
        </LongValue>
      )}
    </Row>
  )
}

interface SettingsBrowserProps {
  settings: SettingItem[]
  /** 고른 분류. 비었거나 검색 결과가 없는 분류면 맨 위 분류 */
  selected: string | null
  onSelect: (group: SettingGroup) => void
  onEdit: (setting: SettingItem) => void
}

/** A-15 운영 설정. 왼쪽에서 분류를 고르면 오른쪽에 그 분류의 설정만 보임. 검색하면 결과가 있는 분류만 남음 */
export function SettingsBrowser({ settings, selected, onSelect, onEdit }: SettingsBrowserProps) {
  const [keyword, setKeyword] = useState('')
  const word = keyword.trim().toLowerCase()
  const found = word
    ? settings.filter((s) => [s.label, s.description, s.key].some((text) => text.toLowerCase().includes(word)))
    : settings
  const groups = SETTING_GROUPS.map((g) => ({ ...g, items: found.filter((s) => s.group === g.value) })).filter(
    (g) => g.items.length > 0,
  )
  const current = groups.find((g) => g.value === selected) ?? groups[0]

  return (
    <>
      <Search>
        <Input
          type="search"
          placeholder="설정 이름·설명·키 검색"
          aria-label="설정 검색"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
      </Search>
      {!current ? (
        <EmptyState>해당하는 설정이 없습니다.</EmptyState>
      ) : (
        <GroupLayout>
          <KindList aria-label="설정 분류">
            {groups.map((g) => (
              <li key={g.value}>
                <KindButton
                  type="button"
                  $active={g === current}
                  aria-pressed={g === current}
                  onClick={() => onSelect(g.value)}
                >
                  <span className="name">{g.label}</span>
                  <span className="count">{g.items.length}개</span>
                </KindButton>
              </li>
            ))}
          </KindList>
          <Card>
            <CardHeader title={current.label} />
            <CardBody>
              <Paginated items={current.items} resetKey={`${current.value}|${word}`}>
                {(items) => (
                  <List>
                    {items.map((s) => (
                      <SettingRow key={s.key} setting={s} onEdit={() => onEdit(s)} />
                    ))}
                  </List>
                )}
              </Paginated>
            </CardBody>
          </Card>
        </GroupLayout>
      )}
    </>
  )
}
