import { shortenItemName } from '@/lib/itemName'

/**
 * 관리팀 화면의 품명. '·' 뒤(함께 쓰는 차종)와 너무 긴 뒷부분은 말줄임표로 줄이고,
 * 마우스를 올리면 전체 품명을 보여 줌(TitleTooltip).
 * 인쇄 양식은 전체 품명이 필요하므로 쓰지 않음. 정비원 화면은 마우스가 없어 눌러서 펼침
 */
export function ItemName({ name }: { name: string | null }) {
  if (!name) return null
  const short = shortenItemName(name)
  return short === name ? <>{name}</> : <span title={name}>{short}</span>
}
