import styled from '@emotion/styled'
import { theme } from '../../styles/theme'

export const Label = styled.label`
  display: flex;
  flex-direction: column;
  gap: 6px;
  ${({ theme }) => theme.typography.label}
  color: ${({ theme }) => theme.colors.textBody};
`

const control = `
  height: 40px;
  padding: 0 12px;
  border-radius: 6px;
  font: inherit;
  ${theme.typography.body}
  background: #fff;
`

export const Input = styled.input`
  ${control}
  width: 100%;
  border: 1px solid ${({ theme }) => theme.colors.borderStrong};
  color: ${({ theme }) => theme.colors.text};

  &:focus {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 1px;
    border-color: ${({ theme }) => theme.colors.primary};
  }

  &[aria-invalid='true'] {
    border-color: ${({ theme }) => theme.status.danger.fg};
  }
`

export const Textarea = styled.textarea`
  min-height: 88px;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid ${({ theme }) => theme.colors.borderStrong};
  font: inherit;
  ${({ theme }) => theme.typography.body}
  resize: none;

  &:focus {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 1px;
    border-color: ${({ theme }) => theme.colors.primary};
  }
`

/** 체크 표시(흰 선). Icon의 check와 같은 모양 */
const checkMark = (path: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#fff' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'><path d='${path}'/></svg>`,
  )}")`

/**
 * 체크박스 네모. 브라우저 기본 모양 대신 입력칸과 같은 테두리, 고르면 남색 바탕에 흰 체크(일부만 고르면 가로줄).
 * 글자가 옆에 있으면 Checkbox로 감싸고, 표 안처럼 글자가 없으면 aria-label과 함께 혼자 씀
 */
export const CheckInput = styled.input`
  appearance: none;
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  margin: 0;
  vertical-align: middle;
  border: 1px solid ${({ theme }) => theme.colors.borderStrong};
  border-radius: 4px;
  background: #fff center / 14px no-repeat;
  cursor: pointer;
  transition:
    background-color 0.12s,
    border-color 0.12s;
  print-color-adjust: exact;

  &:hover:not(:disabled, :checked, :indeterminate),
  label:hover &:not(:disabled, :checked, :indeterminate) {
    border-color: ${({ theme }) => theme.colors.primary};
    background-color: ${({ theme }) => theme.colors.primarySoft};
  }

  &:checked,
  &:indeterminate {
    border-color: ${({ theme }) => theme.colors.primary};
    background-color: ${({ theme }) => theme.colors.primary};
  }

  &:checked {
    background-image: ${checkMark('m5 12.5 4.5 4.5L19 7.5')};
  }

  &:indeterminate {
    background-image: ${checkMark('M6 12h12')};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary};
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  /* 고대비 모드에서는 바탕색이 지워지므로 브라우저 기본 모양으로 되돌림 */
  @media (forced-colors: active) {
    appearance: auto;
  }
`

/** 체크박스 + 글자 한 줄. 안에 CheckInput을 넣음 */
export const Checkbox = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.text};
  cursor: pointer;

  &:has(input:disabled) {
    color: ${({ theme }) => theme.colors.textMuted};
    cursor: not-allowed;
  }
`

/** 표 위 검색·필터 한 줄 */
export const Toolbar = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 16px;
`

/** Toolbar 안 검색칸: 남는 폭을 모두 씀. 좁은 화면에서는 버튼에 밀려 좁아지지 않게 한 줄을 혼자 씀 */
export const ToolbarSearch = styled.div`
  flex: 1;

  ${({ theme }) => theme.breakpoints.tablet} {
    flex-basis: 100%;
  }
`

/** Toolbar 안 기간 단추 묶음. 좁은 화면에서는 한 줄을 혼자 써서 시작일·종료일이 아랫줄에 나란히 놓임 */
export const ToolbarPresets = styled.div`
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-right: auto;

  ${({ theme }) => theme.breakpoints.tablet} {
    flex-basis: 100%;
  }
`
