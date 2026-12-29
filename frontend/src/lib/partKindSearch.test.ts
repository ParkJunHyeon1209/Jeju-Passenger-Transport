import { describe, expect, it } from 'vitest'
import type { Alias, Synonym } from '@/types/domain'
import { suggestPartKinds } from './partKindSearch'

const kinds = ['브레이크 패드', '엔진오일', '오일필터', '쇽업소버(전)'].map((name, i) => ({ id: i + 1, name, partGroup: '엔진' }))
const alias = (text: string, partKind: string, active = true): Alias => ({
  id: 0, alias: text, partKind, fixedCode: null, fixedVendor: null, source: 'INITIAL', active,
})
const aliases = [alias('앞패드 유니버스', '브레이크 패드'), alias('앞패드', '브레이크 패드'), alias('오일휠타', '오일필터'), alias('옛표기', '엔진오일', false)]
const synonyms: Synonym[] = [{ id: 1, sortOrder: 1, fromText: '쇼바', toText: '쇽업소버', note: null }]
const search = (text: string) => suggestPartKinds(text, kinds, aliases, synonyms)

describe('suggestPartKinds', () => {
  it('이름이 그 글로 시작하는 종류를 먼저 보여 준다', () => {
    expect(search('오일').map((s) => s.text)).toEqual(['오일필터', '엔진오일'])
  })
  it('띄어쓰기를 따지지 않는다', () => {
    expect(search('브레이크패').map((s) => s.text)).toEqual(['브레이크 패드'])
  })
  it('별칭으로 찾으면 가장 짧은 별칭을 함께 알려 준다', () => {
    expect(search('앞패')).toEqual([{ value: 1, text: '브레이크 패드', note: '앞패드' }])
  })
  it('유사어로 바꿔서도 찾는다', () => {
    expect(search('쇼바').map((s) => s.text)).toEqual(['쇽업소버(전)'])
  })
  it('초성으로 이름·별칭·유사어를 찾는다', () => {
    expect(search('ㅂㄹㅇㅋ ㅍㄷ').map((s) => s.text)).toEqual(['브레이크 패드'])
    expect(search('ㅇㅍㄷ')).toEqual([{ value: 1, text: '브레이크 패드', note: '앞패드' }])
    expect(search('ㅅㅂ').map((s) => s.text)).toEqual(['쇽업소버(전)'])
  })
  it('사용 중지한 별칭과 관련 없는 글은 찾지 않는다', () => {
    expect(search('옛표기')).toEqual([])
    expect(search('없는말')).toEqual([])
  })
})
