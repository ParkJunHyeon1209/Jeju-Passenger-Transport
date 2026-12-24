/** 어느 목록이든 한 쪽에 보여 주는 건수 */
export const PAGE_SIZE = 20

/** 마지막 쪽(0부터). 비어 있어도 0 */
export const lastPageOf = (total: number, size = PAGE_SIZE) => Math.max(0, Math.ceil(total / size) - 1)

/**
 * 쪽 번호 버튼(0부터). null은 건너뛴 자리(…).
 * 7쪽까지는 모두, 그보다 많으면 처음·끝과 지금 쪽 둘레만. 넘겨도 버튼 자리가 움직이지 않게 늘 7칸
 */
export function pageButtons(page: number, last: number): (number | null)[] {
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
  if (last < 7) return range(0, last)
  if (page <= 3) return [...range(0, 4), null, last]
  if (page >= last - 3) return [0, null, ...range(last - 4, last)]
  return [0, null, ...range(page - 1, page + 1), null, last]
}
