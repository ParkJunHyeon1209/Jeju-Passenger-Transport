import styled from '@emotion/styled'

export const ChartBox = styled.div`
  position: relative;
  width: 100%;

  svg {
    display: block;
    overflow: visible;
  }

  text {
    font-family: inherit;
  }
`

export const Tooltip = styled.div`
  position: absolute;
  z-index: 2;
  min-width: 120px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #fff;
  border: 1px solid ${({ theme }) => theme.colors.border};
  box-shadow: ${({ theme }) => theme.shadow.raised};
  ${({ theme }) => theme.typography.bodySub}
  pointer-events: none;
  white-space: nowrap;

  strong {
    display: block;
    margin-bottom: 4px;
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }

  div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  b {
    font-variant-numeric: tabular-nums;
  }
`

export const Swatch = styled.i<{ $color: string }>`
  display: inline-block;
  width: 10px;
  height: 10px;
  margin-right: 6px;
  border-radius: 3px;
  background: ${({ $color }) => $color};
`

export const Legend = styled.ul`
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 8px;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.text};

  li {
    display: inline-flex;
    align-items: center;
  }
`
