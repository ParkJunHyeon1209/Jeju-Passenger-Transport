import styled from "@emotion/styled";
import { Input } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { ItemName } from "@/components/ui/ItemName";
import { formatNumber, formatWon } from "@/lib/format";
import { lineStatusOf } from "@/lib/lineReasons";
import { StatusIcon } from "@/components/ui/StatusIcon";
import { convertedQuantityText } from "@/lib/units";
import {
  MAPPING_METHOD_LABEL,
  type DocumentDetail,
  type DocumentItem,
} from "@/types/domain";
import { LineDetail } from "./LineDetail";
import { PartCell } from "./PartCell";
import {
  chooseUnit,
  type Draft,
  type Drafts,
  type Fits,
  isDirty,
  type KindDraft,
  type NewLine,
  notPartOf,
  type PartOpt,
  unitsOf,
  valuesOf,
} from "./drafts";
import { NARROW_LINES, Raw } from "./styles";

/* 문서 품목: 표(table) 대신 줄마다 카드 한 장. 열 폭은 --line-cols 하나로 맞춤 */
const LINE_COLS_IN =
  "28px minmax(120px, 1fr) minmax(260px, 2.4fr) 104px 124px 40px 28px";

const LINE_COLS_OUT =
  "28px minmax(120px, 1fr) minmax(260px, 2.6fr) 104px 40px 28px";

const LineList = styled.div<{ $in: boolean }>`
  container: lines / inline-size;
  --line-cols: ${({ $in }) => ($in ? LINE_COLS_IN : LINE_COLS_OUT)};
  padding: 0 16px 4px;
`;

const LineHeads = styled.div`
  display: grid;
  grid-template-columns: var(--line-cols);
  gap: 12px;
  padding: 0 14px 8px;
  ${({ theme }) => theme.typography.tag}
  color: ${({ theme }) => theme.colors.textMuted};

  .num {
    text-align: right;
  }

  .c-status {
    display: flex;
    justify-content: center;
  }

  ${NARROW_LINES} {
    display: none;
  }
`;

const Lines = styled.ol`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
`;

const Line = styled.li<{ $issue: boolean; $open: boolean }>`
  border: 1px solid
    ${({ theme, $issue, $open }) =>
      $open
        ? theme.colors.primary
        : $issue
          ? theme.status.danger.border
          : theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme, $issue, $open }) =>
    $open
      ? theme.colors.primarySoft
      : $issue
        ? theme.status.danger.bg
        : "#fff"};
  transition:
    border-color 0.15s,
    background 0.15s;
`;

const LineMain = styled.div<{ $muted: boolean }>`
  display: grid;
  grid-template-columns: var(--line-cols);
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  ${({ theme }) => theme.typography.body}
  cursor: pointer;
  opacity: ${({ $muted }) => ($muted ? 0.55 : 1)};

  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .muted {
    color: ${({ theme }) => theme.colors.textMuted};
  }

  .c-status {
    display: flex;
    justify-content: center;
  }

  /* 수량·단가 묶음: 넓은 화면에서는 각자 한 열 */
  .c-nums {
    display: contents;
  }

  /* 두 줄짜리 부품 드롭다운과 수량·단가 칸을 같은 높이로 */
  .c-part button,
  .c-nums input {
    height: 48px;
  }

  .c-label {
    display: none;
  }

  ${NARROW_LINES} {
    grid-template-columns: 24px minmax(0, 1fr) auto 28px;
    grid-template-areas:
      "no raw status toggle"
      ". part part part"
      ". nums nums nums";
    row-gap: 8px;

    .c-no {
      grid-area: no;
    }
    .c-raw {
      grid-area: raw;
    }
    .c-part {
      grid-area: part;
    }
    .c-status {
      grid-area: status;
      padding-left: 0;
    }
    .c-toggle {
      grid-area: toggle;
    }
    .c-nums {
      grid-area: nums;
      display: flex;
      gap: 12px;
    }
    /* 글자표를 칸 위에 둬서 칸의 왼쪽 선이 부품 드롭다운과 맞음 */
    .c-nums > div {
      display: flex;
      flex-direction: column;
      gap: 4px;
      text-align: left;
      width: 150px;
    }
    .c-label {
      display: inline;
      ${({ theme }) => theme.typography.caption}
      color: ${({ theme }) => theme.colors.textMuted};
      white-space: nowrap;
    }
  }
`;

const NoLines = styled.p`
  margin: 0;
  padding: 24px;
  border: 1px dashed ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.md};
  text-align: center;
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};
`;

/** 서류 표기 아래 "2 SET = 20개", "1 드럼 = 200L" */
const ConvertedText = styled.span`
  ${({ theme }) => theme.typography.caption}
  color: ${({ theme }) => theme.colors.textMuted};
`;

const Method = styled.span`
  ${({ theme }) => theme.typography.caption}
  color: ${({ theme }) => theme.colors.textMuted};
`;

