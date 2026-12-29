import { describe, expect, it } from 'vitest'
import { findKeyword, includesKeyword } from './search'

describe('includesKeyword', () => {
  it('검색어가 비면 모두 맞고, 대소문자를 따지지 않는다', () => {
    expect(includesKeyword('  ', '아무거나')).toBe(true)
    expect(includesKeyword('brk', null, 'BRK-E1-001')).toBe(true)
    expect(includesKeyword('없음', '브레이크', undefined)).toBe(false)
  })
  it('초성으로 찾는다. 중간부터여도 되고 순서는 맞아야 한다', () => {
    expect(includesKeyword('ㅂㄹㅇㅋ', '브레이크 패드')).toBe(true)
    expect(includesKeyword('ㅍㄷ', '브레이크 패드')).toBe(true)
    expect(includesKeyword('ㄹㅂㅇㅋ', '브레이크 패드')).toBe(false)
  })
  it('초성은 띄어쓰기를 따지지 않는다', () => {
    expect(includesKeyword('ㅇㅋㅍㄷ', '브레이크 패드')).toBe(true)
    expect(includesKeyword('ㅍ ㄷ', '브레이크패드')).toBe(true)
  })
  it('글자·숫자·기호와 섞어 쓸 수 있다', () => {
    expect(includesKeyword('브레ㅇㅋ', '브레이크')).toBe(true)
    expect(includesKeyword('79ㅇ3105', '제주79아3105')).toBe(true)
    expect(includesKeyword('ㅅㅂ(ㅈ', '쇽업소버(전)')).toBe(true)
    expect(includesKeyword('ev ㅂㅌㄹ', 'EV 배터리')).toBe(true)
  })
  it('된소리는 따로 본다', () => {
    expect(includesKeyword('ㄲ', '가스켓')).toBe(false)
    expect(includesKeyword('ㅎ', '힣')).toBe(true)
  })
  it('입력기가 합친 자음(ㅂㅅ → ㅄ)을 풀어서 찾는다', () => {
    expect(includesKeyword('ㅄ', '버스')).toBe(true)
    expect(includesKeyword('ㄳㅋ', '가스켓')).toBe(true)
  })
  it('뒤 초성이 앞 글자의 받침으로 붙어도 찾는다', () => {
    expect(includesKeyword('블ㅇㅋ', '브레이크')).toBe(true)
    expect(includesKeyword('오잂ㅌ', '오일필터')).toBe(true)
    expect(includesKeyword('엔진ㅇㅇ', '엔진오일')).toBe(true)
  })
  it('초성이 없으면 적은 글자 그대로만 찾는다', () => {
    expect(includesKeyword('블', '브레이크')).toBe(false)
  })
})

describe('findKeyword', () => {
  it('맞는 곳의 자리와 길이를 알려 준다', () => {
    expect(findKeyword('브레이크 패드', 'ㅋㅍㄷ')).toEqual({ at: 3, length: 4 })
    expect(findKeyword('브레이크 패드', '패드')).toEqual({ at: 5, length: 2 })
    expect(findKeyword('브레이크 패드', 'ㅎ')).toBeNull()
  })
})
