import styled from '@emotion/styled'
import type { StatusTone } from '@/styles/theme'

/* 파일로 가져오기 창(기준 정보·재고)이 함께 쓰는 모양 */

export const Section = styled.section`
  margin-bottom: 16px;

  p {
    margin: 0 0 8px;
    color: ${({ theme }) => theme.colors.textBody};
    ${({ theme }) => theme.typography.body}
  }
`

const Columns = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;

  > span {
    padding: 2px 8px;
    border-radius: 6px;
    background: ${({ theme }) => theme.colors.surface};
    ${({ theme }) => theme.typography.bodySub}
  }
`

const Mark = styled.b`
  margin-left: 4px;
  color: ${({ theme }) => theme.status.danger.fg};
`

/** 꼭 적어야 하는 열 이름 옆의 빨간 별표. 화면 낭독기는 ‘필수’로 읽음 */
export const RequiredMark = () => (
  <>
    <Mark aria-hidden="true">*</Mark>
    <span className="sr-only">필수</span>
  </>
)

const Legend = styled.small`
  align-self: center;
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textMuted};
`

/** 양식의 열 이름. 꼭 적어야 하는 열에 별표를 붙임. note는 별표 설명 뒤에 덧붙일 말 */
export const ColumnList = ({ columns, required, note }: { columns: string[]; required: string[]; note?: string }) => (
  <Columns>
    {columns.map((c) => (
      <span key={c}>
        {c}
        {required.includes(c) && <RequiredMark />}
      </span>
    ))}
    <Legend>
      <Mark aria-hidden="true">*</Mark> 꼭 적어야 하는 열{note && ` (${note})`}
    </Legend>
  </Columns>
)

/** 안내 글과 양식 내려받기 버튼을 한 줄에, 세로 가운데로 */
export const TemplateRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  margin-top: 8px;

  p {
    margin: 0;
  }
`

export const Picker = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 16px;
  border: 1px dashed ${({ theme }) => theme.colors.border};
  border-radius: 12px;

  span {
    color: ${({ theme }) => theme.colors.textBody};
    ${({ theme }) => theme.typography.body}
  }
`

/** 미리보기 숫자 요약: 배지 대신 글자 한 줄. 오류가 있을 때만 빨강 */
export const Summary = styled.p`
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 12px;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};

  b {
    color: ${({ theme }) => theme.colors.text};
  }

  b.bad {
    color: ${({ theme }) => theme.status.danger.fg};
  }

  span {
    margin: 0 2px;
    color: ${({ theme }) => theme.colors.borderStrong};
  }
`

export const Notice = styled.p<{ $tone: StatusTone }>`
  margin: 0 0 12px;
  padding: 10px 12px;
  border-radius: 8px;
  ${({ theme }) => theme.typography.body}
  background: ${({ theme, $tone }) => theme.status[$tone].bg};
  color: ${({ theme, $tone }) => theme.status[$tone].fg};
`
