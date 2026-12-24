import { css, type Theme } from '@emotion/react'
import styled from '@emotion/styled'
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { Link, type LinkProps } from 'react-router'
import { Icon, type IconName } from './Icon'

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost'
export type ButtonSize = 'sm' | 'md' | 'lg'

interface StyleProps {
  $variant: ButtonVariant
  $size: ButtonSize
  $block: boolean
}

const variantStyle = (theme: Theme, variant: ButtonVariant) => {
  switch (variant) {
    case 'primary':
      return css`
        background: ${theme.colors.primary};
        color: #fff;
        border-color: ${theme.colors.primary};
        &:hover:not(:disabled) {
          background: ${theme.colors.primaryDark};
        }
      `
    case 'danger':
      return css`
        background: #fff;
        color: ${theme.status.danger.fg};
        border-color: ${theme.status.danger.border};
        &:hover:not(:disabled) {
          background: ${theme.status.danger.bg};
        }
      `
    case 'ghost':
      return css`
        background: transparent;
        color: ${theme.colors.textBody};
        border-color: transparent;
        &:hover:not(:disabled) {
          background: ${theme.colors.surface};
          color: ${theme.colors.text};
        }
      `
    default:
      return css`
        background: #fff;
        color: ${theme.colors.text};
        border-color: ${theme.colors.borderStrong};
        &:hover:not(:disabled) {
          background: ${theme.colors.surface};
        }
      `
  }
}

const SIZE = {
  sm: { height: '32px', padding: '0 12px', type: 'label' },
  md: { height: '40px', padding: '0 16px', type: 'bodyStrong' },
  lg: { height: '52px', padding: '0 20px', type: 'cardTitle' },
} as const

const baseStyle = ({ theme, $variant, $size, $block }: StyleProps & { theme: Theme }) => css`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: ${SIZE[$size].height};
  padding: ${SIZE[$size].padding};
  width: ${$block ? '100%' : 'auto'};
  border: 1px solid;
  border-radius: ${theme.radius.sm};
  ${theme.typography[SIZE[$size].type]}
  white-space: nowrap;
  transition:
    background 0.15s,
    color 0.15s;
  ${variantStyle(theme, $variant)}

  &:focus-visible {
    outline: 2px solid ${theme.colors.primary};
    outline-offset: 3px;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }
`

const StyledButton = styled.button<StyleProps>(baseStyle)
const StyledLink = styled(Link, { shouldForwardProp: (prop) => !prop.startsWith('$') })<StyleProps>(baseStyle)

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  block?: boolean
  icon?: IconName
  loading?: boolean
  ref?: Ref<HTMLButtonElement>
  children?: ReactNode
}

export function Button({
  variant = 'secondary',
  size = 'md',
  block = false,
  icon,
  loading = false,
  disabled,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <StyledButton
      type={type}
      $variant={variant}
      $size={size}
      $block={block}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {icon && <Icon name={icon} size={size === 'lg' ? 20 : 16} />}
      {loading ? '처리 중…' : children}
    </StyledButton>
  )
}

type ActionButtonProps = Omit<ButtonProps, 'variant' | 'icon'>

/** 수정 버튼(연필 · 진한 줄 테두리). 글자는 기본 ‘수정’이고 ‘재고 수량 수정’처럼 바꿀 수 있음 */
export function EditButton({ children = '수정', ...props }: ActionButtonProps) {
  return (
    <Button {...props} variant="secondary" icon="edit">
      {children}
    </Button>
  )
}

/** 삭제 버튼(휴지통 · 위험 글자와 테두리). 글자는 기본 ‘삭제’이고 ‘줄 삭제’처럼 바꿀 수 있음 */
export function DeleteButton({ children = '삭제', ...props }: ActionButtonProps) {
  return (
    <Button {...props} variant="danger" icon="trash">
      {children}
    </Button>
  )
}

interface LinkButtonProps extends LinkProps {
  variant?: ButtonVariant
  size?: ButtonSize
  block?: boolean
  icon?: IconName
}

/** 버튼 모양의 링크(a 안에 button을 넣지 않기 위함) */
export function LinkButton({ variant = 'secondary', size = 'md', block = false, icon, children, ...props }: LinkButtonProps) {
  return (
    <StyledLink $variant={variant} $size={size} $block={block} {...props}>
      {icon && <Icon name={icon} size={size === 'lg' ? 20 : 16} />}
      {children}
    </StyledLink>
  )
}
