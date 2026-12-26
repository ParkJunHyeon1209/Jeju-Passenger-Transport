import styled from "@emotion/styled";
import { EditButton } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import type { DocumentDetail } from "@/types/domain";
import { dateWarningsOf, plateWarningsOf } from "./documentWarnings";
import type { HeaderDraft } from "./drafts";

/** 문서 내용 맨 위: 거래처(차량)·서류 일자와 ‘기본 정보 수정’ */
const InfoBar = styled.section`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px 16px;
  flex-wrap: wrap;
  margin: 0 16px 16px;
  padding: 12px 16px;
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.colors.surface};

  dl {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 40px;
    margin: 0;
  }

  dl > div {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  dt {
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }

  dd {
    margin: 0;
    ${({ theme }) => theme.typography.bodyStrong}
  }

  dd small {
    margin-left: 8px;
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
  }

  dd.bad {
    color: ${({ theme }) => theme.status.danger.fg};
  }

  /* 연도 보완·일자 확인처럼 승인은 막지 않는 경고 */
  dd .warn {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 4px;
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.status.warning.fg};
  }
`;

/** 기본 정보 수정: 흰 버튼보다 눈에 띄게 파란 테두리 */
const EditInfoButton = styled(EditButton)`
  border-color: ${({ theme }) => theme.colors.primary};
  background: #fff;
  color: ${({ theme }) => theme.colors.primary};
  font-weight: 600;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.primarySoft};
  }
`;

/** 문서 내용 맨 위: 거래처(차량)·서류 일자와 ‘기본 정보 수정’. 저장 전 값으로 보여 줌 */
export function DocumentInfo({
  doc,
  header,
  changed,
  vendorName,
  plateNo,
  vehicleLabel,
  onEdit,
}: {
  doc: DocumentDetail;
  /** 지금 보이는 값(저장 전 값 포함) */
  header: HeaderDraft;
  /** 저장하지 않은 기본 정보가 있는지 */
  changed: boolean;
  vendorName: string | null | undefined;
  plateNo: string | null | undefined;
  vehicleLabel: string | null | undefined;
  /** 없으면 고칠 수 없는 문서 */
  onEdit?: () => void;
}) {
  const isIn = header.direction === "IN";
  // 서버가 붙인 일자 경고는 저장된 일자 기준이라, 저장 전 일자를 바꿨으면 감춤
  const dateWarnings =
    header.docDate !== doc.docDate ? [] : dateWarningsOf(doc);
  // 차량을 저장 전에 바꿨으면 끝 4자리 경고는 맞지 않으므로 감춤
  const plateWarnings =
    header.vehicleId !== doc.vehicleId ? [] : plateWarningsOf(doc);
  // 서류에 적힌 일자 글자(연도 없는 12/3 등). 저장된 일자와 글자가 다를 때만 보여 줌(PR #23)
  const writtenDate =
    doc.rawDocDate && doc.rawDocDate.trim() !== (doc.docDate ?? "")
      ? doc.rawDocDate.trim()
      : null;

  return (
    <InfoBar aria-label="기본 정보">
      <dl>
        {isIn ? (
          <div>
            <dt>거래처</dt>
            <dd className={header.vendorId ? undefined : "bad"}>
              {header.vendorId ? vendorName : "거래처 미확인"}
              {changed && <small>저장 전</small>}
              {!header.vendorId && doc.rawVendor && (
                <small>
                  서류 표기 ‘{doc.rawVendor}’ · 기준 정보에 없음
                </small>
              )}
            </dd>
          </div>
        ) : (
          <div>
            <dt>차량</dt>
            <dd className={header.vehicleId ? undefined : "bad"}>
              {header.vehicleId ? plateNo : "차량 미확인"}
              {changed && <small>저장 전</small>}
              {header.vehicleId
                ? vehicleLabel && <small>{vehicleLabel}</small>
                : doc.rawPlate && (
                    <small>
                      서류 표기 ‘{doc.rawPlate}’ · 기준 정보에 없음
                    </small>
                  )}
              {plateWarnings.map((text) => (
                <span key={text} className="warn">
                  <Icon name="alert" size={13} />
                  {text}
                </span>
              ))}
            </dd>
          </div>
        )}
        <div>
          <dt>서류 일자</dt>
          <dd className={header.docDate ? undefined : "bad"}>
            {header.docDate ?? "읽지 못함"}
            {writtenDate && <small>서류 표기 ‘{writtenDate}’</small>}
            {dateWarnings.map((text) => (
              <span key={text} className="warn">
                <Icon name="alert" size={13} />
                {text}
              </span>
            ))}
          </dd>
        </div>
      </dl>
      {onEdit && (
        <EditInfoButton size="sm" onClick={onEdit}>
          기본 정보 수정
        </EditInfoButton>
      )}
    </InfoBar>
  );
}
