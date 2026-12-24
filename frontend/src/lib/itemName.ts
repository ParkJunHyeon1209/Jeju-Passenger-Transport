/** 화면에서 품명을 보여 줄 최대 글자 수. 넘으면 뒤를 말줄임표로 바꿈 */
export const ITEM_NAME_MAX = 30

/** 첫 '·' 앞까지만 남기고, 그래도 길면 최대 글자 수에서 자름. 줄일 것이 없으면 그대로 */
export function shortenItemName(name: string) {
  const dot = name.indexOf('·')
  // 이모지처럼 두 칸을 쓰는 글자가 반으로 잘리지 않게 글자 단위로 셈
  const chars = [...(dot > 0 ? name.slice(0, dot) : name)]
  if (dot <= 0 && chars.length <= ITEM_NAME_MAX) return name
  return `${chars.slice(0, ITEM_NAME_MAX).join('').trimEnd()}…`
}
