import styled from '@emotion/styled'
import { useState, type ComponentProps } from 'react'
import { Input } from './Field'
import { Icon } from './Icon'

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

const Wrap = styled.span`
  position: relative;
  display: block;
`

const Control = styled(Input)`
  padding-right: 44px;

  &[data-masked='true'] {
    -webkit-text-security: disc;
    text-security: disc;
  }
`

const Toggle = styled.button`
  position: absolute;
  top: 0;
  right: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 100%;
  padding: 0;
  border: none;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: none;
  color: ${({ theme }) => theme.colors.textMuted};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.text};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: -4px;
  }
`

/**
 * 비밀번호 칸. 오른쪽 눈 버튼으로 글자를 보이거나 가림.
 * Label 안에 넣을 때는 버튼 이름이 칸 이름에 섞이지 않게 aria-label도 같이 줌
 */
export function PasswordInput(props: Omit<ComponentProps<typeof Input>, 'type'>) {
  const [visible, setVisible] = useState(false)
  return (
    <Wrap>
      <Control
        type="text"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        {...NO_PASSWORD_MANAGER}
        {...props}
        data-masked={!visible}
      />
      <Toggle
        type="button"
        aria-label={visible ? '비밀번호 숨기기' : '비밀번호 보기'}
        // 눌러도 입력하던 칸의 커서가 그대로 있게 함
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setVisible((v) => !v)}
      >
        <Icon name={visible ? 'eyeOff' : 'eye'} />
      </Toggle>
    </Wrap>
  )
}
