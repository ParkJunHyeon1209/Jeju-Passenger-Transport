const MIN_LENGTH = 8
/** 서버(bcrypt)가 72바이트까지만 읽음 */
const MAX_BYTES = 72

/**
 * 새 비밀번호가 어긴 규칙을 모두 돌려줌. 서버는 처음 걸린 하나만 알려 줘서, 한 번에 보여 주려고 화면에서 먼저 검사함.
 * 최종 판단은 서버가 하므로 백엔드 PasswordPolicy가 바뀌면 여기도 맞춤
 */
export function passwordProblems(password: string, email: string): string[] {
  const problems: string[] = []
  if (password.length < MIN_LENGTH) problems.push(`비밀번호는 ${MIN_LENGTH}자 이상이어야 합니다.`)
  if (new TextEncoder().encode(password).length > MAX_BYTES)
    problems.push(`비밀번호가 너무 깁니다. 영문·숫자 기준 ${MAX_BYTES}자까지 쓸 수 있습니다.`)
  if (/^\p{Nd}+$/u.test(password)) problems.push('숫자만으로는 쓸 수 없습니다. 글자를 섞어 주세요.')
  if (new Set(password.split('')).size < 4) problems.push('서로 다른 글자를 4개 이상 써 주세요.')
  const id = email.split('@')[0].toLowerCase()
  if (id.length >= 4 && password.toLowerCase().includes(id))
    problems.push('이메일 아이디가 들어간 비밀번호는 쓸 수 없습니다.')
  return problems
}