const NumInput = styled(Input)`
  width: 100%;
  min-width: 64px;
  height: 40px;
  padding-right: 8px;
  text-align: right;

  /* 숫자와 올림·내림 버튼 사이 간격 */
  &::-webkit-inner-spin-button {
    margin-left: 10px;
  }
`;

const Toggle = styled.button<{ $open: boolean }>`
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: ${({ theme }) => theme.colors.textBody};
  cursor: pointer;

  svg {
    transform: rotate(${({ $open }) => ($open ? "180deg" : "0")});
    transition: transform 0.15s;
  }

  &:hover {
    background: ${({ theme }) => theme.status.neutral.bg};
  }
`;

interface DocumentLinesProps {
  doc: DocumentDetail;
  /** 저장 전 구분까지 반영한 입고 여부 */
  isIn: boolean;
  editable: boolean;
  saving: boolean;
  drafts: Drafts;
  newLines: NewLine[];
  kinds: { id: number; name: string }[];
  parts: PartOpt[];
  fits: Fits;
  /** 펼친 줄 */
  expanded: number | null;
  onToggle: (itemId: number) => void;
  /** 수량·단가·단위·삭제 취소 */
  onDraft: (itemId: number, patch: Draft) => void;
  /** 코드 고르기·기억 체크 */
  onEditDraft: (item: DocumentItem, patch: Draft) => void;
  onKind: (item: DocumentItem, kind: KindDraft) => void;
  onNotPart: (item: DocumentItem, notPart: boolean) => void;
  onRemove: (itemId: number) => void;
  /** 추가 예정 줄 빼기 */
  onRemoveNew: (key: number) => void;
  onCreatePart: (item: DocumentItem, name: string) => void;
}

