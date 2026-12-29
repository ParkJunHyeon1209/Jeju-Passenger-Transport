import { useAliasesQuery, usePartKindsQuery, useSynonymsQuery } from '@/api/queries'
import { SearchSelect } from '@/components/ui/SearchSelect'
import { squash, suggestPartKinds } from '@/lib/partKindSearch'
import { hasChosung } from '@/lib/search'
import type { PartKind } from '@/types/domain'

interface PartKindSelectProps {
  /** 고른 부품종류의 id. 안 골랐으면 0 */
  value: number
  /** 고르면 그 부품종류, 칸을 비우면 null */
  onChange: (kind: PartKind | null) => void
  /** 등록된 종류를 고르지 않았을 때 보일 글(파일에 적혀 있던 이름 등) */
  unknownText?: string
  /** 넣으면 목록에 없는 이름을 새로 추가하는 항목을 보여 줌 */
  onCreate?: (name: string) => void
  placeholder?: string
  disabled?: boolean
  /** 확인이 필요한 칸(빨간 테두리) */
  invalid?: boolean
  'aria-label'?: string
}

/** 부품종류를 검색해 고르는 칸. 이름뿐 아니라 별칭·유사어로도 찾음 */
export function PartKindSelect({
  value,
  onChange,
  unknownText = '',
  onCreate,
  placeholder = '검색 (예: 쇼바)',
  disabled,
  invalid,
  'aria-label': ariaLabel = '부품종류',
}: PartKindSelectProps) {
  const { data: kinds = [], isPending } = usePartKindsQuery()
  const { data: aliases = [] } = useAliasesQuery()
  const { data: synonyms = [] } = useSynonymsQuery()

  return (
    <SearchSelect
      value={value}
      selectedText={kinds.find((k) => k.id === value)?.name ?? unknownText}
      aria-label={ariaLabel}
      placeholder={placeholder}
      disabled={disabled || isPending}
      invalid={invalid}
      search={(text) => suggestPartKinds(text, kinds, aliases, synonyms)}
      onChange={(id) => onChange(kinds.find((k) => k.id === id) ?? null)}
      createLabel={
        onCreate &&
        ((text) => (hasChosung(text) || kinds.some((k) => squash(k.name) === squash(text)) ? null : `‘${text}’ 새 부품종류로 추가`))
      }
      onCreate={onCreate}
    />
  )
}
