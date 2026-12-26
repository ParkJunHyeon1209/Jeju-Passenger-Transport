import styled from "@emotion/styled";

/** 품목 목록이 이보다 좁으면 줄을 위아래로 쌓음. 창 폭이 아니라 목록 폭으로 정해야 메뉴를 펼쳤을 때도 칸이 넘치지 않음 */
export const NARROW_LINES = "@container lines (max-width: 819px)";

export const Raw = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;

  code {
    ${({ theme }) => theme.typography.micro}
    color: ${({ theme }) => theme.colors.textMuted};
  }

  small {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    ${({ theme }) => theme.typography.micro}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`;

export const Section = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 18px;

  h3 {
    margin: 0;
    ${({ theme }) => theme.typography.bodyStrong}
  }

  p {
    margin: 0;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
  }
`;

/** 창 안 소제목 줄: 왼쪽 제목, 오른쪽 '새로 추가' 버튼 */
export const SectionHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`;

export const Row2 = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
`;

export const Choices = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;

export const Choice = styled.button<{ $selected: boolean; $bad?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1px solid
    ${({ theme, $selected }) =>
      $selected ? theme.colors.primary : theme.colors.border};
  background: ${({ theme, $selected }) =>
    $selected ? theme.colors.primarySoft : "#fff"};
  ${({ theme }) => theme.typography.bodySub}
  text-align: left;
  color: ${({ theme, $bad }) =>
    $bad ? theme.colors.textMuted : theme.colors.text};

  code {
    ${({ theme }) => theme.typography.micro}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`;

export const Warn = styled.p`
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0 0 16px;
  padding: 10px 12px;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1px solid ${({ theme }) => theme.status.warning.border};
  background: ${({ theme }) => theme.status.warning.bg};
  color: ${({ theme }) => theme.status.warning.fg};
  ${({ theme }) => theme.typography.bodySub}

  svg {
    flex: none;
    margin-top: 2px;
  }
`;
