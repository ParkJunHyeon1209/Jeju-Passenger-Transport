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

export const Checkbox = styled.label`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.text};
  cursor: pointer;

  input {
    width: 16px;
    height: 16px;
    accent-color: ${({ theme }) => theme.colors.primary};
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
