import styled from '@emotion/styled'
import { Link } from 'react-router'
import { Icon } from '@/components/ui/Icon'

const Wrap = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
`

const Mark = styled.span<{ $inverse: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: 10px;
  background: ${({ theme, $inverse }) => ($inverse ? '#fff' : theme.colors.primary)};
  color: ${({ theme, $inverse }) => ($inverse ? theme.colors.primary : '#fff')};
`

const Text = styled.span<{ $inverse: boolean }>`
  display: flex;
  flex-direction: column;
  line-height: 1.2;
  min-width: 0;

  strong {
    ${({ theme }) => theme.typography.rowTitle}
    font-weight: 800;
    letter-spacing: -0.01em;
    color: ${({ theme, $inverse }) => ($inverse ? '#fff' : theme.colors.text)};
  }

  small {
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme, $inverse }) => ($inverse ? 'rgba(255,255,255,0.75)' : theme.colors.textMuted)};
    white-space: nowrap;
  }
`

/** mark=false면 버스 로고 없이 글자만(정비원 상단 띠) */
export function Brand({
  to = '/',
  inverse = false,
  compact = false,
  mark = true,
}: {
  to?: string
  inverse?: boolean
  compact?: boolean
  mark?: boolean
}) {
  return (
    <Wrap to={to} aria-label="제주여객자동차 정비 부품 재고 관리 첫 화면">
      {mark && (
        <Mark $inverse={inverse}>
          <Icon name="bus" size={20} />
        </Mark>
      )}
      <Text $inverse={inverse}>
        <strong>제주여객자동차</strong>
        {!compact && <small>정비 부품 재고 관리</small>}
      </Text>
    </Wrap>
  )
}