/** 문서 품목 목록. 읽힌 줄과 추가 예정 줄을 저장 전 값으로 보여 줌 */
export function DocumentLines({
  doc,
  isIn,
  editable,
  saving,
  drafts,
  newLines,
  kinds,
  parts,
  fits,
  expanded,
  onToggle,
  onDraft,
  onEditDraft,
  onKind,
  onNotPart,
  onRemove,
  onRemoveNew,
  onCreatePart,
}: DocumentLinesProps) {
  return (
    <LineList $in={isIn}>
      <LineHeads aria-hidden="true">
        <span>#</span>
        <span>서류 표기</span>
        <span>연결된 부품</span>
        <span className="num">수량</span>
        {isIn && <span className="num">단가</span>}
        <span className="c-status">확인</span>
        <span />
      </LineHeads>
      <Lines aria-label="문서 품목">
        {doc.items.map((item) => {
          const draft = drafts[item.id];
          const dirty = isDirty(item, draft);
          const status = lineStatusOf(item);
          const open = expanded === item.id;
          const v = valuesOf(item, draft);
          const convertedText = convertedQuantityText({
            ...item,
            ...v,
            ...unitsOf(item, draft),
          });
          const notPart = notPartOf(item, draft);
          const removed = draft?.removeReason !== undefined;
          const lineEditable = editable && !notPart && !removed;
          return (
            <Line
              key={item.id}
              $issue={Boolean(item.issue) && !dirty && !open}
              $open={open}
            >
              <LineMain
                $muted={notPart || removed}
                style={
                  removed
                    ? { textDecoration: "line-through" }
                    : undefined
                }
                onClick={(e) => {
                  // 칸 안의 입력·드롭다운을 누른 것은 펼치지 않음
                  if (
                    (e.target as HTMLElement).closest(
                      "input, button, [role=listbox]",
                    )
                  )
                    return;
                  onToggle(item.id);
                }}
              >
                <div className="c-no num muted">{item.lineNo}</div>
                <div className="c-raw">
                  <Raw>
                    <ItemName name={item.rawName} />
                    {item.rawPartNo && <small>{item.rawPartNo}</small>}
                    {convertedText && (
                      <ConvertedText>{convertedText}</ConvertedText>
                    )}
                  </Raw>
                </div>
                <div className="c-part">
                  {notPart ? (
                    <span className="muted">부품 아님</span>
                  ) : lineEditable ? (
                    <PartCell
                      item={item}
                      draft={draft}
                      kinds={kinds}
                      parts={parts}
                      fits={fits}
                      disabled={saving}
                      onPick={(partId) => onEditDraft(item, { partId })}
                      onKind={(partKindId) =>
                        onKind(item, {
                          partKindId,
                          name:
                            kinds.find((k) => k.id === partKindId)
                              ?.name ?? "",
                        })
                      }
                      onRecommend={(name) =>
                        onKind(item, { name, recommended: true })
                      }
                    />
                  ) : (
                    <Raw>
                      {item.partCode ? (
                        <span>
                          <ItemName name={item.partName} />{" "}
                          <code>{item.partCode}</code>
                        </span>
                      ) : (
                        <span className="muted">
                          {item.partKind
                            ? `${item.partKind} (코드 미정)`
                            : "연결 없음"}
                        </span>
                      )}
                      <Method>
                        {MAPPING_METHOD_LABEL[item.mappingMethod]}
                      </Method>
                    </Raw>
                  )}
                </div>
                <div className="c-nums">
                  <div className="num">
                    <span className="c-label">수량</span>
                    {lineEditable ? (
                      <NumInput
                        type="number"
                        min={0}
                        inputMode="numeric"
                        aria-label={`${item.lineNo}번 줄 수량`}
                        value={draft?.quantity ?? v.quantity ?? ""}
                        onChange={(e) =>
                          onDraft(item.id, {
                            quantity: e.target.value,
                          })
                        }
                      />
                    ) : (
                      formatNumber(v.quantity)
                    )}
                  </div>
                  {isIn && (
                    <div className="num">
                      <span className="c-label">단가</span>
                      {lineEditable ? (
                        <NumInput
                          type="number"
                          min={0}
                          inputMode="numeric"
                          aria-label={`${item.lineNo}번 줄 단가(공급가)`}
                          value={
                            draft?.unitPrice ?? v.unitPrice ?? ""
                          }
                          onChange={(e) =>
                            onDraft(item.id, {
                              unitPrice: e.target.value,
                            })
                          }
                        />
                      ) : (
                        formatWon(v.unitPrice)
                      )}
                    </div>
                  )}
                </div>
                <div className="c-status">
                  {removed ? (
                    <StatusIcon
                      tone="danger"
                      icon="x"
                      label="삭제 예정"
                    />
                  ) : dirty ? (
                    <StatusIcon
                      tone="info"
                      icon="edit"
                      label="저장 전"
                    />
                  ) : (
                    <StatusIcon
                      tone={status.tone}
                      icon={status.icon}
                      label={status.label}
                    />
                  )}
                </div>
                <div className="c-toggle">
                  <Toggle
                    type="button"
                    $open={open}
                    aria-expanded={open}
                    aria-label={`${item.lineNo}번 줄 판단 근거 ${open ? "접기" : "펼치기"}`}
                    onClick={() => onToggle(item.id)}
                  >
                    <Icon name="chevronDown" size={16} />
                  </Toggle>
                </div>
              </LineMain>
              {open && (
                <LineDetail
                  doc={doc}
                  item={item}
                  draft={draft}
                  parts={parts}
                  editable={editable}
                  onDraft={(patch) => onEditDraft(item, patch)}
                  onUnit={(unit) =>
                    onDraft(item.id, chooseUnit(item, draft, unit))
                  }
                  onNotPart={(next) => onNotPart(item, next)}
                  onRemove={() => onRemove(item.id)}
                  onUndoRemove={() =>
                    onDraft(item.id, { removeReason: undefined })
                  }
                  onCreatePart={(name) => onCreatePart(item, name)}
                />
              )}
            </Line>
          );
        })}
        {newLines.map((line, idx) => {
          const p = parts.find((x) => x.id === line.partId);
          return (
            <Line key={`new-${line.key}`} $issue={false} $open={false}>
              <LineMain $muted={false} style={{ cursor: "default" }}>
                <div className="c-no num muted">+{idx + 1}</div>
                <div className="c-raw">
                  <Raw>
                    <ItemName name={line.rawName} />
                    {line.rawPartNo && <small>{line.rawPartNo}</small>}
                  </Raw>
                </div>
                <div className="c-part">
                  <Raw>
                    {p ? (
                      <span>
                        <ItemName name={p.name} /> <code>{p.code}</code>
                      </span>
                    ) : (
                      <span className="muted">
                        저장할 때 자동으로 찾기
                      </span>
                    )}
                    {line.remember && <Method>별칭으로 기억</Method>}
                  </Raw>
                </div>
                <div className="c-nums">
                  <div className="num">
                    <span className="c-label">수량</span>
                    {formatNumber(line.quantity)}
                  </div>
                  {isIn && (
                    <div className="num">
                      <span className="c-label">단가</span>
                      {formatWon(line.unitPrice)}
                    </div>
                  )}
                </div>
                <div className="c-status">
                  <StatusIcon
                    tone="info"
                    icon="plus"
                    label="추가 예정"
                  />
                </div>
                <div className="c-toggle">
                  <Toggle
                    type="button"
                    $open={false}
                    aria-label={`추가 예정 줄 ‘${line.rawName}’ 빼기`}
                    title="추가 취소"
                    disabled={saving}
                    onClick={() => onRemoveNew(line.key)}
                  >
                    <Icon name="x" size={16} />
                  </Toggle>
                </div>
              </LineMain>
            </Line>
          );
        })}
        {doc.items.length === 0 && newLines.length === 0 && (
          <li>
            <NoLines>
              읽힌 줄이 없습니다.{" "}
              {editable &&
                "‘줄 추가’로 서류의 품목을 직접 넣어 주세요."}
            </NoLines>
          </li>
        )}
      </Lines>
    </LineList>
  );
}
