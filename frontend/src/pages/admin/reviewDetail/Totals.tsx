import styled from "@emotion/styled";
import { formatWon } from "@/lib/format";
import { vatOf, withVat } from "@/lib/money";

const Sum = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: baseline;
  gap: 8px 24px;
  white-space: nowrap;
  padding: 0 4px;
  ${({ theme }) => theme.typography.body}

  color: ${({ theme }) => theme.colors.textBody};

  b {
    margin-left: 6px;
    color: ${({ theme }) => theme.colors.text};
  }

  .total {
    color: ${({ theme }) => theme.colors.text};
    font-weight: 700;
  }

  .total b {
    ${({ theme }) => theme.typography.cardTitle}
  }
`;

/** 입고 문서 합계. 영수증·부가세 포함 거래처는 적힌 금액에 부가세가 이미 들어 있어 합계만 보여 줌(PRD A-02, PR #26) */
export function Totals({
  supply,
  vatIncluded,
}: {
  /** 저장 전 값까지 반영한 줄 금액 합계 */
  supply: number;
  vatIncluded: boolean;
}) {
  return vatIncluded ? (
    <Sum>
      <span className="total">
        합계(부가세 포함) <b>{formatWon(supply)}</b>
      </span>
    </Sum>
  ) : (
    <Sum>
      <span>
        공급가액 <b>{formatWon(supply)}</b>
      </span>
      <span>
        부가세(10%) <b>{formatWon(vatOf(supply))}</b>
      </span>
      <span className="total">
        합계 <b>{formatWon(withVat(supply))}</b>
      </span>
    </Sum>
  );
}
