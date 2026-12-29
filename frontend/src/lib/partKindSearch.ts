import type { Alias, PartKind, Synonym } from '@/types/domain'

export interface KindSuggestion {
  value: number
  text: string
  /** 이름이 아니라 별칭으로 찾았으면 그 별칭 */
  note?: string
}

/** 띄어쓰기·대소문자를 뺀 글. 같은 이름인지 볼 때 씀 */
export const squash = (text: string) => text.replace(/\s+/g, '').toUpperCase()

/** 유사어(쇼바→쇽업소버)를 위에서부터 차례로 바꿈. 서버가 서류 표기를 다루는 방식과 같음 */
const applySynonyms = (text: string, synonyms: Synonym[]) =>
  synonyms.reduce((t, s) => {
    const from = squash(s.fromText)
    return from ? t.replaceAll(from, squash(s.toText ?? '')) : t
  }, text)

/**
 * 적은 글과 관련된 부품종류. 띄어쓰기·대소문자는 따지지 않음.
 * 순서: 이름이 그 글로 시작 → 이름에 들어 있음 → 별칭이 그 글로 시작 → 별칭에 들어 있음 → 유사어로 바꾸면 이름에 들어 있음
 */
export function suggestPartKinds(
  text: string,
  kinds: Pick<PartKind, 'id' | 'name'>[],
  aliases: Alias[],
  synonyms: Synonym[],
): KindSuggestion[] {
  const query = squash(text)
  if (!query) return kinds.map((k) => ({ value: k.id, text: k.name }))
  const replaced = applySynonyms(query, synonyms)

  // 부품종류마다 맞는 별칭 하나(그 글로 시작하는 것, 짧은 것 먼저)
  const matched = new Map<string, { alias: string; starts: boolean }>()
  for (const { alias, partKind, active } of aliases) {
    const at = active ? squash(alias).indexOf(query) : -1
    if (at < 0) continue
    const starts = at === 0
    const best = matched.get(partKind)
    if (!best || (starts !== best.starts ? starts : alias.length < best.alias.length)) matched.set(partKind, { alias, starts })
  }

  return kinds
    .flatMap((kind) => {
      const found = { value: kind.id, text: kind.name }
      const at = squash(kind.name).indexOf(query)
      if (at >= 0) return { rank: at === 0 ? 0 : 1, found }
      const alias = matched.get(kind.name)
      if (alias) return { rank: alias.starts ? 2 : 3, found: { ...found, note: alias.alias } }
      if (replaced && replaced !== query && squash(kind.name).includes(replaced)) return { rank: 4, found }
      return []
    })
    .sort((a, b) => a.rank - b.rank)
    .map((m) => m.found)
}
