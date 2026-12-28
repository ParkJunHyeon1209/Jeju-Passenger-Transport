import styled from "@emotion/styled";
import { useMemo, useState } from "react";
import { Button, DeleteButton } from "@/components/ui/Button";
import { Checkbox, CheckInput, Input } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { ItemName } from "@/components/ui/ItemName";
import { formatNumber } from "@/lib/format";
import { reasonsOf } from "@/lib/lineReasons";
import { containerWord, UNIT_KIND_LABEL, type UnitKind } from "@/lib/units";
import { Segmented } from "@/components/ui/Segmented";
import type { DocumentDetail, DocumentItem } from "@/types/domain";
import { type Draft, notPartOf, type PartOpt, pickedNew, unitsOf } from "./drafts";
import { Choice, Choices, NARROW_LINES } from "./styles";

/* 펼친 줄(연파랑 바탕) 위에서도 또렷하게: 흰 바탕 + 진한 테두리 + 본문색 제목 */
const Reasons = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 12px 14px;
  list-style: none;
  border: 1px solid ${({ theme }) => theme.colors.borderStrong};
  border-radius: ${({ theme }) => theme.radius.sm};
  background: #fff;
  ${({ theme }) => theme.typography.body}

  h3 {
    margin: 0;
    ${({ theme }) => theme.typography.bodyStrong}
    color: ${({ theme }) => theme.colors.text};
  }
`;

const ReasonItem = styled.li<{ $tone: "ok" | "warn" | "bad" }>`
  display: flex;
  align-items: flex-start;
  gap: 6px;
  color: ${({ theme }) => theme.colors.text};

  svg {
    flex: none;
    margin-top: 3px;
    color: ${({ theme, $tone }) =>
      $tone === "bad"
        ? theme.status.danger.fg
        : $tone === "warn"
          ? theme.status.warning.fg
          : theme.status.success.fg};
  }
`;

const Detail = styled.div`
  margin: 0 14px;
  padding: 14px 40px 16px;
  border-top: 1px dashed ${({ theme }) => theme.colors.border};

  ${NARROW_LINES} {
    padding-left: 36px;
  }
`;

/** 펼친 칸(시안 B): 위에 판단 근거, 아래에 할 일을 모은 작업 막대 */
const DetailStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

/** 작업 막대: 코드 직접 찾기 · 다음부터 자동 연결 | 부품 아님 · 줄 삭제 를 한 줄에 */
const ActionBar = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 10px;
  border: 1px solid ${({ theme }) => theme.colors.borderStrong};
  border-radius: ${({ theme }) => theme.radius.sm};
  background: #fff;

  > input {
    flex: 1 1 280px;
    width: auto;
    height: 36px;
  }

  button {
    height: 36px;
  }

  /* 검색 결과는 막대 안 맨 아래 한 줄 전체 */
  > .results {
    flex-basis: 100%;
  }

  /* 좁은 화면: 1줄 검색칸 전체, 2줄 왼쪽 자동 연결 · 오른쪽 버튼 */
  ${NARROW_LINES} {
    > input {
      flex-basis: 100%;
    }

    > .divider {
      display: none;
    }
  }
`;

/** 막대 오른쪽 버튼 묶음: 줄이 넘어가도 둘이 함께 오른쪽에 */
const BarButtons = styled.span`
  display: flex;
  gap: 8px;
  margin-left: auto;
`;

/** 막대 안 빈 공간(오른쪽으로 밀기) */
const BarGrow = styled.span`
  flex: 1;
`;

/** 막대 안 세로 구분선 */
const BarDivider = styled.span`
  width: 1px;
  height: 24px;
  background: ${({ theme }) => theme.colors.border};
`;

/** 삭제 예정 사유 */
const BarNote = styled.span`
  ${({ theme }) => theme.typography.bodySub}
  color: ${({ theme }) => theme.colors.textBody};
`;

interface LineDetailProps {
  doc: DocumentDetail;
  item: DocumentItem;
  draft: Draft | undefined;
  parts: PartOpt[];
  editable: boolean;
  onDraft: (patch: Draft) => void;
  onUnit: (unit: UnitKind) => void;
  onNotPart: (notPart: boolean) => void;
  onRemove: () => void;
  onUndoRemove: () => void;
  /** DB에 없는 부품을 새로 추가(찾던 글자나 서류 표기를 품명으로 미리 채움) */
  onCreatePart: (name: string) => void;
}

