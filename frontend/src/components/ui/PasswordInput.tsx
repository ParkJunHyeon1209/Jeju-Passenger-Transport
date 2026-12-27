import styled from '@emotion/styled'
import { useRef, useState, type ComponentProps } from 'react'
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
  /* 눈·지우기 버튼 자리 */
  padding-right: 80px;

  &[data-masked='true'] {
    -webkit-text-security: disc;
    text-security: disc;
  }
`

const Actions = styled.span`
  position: absolute;
  top: 0;
  right: 4px;
  display: flex;
  height: 100%;
`

const Action = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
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

/** 지우기 버튼의 회색 동그라미 */
const ClearMark = styled.span`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: ${({ theme }) => theme.colors.borderStrong};

  button:hover > & {
    background: ${({ theme }) => theme.colors.textMuted};
  }

  svg {
    color: #fff;
  }
`

interface PasswordInputProps extends Omit<ComponentProps<typeof Input>, 'type' | 'value' | 'onChange' | 'ref'> {
  value: string
  onChange: (value: string) => void
}

/**
 * 비밀번호 칸. 글자를 넣으면 오른쪽에 보기(눈)·지우기(×) 버튼이 나옴. 눈은 지금 상태를 나타냄(가리면 빗금).
 * Label 안에 넣을 때는 버튼 이름이 칸 이름에 섞이지 않게 aria-label도 같이 줌
 */
export function PasswordInput({ value, onChange, ...props }: PasswordInputProps) {
  const input = useRef<HTMLInputElement>(null)
  const [visible, setVisible] = useState(false)

  const change = (next: string) => {
    // 비웠다가 다시 쓰면 가린 상태로 시작
    if (!next) setVisible(false)
    onChange(next)
  }

  return (
    <Wrap>
      <Control
        ref={input}
        type="text"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        {...NO_PASSWORD_MANAGER}
        {...props}
        value={value}
        onChange={(e) => change(e.target.value)}
        data-masked={!visible}
      />
      {value && (
        // 버튼을 눌러도 입력하던 칸의 커서가 그대로 있게 함
        <Actions onMouseDown={(e) => e.preventDefault()}>
          <Action
            type="button"
            aria-label={visible ? '비밀번호 숨기기' : '비밀번호 보기'}
            onClick={() => setVisible((v) => !v)}
          >
            <Icon name={visible ? 'eye' : 'eyeOff'} />
          </Action>
          <Action
            type="button"
            aria-label="비밀번호 지우기"
            onClick={() => {
              change('')
              input.current?.focus()
            }}
          >
            <ClearMark>
              <Icon name="x" size={12} strokeWidth={3} />
            </ClearMark>
          </Action>
        </Actions>
      )}
    </Wrap>
  )
}
