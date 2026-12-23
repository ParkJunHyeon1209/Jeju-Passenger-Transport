import styled from '@emotion/styled'
import type { ComponentProps } from 'react'
import { Input } from './Field'

/**
 * 브라우저 비밀번호 관리자의 저장 계정 목록·"강력한 비밀번호 추천"이 뜨지 않게 함.
 * 크롬은 type="password" 칸이 있으면 autocomplete 값과 상관없이 목록을 띄우므로,
 * 비밀번호 칸을 text로 두고 글자만 CSS로 가림. 아래 data 속성은 1Password·LastPass·Bitwarden 등 확장 프로그램용.
 */
export const NO_PASSWORD_MANAGER = {
  'data-1p-ignore': true,
  'data-lpignore': 'true',
  'data-bwignore': true,
  'data-form-type': 'other',
} as const

const Masked = styled(Input)`
  -webkit-text-security: disc;
  text-security: disc;
`

interface PasswordInputProps extends Omit<ComponentProps<typeof Input>, 'type'> {
  /** 글자를 그대로 보여 줌 */
  visible?: boolean
}

/** 비밀번호 칸 */
export function PasswordInput({ visible = false, ...props }: PasswordInputProps) {
  const Control = visible ? Input : Masked
  return (
    <Control type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} {...NO_PASSWORD_MANAGER} {...props} />
  )
}
