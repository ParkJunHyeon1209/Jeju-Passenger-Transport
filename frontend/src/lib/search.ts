/** 초성으로 쓰는 자음. 한글 글자 코드의 초성 순서와 같음 */
const CHOSUNG = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
/** 받침. 한글 글자 코드의 종성 순서와 같음(맨 앞은 받침 없음) */
const JONGSUNG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ']
/** 자음을 이어 치면 한 글자로 합쳐지는 것(ㅂㅅ → ㅄ). 윈도우 한글 입력기에서 생김 */
const CLUSTERS: Record<string, string> = {
  ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ',
}
const FIRST = '가'.charCodeAt(0)
const LAST = '힣'.charCodeAt(0)
/** 초성 하나에 딸린 글자 수(중성 21 × 종성 28) */
const PER_CHOSUNG = 588

/** 검색어에 초성(홀로 쓴 자음)이 있는지 */
export const hasChosung = (keyword: string) => /[ㄱ-ㅎ]/.test(keyword)

const literal = (char: string) => char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 그 자음이거나, 그 자음으로 시작하는 글자 */
const startsWith = (consonant: string) => {
  const from = FIRST + CHOSUNG.indexOf(consonant) * PER_CHOSUNG
  return `[${consonant}${String.fromCharCode(from)}-${String.fromCharCode(from + PER_CHOSUNG - 1)}]`
}

/**
 * 받침이 있는 글자 뒤에 초성이 이어지면, 받침이 다음 글자의 초성이었을 수도 있음.
 * ‘브ㄹㅇㅋ’를 치면 입력기가 ‘블ㅇㅋ’로 만들기 때문. 그래서 ‘블’과 ‘브+ㄹ’을 모두 찾음
 */
const syllable = (char: string) => {
  const code = char.charCodeAt(0)
  const jong = code >= FIRST && code <= LAST ? JONGSUNG[(code - FIRST) % 28] : ''
  if (!jong) return literal(char)
  const [kept, moved] = CLUSTERS[jong] ?? ['', jong]
  const rest = String.fromCharCode(code - JONGSUNG.indexOf(jong) + JONGSUNG.indexOf(kept))
  return `(?:${char}|${rest}\\s*${startsWith(moved)})`
}

const chosungPattern = (keyword: string) => {
  const chars = [...keyword.replace(/\s+/g, '').replace(/[ㄱ-ㅎ]/g, (c) => CLUSTERS[c] ?? c)]
  return new RegExp(
    chars
      .map((char, i) =>
        CHOSUNG.includes(char) ? startsWith(char) : hasChosung(chars[i + 1] ?? '') ? syllable(char) : literal(char),
      )
      .join('\\s*'),
    'i',
  )
}

/** 목록의 줄마다 같은 검색어로 부르므로 마지막 것을 다시 씀 */
let last = { keyword: '', pattern: /(?:)/ }

/**
 * 글에서 검색어와 맞는 곳. 없으면 null. 대소문자는 따지지 않음.
 * 검색어에 초성이 있으면 ‘ㅂㄹㅇㅋ’·‘브레ㅇㅋ’로 ‘브레이크’를 찾고, 이때는 띄어쓰기도 따지지 않음
 */
export function findKeyword(text: string, keyword: string): { at: number; length: number } | null {
  if (!hasChosung(keyword)) {
    const at = text.toLowerCase().indexOf(keyword.toLowerCase())
    return at < 0 ? null : { at, length: keyword.length }
  }
  if (last.keyword !== keyword) last = { keyword, pattern: chosungPattern(keyword) }
  const found = last.pattern.exec(text)
  return found && { at: found.index, length: found[0].length }
}

/** 검색어가 값 중 하나에 들어 있는지(대소문자 구분 없음, 초성 가능). 검색어가 비면 모두 맞음 */
export const includesKeyword = (keyword: string, ...values: (string | number | null | undefined)[]) => {
  const k = keyword.trim()
  return !k || values.some((v) => v != null && findKeyword(String(v), k) !== null)
}