/** 줄을 눌렀을 때 펼쳐지는 칸(시안 B): 위에 판단 근거, 아래 작업 막대(코드 찾기·자동 연결·부품 아님·줄 삭제) */
export function LineDetail({
  doc,
  item,
  draft,
  parts,
  editable,
  onDraft,
  onUnit,
  onNotPart,
  onRemove,
  onUndoRemove,
  onCreatePart,
}: LineDetailProps) {
  const [search, setSearch] = useState("");
  const reasons = reasonsOf(item, doc);
  const notPart = notPartOf(item, draft);
  const removed = draft?.removeReason !== undefined;
  const picked = pickedNew(item, draft);
  const unit = unitsOf(item, draft).unit;
  const unitNote = [
    item.unitsPerSet != null && `1SET = ${item.unitsPerSet}개`,
    item.containerCapacity != null &&
      `1${containerWord(item)} = ${formatNumber(item.containerCapacity)}${item.stockUnit}`,
    item.rawUnit && `서류에 적힌 단위 ‘${item.rawUnit}’`,
  ]
    .filter(Boolean)
    .join(" · ");
  const results = useMemo(() => {
    const k = search.trim().toLowerCase();
    if (!k) return [];
    return parts
      .filter(
        (p) =>
          p.code.toLowerCase().includes(k) || p.name.toLowerCase().includes(k),
      )
      .slice(0, 6);
  }, [parts, search]);

  const reasonList = (
    <Reasons aria-label="판단 근거">
      <h3>판단 근거</h3>
      {reasons.length === 0 && (
        <ReasonItem $tone="ok">따로 확인할 것이 없어요.</ReasonItem>
      )}
      {reasons.map((r) => (
        <ReasonItem key={r.text} $tone={r.tone}>
          <Icon
            name={
              r.tone === "ok"
                ? "check"
                : r.tone === "warn"
                  ? "alert"
                  : "alertCircle"
            }
            size={14}
          />
          {r.text}
        </ReasonItem>
      ))}
    </Reasons>
  );

  return (
    <Detail>
      <DetailStack>
        {reasonList}
        {editable && removed && (
          <ActionBar>
            <BarNote>삭제 예정 · 사유: {draft?.removeReason}</BarNote>
            <BarGrow />
            <Button size="sm" icon="refresh" onClick={onUndoRemove}>
              삭제 취소
            </Button>
          </ActionBar>
        )}
        {editable && !removed && !notPart && item.unitChoices.length > 0 && (
          <ActionBar
            aria-label={`${item.lineNo}번 줄 단위 고르기`}
            role="group"
          >
            <BarNote>서류의 수량은</BarNote>
            <Segmented>
              {item.unitChoices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  aria-pressed={unit === choice}
                  // 기준 정보를 받기 전에는 통당 용량을 몰라 수량을 바꿔 보여 줄 수 없음
                  disabled={
                    choice === "CONTAINER" && item.containerCapacity == null
                  }
                  onClick={() => onUnit(choice)}
                >
                  {UNIT_KIND_LABEL[choice]}
                </button>
              ))}
            </Segmented>
            {unitNote && <BarNote>{unitNote}</BarNote>}
          </ActionBar>
        )}
        {editable && !removed && (
          <ActionBar aria-label={`${item.lineNo}번 줄 작업`} role="group">
            {notPart ? null : (
              <>
                <Input
                  type="search"
                  placeholder="다른 표준코드 직접 찾기 (품명·코드)"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label={`${item.lineNo}번 줄 표준코드 직접 찾기`}
                />
                <Checkbox title="고른 코드를 이 서류 표기에 기억해 다음부터 자동으로 연결합니다">
                  <CheckInput
                    type="checkbox"
                    checked={Boolean(draft?.remember)}
                    disabled={!picked}
                    onChange={(e) => onDraft({ remember: e.target.checked })}
                  />
                  다음부터 자동 연결
                </Checkbox>
                <BarDivider className="divider" aria-hidden="true" />
              </>
            )}
            <BarButtons>
              {!notPart && (
                <Button
                  size="sm"
                  icon="plus"
                  title="찾는 부품이 DB에 없으면 여기서 바로 추가하고 이 줄에 연결합니다"
                  onClick={() => onCreatePart(search.trim() || item.rawName)}
                >
                  새 부품 추가
                </Button>
              )}
              <Button
                size="sm"
                icon="minusCircle"
                onClick={() => onNotPart(!notPart)}
              >
                {notPart ? "부품 아님 해제" : "부품 아님"}
              </Button>
              <DeleteButton size="sm" onClick={onRemove}>
                줄 삭제
              </DeleteButton>
            </BarButtons>
            {!notPart && search.trim() && results.length === 0 && (
              <BarNote className="results">
                ‘{search.trim()}’에 맞는 표준코드가 없습니다. ‘새 부품 추가’로
                바로 등록할 수 있습니다.
              </BarNote>
            )}
            {!notPart && results.length > 0 && (
              <Choices className="results">
                {results.map((p) => (
                  <Choice
                    key={p.id}
                    type="button"
                    $selected={
                      (draft?.kind
                        ? draft.partId
                        : (draft?.partId ?? item.partId)) === p.id
                    }
                    onClick={() => {
                      onDraft({ partId: p.id });
                      setSearch("");
                    }}
                  >
                    <ItemName name={p.name} /> <code>{p.code}</code>
                  </Choice>
                ))}
              </Choices>
            )}
          </ActionBar>
        )}
      </DetailStack>
    </Detail>
  );
}
