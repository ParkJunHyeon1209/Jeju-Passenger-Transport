import styled from "@emotion/styled";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { ItemName } from "@/components/ui/ItemName";
import { Table, TableWrap } from "@/components/ui/Table";
import { formatNumber } from "@/lib/format";
import type { NegativeStock } from "@/lib/stock";
import { Raw, Warn } from "./styles";

/** 음수가 되는 승인 후 재고 */
const NegativeCell = styled.td`
  color: ${({ theme }) => theme.status.danger.fg};
  font-weight: 700;
`;

/** 출고를 승인하면 재고가 음수가 되는 부품을 알리고 한 번 더 확인 */
export function NegativeStockDialog({
  open,
  negatives,
  loading,
  onConfirm,
  onClose,
}: {
  open: boolean;
  negatives: NegativeStock[];
  loading: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      open={open}
      title="승인하면 재고가 음수가 됩니다"
      confirmLabel="그래도 승인"
      confirmVariant="danger"
      loading={loading}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      <Warn role="alert">
        <Icon name="alert" size={15} />
        <span>
          부품 {negatives.length}개의 출고 수량이 현재고보다 많습니다. 수량과
          표준코드가 맞는지, 아직 승인하지 않은 입고 서류가 있는지 확인해
          주세요.
        </span>
      </Warn>
      <TableWrap>
        <Table>
          <thead>
            <tr>
              <th>부품</th>
              <th className="num">현재고</th>
              <th className="num">출고</th>
              <th className="num">승인 후</th>
            </tr>
          </thead>
          <tbody>
            {negatives.map((n) => (
              <tr key={n.partId}>
                <td>
                  <Raw>
                    <ItemName name={n.partName} />
                    <small>{n.partCode}</small>
                  </Raw>
                </td>
                <td className="num">{formatNumber(n.onHand)}</td>
                <td className="num">{formatNumber(n.outQuantity)}</td>
                <NegativeCell className="num">
                  {formatNumber(n.after)} {n.unit}
                </NegativeCell>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableWrap>
    </ConfirmDialog>
  );
}
