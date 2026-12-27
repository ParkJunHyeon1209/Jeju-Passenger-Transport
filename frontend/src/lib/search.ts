/** 검색어가 값 중 하나에 들어 있는지(대소문자 구분 없음). 검색어가 비면 모두 맞음 */
export const includesKeyword = (keyword: string, ...values: (string | number | null | undefined)[]) => {
  const k = keyword.trim().toLowerCase()
  return !k || values.some((v) => v != null && String(v).toLowerCase().includes(k))
}
