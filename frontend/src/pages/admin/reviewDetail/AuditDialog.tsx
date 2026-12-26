import styled from "@emotion/styled";
import { useDocumentAuditQuery } from "@/api/queries";
import { Dialog } from "@/components/ui/Dialog";
import { Paginated } from "@/components/ui/Pagination";
import { errorMessage, Spinner } from "@/components/ui/States";
import { auditChangeText } from "@/lib/documentAudit";
import { formatDateTime } from "@/lib/format";
import type { DocumentDetail } from "@/types/domain";

const AuditList = styled.ol`
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    padding: 10px 0;
    border-bottom: 1px solid ${({ theme }) => theme.colors.border};
    color: ${({ theme }) => theme.colors.text};
  }

  li:last-child {
    border-bottom: none;
  }

  /* 날짜·시간, 이름, 작업, 대상을 한 줄로. 넘치면 대상만 말줄임 */
  .line {
    display: flex;
    align-items: baseline;
    gap: 8px;
    white-space: nowrap;
  }

  .target {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .detail {
    display: block;
    margin-top: 2px;
  }

  time,
  small {
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }
`;

/** 문서 수정이력 창. 열었을 때만 불러옴 */
export function AuditDialog({
  doc,
  open,
  onClose,
}: {
  doc: DocumentDetail;
  open: boolean;
  onClose: () => void;
}) {
  const audit = useDocumentAuditQuery(doc.id, open);
  return (
    <Dialog
      open={open}
      title={`${doc.docNo} 수정이력`}
      onClose={onClose}
    >
      {audit.isPending ? (
        <Spinner />
      ) : audit.error ? (
        <p>{errorMessage(audit.error)}</p>
      ) : audit.data.length > 0 ? (
        <Paginated items={audit.data}>
          {(logs) => (
            <AuditList>
              {logs.map((log) => (
                <li key={log.id}>
                  <div className="line">
                    <time dateTime={log.at}>{formatDateTime(log.at)}</time>
                    <span>{log.user?.name ?? "시스템"}</span>
                    <b>{log.actionLabel}</b>
                    {log.targetLabel && (
                      <span className="target" title={log.targetLabel}>
                        · {log.targetLabel}
                      </span>
                    )}
                  </div>
                  {auditChangeText(log) && (
                    <small className="detail">{auditChangeText(log)}</small>
                  )}
                  {log.reason && (
                    <small className="detail">사유: {log.reason}</small>
                  )}
                </li>
              ))}
            </AuditList>
          )}
        </Paginated>
      ) : (
        <p>아직 수정한 기록이 없습니다.</p>
      )}
    </Dialog>
  );
}
