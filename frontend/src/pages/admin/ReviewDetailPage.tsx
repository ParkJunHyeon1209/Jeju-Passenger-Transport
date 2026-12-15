import styled from "@emotion/styled";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError } from "@/api/client";
import {
  useAddItemMutation,
  useApproveMutation,
  useDocumentAuditQuery,
  useDocumentQuery,
  usePartKindsQuery,
  usePartsQuery,
  useRejectMutation,
  useRemoveItemMutation,
  useUnapproveMutation,
  useUpdateHeaderMutation,
  useUpdateItemMutation,
  useVehiclesQuery,
  useVendorsQuery,
  type ItemPatch,
} from "@/api/queries";
import {
  Badge,
  DirectionLabel,
  DocStatusBadge,
  ReadStatusBadge,
} from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog, Dialog } from "@/components/ui/Dialog";
import { Checkbox, Input, Label, Textarea } from "@/components/ui/Field";
import { Dropdown, type DropdownOption } from "@/components/ui/Dropdown";
import { Icon } from "@/components/ui/Icon";
import {
  ErrorState,
  errorMessage,
  Loading,
  Spinner,
} from "@/components/ui/States";
import { toast } from "@/components/ui/Toast";
import { formatDateTime, formatNumber, formatWon } from "@/lib/format";
import { lineStatusOf, reasonsOf } from "@/lib/lineReasons";
import { supplyTotal, vatOf, withVat } from "@/lib/money";
import {
  MAPPING_METHOD_LABEL,
  POWERTRAIN_LABEL,
  type DocumentDetail,
  type DocumentItem,
} from "@/types/domain";

const Back = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-bottom: 12px;
  font-size: 14px;
  color: ${({ theme }) => theme.colors.textSub};
`;

const Head = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 20px;

  h1 {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    font-size: 24px;
    font-weight: 800;
  }

  p {
    margin: 6px 0 0;
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 14px;
    color: ${({ theme }) => theme.colors.textSub};
  }
`;

const Actions = styled.div`
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
`;

const BlockedHint = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  color: ${({ theme }) => theme.status.danger.fg};
`;

/* ---------- 원본 사진(위쪽 전체 폭) ---------- */

const PhotoBox = styled.section`
  position: relative;
  margin-bottom: 16px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: #4a3f37;
  overflow: hidden;
`;

const PhotoStage = styled.div<{ $open: boolean }>`
  display: ${({ $open }) => ($open ? "flex" : "none")};
  align-items: center;
  justify-content: center;
  height: 380px;
  overflow: auto;
  padding: 16px;

  img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    transition: transform 0.15s;
    cursor: zoom-in;
  }
`;

const PhotoTools = styled.div<{ $open: boolean }>`
  position: ${({ $open }) => ($open ? "absolute" : "static")};
  top: 10px;
  right: 10px;
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  padding: ${({ $open }) => ($open ? 0 : "8px 10px")};

  button {
    min-width: 32px;
    height: 32px;
    padding: 0 10px;
    border: none;
    border-radius: 6px;
    background: rgba(0, 0, 0, 0.6);
    color: #fff;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  button:hover {
    background: rgba(0, 0, 0, 0.8);
  }

  button:focus-visible {
    outline: 2px solid #fff;
  }
`;

const PhotoFolded = styled.span`
  margin-right: auto;
  align-self: center;
  font-size: 13px;
  color: #fff;
`;

const Raw = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;

  code {
    font-size: 11px;
    color: ${({ theme }) => theme.colors.textSub};
  }

  small {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px;
    color: ${({ theme }) => theme.colors.textSub};
  }
`;

const Method = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.textSub};
`;

/* 문서 품목: 표(table) 대신 줄마다 카드 한 장. 열 폭은 --line-cols 하나로 맞춤 */
const LINE_COLS_IN =
  "28px minmax(120px, 1fr) minmax(260px, 2.4fr) 104px 124px 124px 28px";
const LINE_COLS_OUT =
  "28px minmax(120px, 1fr) minmax(260px, 2.6fr) 104px 124px 28px";

const LineList = styled.div<{ $in: boolean }>`
  --line-cols: ${({ $in }) => ($in ? LINE_COLS_IN : LINE_COLS_OUT)};
  padding: 0 16px 4px;
`;

const LineHeads = styled.div`
  display: grid;
  grid-template-columns: var(--line-cols);
  gap: 12px;
  padding: 0 14px 8px;
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.textSub};

  .num {
    text-align: right;
  }

  .c-status {
    padding-left: 16px;
  }

  ${({ theme }) => theme.breakpoints.tablet} {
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
  font-size: 14px;
  cursor: pointer;
  opacity: ${({ $muted }) => ($muted ? 0.55 : 1)};

  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .muted {
    color: ${({ theme }) => theme.colors.textSub};
  }

  .c-status {
    padding-left: 16px;
  }

  /* 수량·단가 묶음: 넓은 화면에서는 각자 한 열 */
  .c-nums {
    display: contents;
  }

  .c-label {
    display: none;
  }

  ${({ theme }) => theme.breakpoints.tablet} {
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
    .c-nums > div {
      display: flex;
      align-items: center;
      gap: 6px;
      width: 150px;
    }
    .c-label {
      display: inline;
      font-size: 12px;
      color: ${({ theme }) => theme.colors.textSub};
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
  font-size: 14px;
  color: ${({ theme }) => theme.colors.textSub};
`;

const MetaLine = styled.p`
  a,
  button {
    padding: 0;
    border: none;
    background: none;
    font: inherit;
    color: ${({ theme }) => theme.colors.primary};
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;
  }
`;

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
    font-size: 12px;
    color: ${({ theme }) => theme.colors.textSub};
  }

  dd {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }

  dd small {
    margin-left: 8px;
    font-size: 12px;
    font-weight: 400;
    color: ${({ theme }) => theme.colors.textSub};
  }

  dd.bad {
    color: ${({ theme }) => theme.status.danger.fg};
  }
`;

/** 기본 정보 수정: 흰 버튼보다 눈에 띄게 파란 테두리 */
const EditInfoButton = styled(Button)`
  border-color: ${({ theme }) => theme.colors.primary};
  background: #fff;
  color: ${({ theme }) => theme.colors.primary};
  font-weight: 600;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.primarySoft};
  }
`;

/* ---------- 판단 근거 ---------- */

const Reasons = styled.ul`
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0 0 18px;
  padding: 12px 14px;
  list-style: none;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.status.neutral.bg};
  font-size: 13px;

  h3 {
    margin: 0 0 2px;
    font-size: 13px;
    font-weight: 700;
    color: ${({ theme }) => theme.colors.textSub};
  }
`;

const ReasonItem = styled.li<{ $tone: "ok" | "warn" | "bad" }>`
  display: flex;
  align-items: flex-start;
  gap: 6px;
  color: ${({ theme }) => theme.colors.text};

  svg {
    flex: none;
    margin-top: 2px;
    color: ${({ theme, $tone }) =>
      $tone === "bad"
        ? theme.status.danger.fg
        : $tone === "warn"
          ? theme.status.warning.fg
          : theme.status.success.fg};
  }
`;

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
    font-size: 12px;
    color: ${({ theme }) => theme.colors.textSub};
  }
`;

const Sum = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: baseline;
  gap: 8px 24px;
  white-space: nowrap;
  padding: 12px 4px 0;
  font-size: 14px;

  color: ${({ theme }) => theme.colors.textSub};

  b {
    margin-left: 6px;
    color: ${({ theme }) => theme.colors.text};
  }

  .total {
    color: ${({ theme }) => theme.colors.text};
    font-weight: 700;
  }

  .total b {
    font-size: 16px;
  }
`;

const ReadingBox = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 24px;
  color: ${({ theme }) => theme.colors.textSub};
`;

/* ---------- 줄 수정(A-03) ---------- */

const Section = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 18px;

  h3 {
    margin: 0;
    font-size: 14px;
    font-weight: 700;
  }

  p {
    margin: 0;
    font-size: 13px;
    color: ${({ theme }) => theme.colors.textSub};
  }
`;

const Choices = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;

const Choice = styled.button<{ $selected: boolean; $bad?: boolean }>`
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
  font-size: 13px;
  text-align: left;
  color: ${({ theme, $bad }) =>
    $bad ? theme.colors.textMuted : theme.colors.text};

  code {
    font-size: 11px;
    color: ${({ theme }) => theme.colors.textSub};
  }
`;

const Row2 = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
`;

/* ---------- 문서 품목 표(B안: 표 안에서 바로 고침) ---------- */

const TableTop = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 16px 20px 12px;

  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
  }

  p {
    margin: 0;
    font-size: 13px;
    color: ${({ theme }) => theme.colors.textSub};
  }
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

const PartLabel = styled.span`
  display: flex;
  flex-direction: column;
  line-height: 1.3;
  padding: 4px 0;

  small {
    font-size: 12px;
    color: ${({ theme }) => theme.colors.textSub};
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
  color: ${({ theme }) => theme.colors.textSub};
  cursor: pointer;

  svg {
    transform: rotate(${({ $open }) => ($open ? "180deg" : "0")});
    transition: transform 0.15s;
  }

  &:hover {
    background: ${({ theme }) => theme.status.neutral.bg};
  }
`;

const Detail = styled.div`
  margin: 0 14px;
  padding: 14px 40px 16px;
  border-top: 1px dashed ${({ theme }) => theme.colors.border};

  ${({ theme }) => theme.breakpoints.tablet} {
    padding-left: 36px;
  }
`;

const DetailGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(240px, 1fr);
  gap: 16px 28px;

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: 1fr;
  }
`;

/** 펼친 줄 오른쪽: 기억·부품 아님·줄 삭제를 오른쪽 끝에 맞춤 */
const DetailSide = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  font-size: 13px;
`;

/** 줄 삭제: 오른쪽 아래, 왼쪽 ‘표준코드 직접 찾기’ 칸과 같은 높이 */
const DeleteRow = styled.div<{ $besideSearch: boolean }>`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  align-self: stretch;
  min-height: 40px;
  margin-top: auto;
  /* 검색 칸(Section) 아래 여백만큼 올려 같은 줄에 맞춤 */
  margin-bottom: ${({ $besideSearch }) => ($besideSearch ? "18px" : "0")};
`;

const Foot = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 14px 20px 18px;
`;

const FootRight = styled.div`
  display: flex;
  align-items: center;
  gap: 8px 20px;
  flex-wrap: wrap;
  justify-content: flex-end;
`;

/** 저장 전 고친 값. 줄 id별 */
interface Draft {
  partId?: number;
  quantity?: string;
  unitPrice?: string;
  remember?: boolean;
}

type Drafts = Record<number, Draft>;

const toNum = (v: string) => (v.trim() === "" ? null : Number(v));

/** 고친 값을 반영한 수량·단가 */
function valuesOf(item: DocumentItem, draft: Draft | undefined) {
  return {
    quantity:
      draft?.quantity !== undefined ? toNum(draft.quantity) : item.quantity,
    unitPrice:
      draft?.unitPrice !== undefined ? toNum(draft.unitPrice) : item.unitPrice,
  };
}

/** 저장할 것이 있는 줄인지 */
function isDirty(item: DocumentItem, draft: Draft | undefined) {
  if (!draft) return false;
  const v = valuesOf(item, draft);
  return (
    (draft.partId !== undefined && draft.partId !== item.partId) ||
    v.quantity !== item.quantity ||
    v.unitPrice !== item.unitPrice
  );
}

interface PartCellProps {
  doc: DocumentDetail;
  item: DocumentItem;
  draft: Draft | undefined;
  kinds: { id: number; name: string }[];
  parts: { id: number; code: string; name: string }[];
  disabled: boolean;
  onPick: (partId: number) => void;
  onKind: (partKindId: number) => void;
  onRecommend: (kindName: string) => void;
}

/**
 * 연결된 부품 칸. 후보 코드(저장 때 반영), AI 추천 부품종류(확인 창 후 바로 반영),
 * 부품종류 바꾸기(바로 반영해 후보를 다시 받음)를 한 목록에서 고름.
 */
function PartCell({
  doc,
  item,
  draft,
  kinds,
  parts,
  disabled,
  onPick,
  onKind,
  onRecommend,
}: PartCellProps) {
  const isOut = doc.direction === "OUT";
  const partId = draft?.partId ?? item.partId;
  const current =
    item.candidates.find((c) => c.partId === partId) ??
    parts.find((p) => p.id === partId);

  const options: DropdownOption<string>[] = [
    ...item.candidates.map((c) => ({
      value: `p:${c.partId}`,
      text: c.name,
      label: (
        <>
          {isOut && c.fitsVehicle !== null && (c.fitsVehicle ? "✓ " : "✗ ")}
          {c.name} <code>{c.code}</code>
        </>
      ),
    })),
    // 후보 밖에서 고른 코드(품번 일치·직접 찾기)
    ...(current && !item.candidates.some((c) => c.partId === partId)
      ? [
          {
            value: `p:${partId}`,
            text: current.name,
            label: (
              <>
                {current.name} <code>{current.code}</code>
              </>
            ),
          },
        ]
      : []),
    ...item.recommendations.map((name, i) => ({
      value: `r:${name}`,
      text: name,
      label: `AI 추천 ${i + 1}순위 · ${name}`,
    })),
    ...kinds
      .filter((k) => k.name !== item.partKind)
      .map((k) => ({
        value: `k:${k.id}`,
        text: k.name,
        label: `부품종류 바꾸기 · ${k.name}`,
      })),
  ];

  const recs = item.recommendations;
  const label = current ? (
    <PartLabel>
      {current.name}
      <small>
        {current.code}
        {draft?.partId !== undefined && draft.partId !== item.partId
          ? " · 저장 전"
          : ` · ${MAPPING_METHOD_LABEL[item.mappingMethod]}`}
      </small>
    </PartLabel>
  ) : item.mappingMethod === "AI_RECOMMENDED" && recs.length > 0 ? (
    <PartLabel>
      추천 확인 (AI {recs.length}개)
      <small>1순위 {recs[0]}</small>
    </PartLabel>
  ) : item.candidates.length > 0 ? (
    <PartLabel>
      부품 선택 (후보 {item.candidates.length}개)
      <small>{item.partKind}</small>
    </PartLabel>
  ) : (
    <PartLabel>
      {item.partKind
        ? `${item.partKind} 코드 선택`
        : "부품 선택 또는 부품 아님"}
      <small>{MAPPING_METHOD_LABEL[item.mappingMethod]}</small>
    </PartLabel>
  );

  return (
    <Dropdown
      block
      value={partId != null ? `p:${partId}` : ""}
      options={options}
      renderValue={label}
      invalid={Boolean(item.issue) && draft?.partId === undefined}
      disabled={disabled}
      aria-label={`${item.lineNo}번 줄 연결된 부품`}
      onChange={(v) => {
        const [kind, rest] = [v.slice(0, 1), v.slice(2)];
        if (kind === "p") onPick(Number(rest));
        else if (kind === "k") onKind(Number(rest));
        else onRecommend(rest);
      }}
    />
  );
}

interface LineDetailProps {
  doc: DocumentDetail;
  item: DocumentItem;
  draft: Draft | undefined;
  parts: { id: number; code: string; name: string }[];
  editable: boolean;
  onDraft: (patch: Draft) => void;
  onNotPart: (notPart: boolean) => void;
  onRemove: () => void;
}

/** 줄을 눌렀을 때 펼쳐지는 칸: 왼쪽 판단 근거, 오른쪽 기억·부품 아님·줄 삭제 */
function LineDetail({
  doc,
  item,
  draft,
  parts,
  editable,
  onDraft,
  onNotPart,
  onRemove,
}: LineDetailProps) {
  const [search, setSearch] = useState("");
  const reasons = reasonsOf(item, doc);
  const picked = draft?.partId !== undefined && draft.partId !== item.partId;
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

  return (
    <Detail>
      <DetailGrid>
        <div>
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
          {editable && !item.notPart && (
            <Section>
              <Input
                type="search"
                placeholder="다른 표준코드 직접 찾기 (품명·코드)"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label={`${item.lineNo}번 줄 표준코드 직접 찾기`}
              />
              {results.length > 0 && (
                <Choices>
                  {results.map((p) => (
                    <Choice
                      key={p.id}
                      type="button"
                      $selected={(draft?.partId ?? item.partId) === p.id}
                      onClick={() => {
                        onDraft({ partId: p.id });
                        setSearch("");
                      }}
                    >
                      {p.name} <code>{p.code}</code>
                    </Choice>
                  ))}
                </Choices>
              )}
            </Section>
          )}
        </div>
        {editable && (
          <DetailSide>
            {!item.notPart && (
              <Checkbox>
                <input
                  type="checkbox"
                  checked={Boolean(draft?.remember)}
                  disabled={!picked}
                  onChange={(e) => onDraft({ remember: e.target.checked })}
                />
                기억: 고른 코드를 다음부터 자동 연결
              </Checkbox>
            )}
            <Button size="sm" onClick={() => onNotPart(!item.notPart)}>
              {item.notPart ? "부품 아님 해제" : "부품 아님으로 표시"}
            </Button>
            <DeleteRow $besideSearch={!item.notPart}>
              <Button size="sm" variant="danger" icon="x" onClick={onRemove}>
                줄 삭제
              </Button>
            </DeleteRow>
          </DetailSide>
        )}
      </DetailGrid>
    </Detail>
  );
}

/**
 * 줄 추가. 서류에는 있는데 AI가 빠뜨린 줄(판독 실패 문서 포함)을 직접 넣음.
 * 표준코드도 이 창에서 고름. 고르지 않으면 서버가 별칭·품번으로 찾은 결과를 그대로 씀.
 */
const Warn = styled.p`
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0 0 16px;
  padding: 10px 12px;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1px solid ${({ theme }) => theme.status.warning.border};
  background: ${({ theme }) => theme.status.warning.bg};
  color: ${({ theme }) => theme.status.warning.fg};
  font-size: 13px;

  svg {
    flex: none;
    margin-top: 2px;
  }
`;

/** 문서 기본 정보(구분·서류 일자·거래처·차량) 고치기 */
function HeaderDialog({
  doc,
  onClose,
}: {
  doc: DocumentDetail;
  onClose: () => void;
}) {
  const update = useUpdateHeaderMutation(doc.id);
  const { data: vendors } = useVendorsQuery();
  const { data: vehicles } = useVehiclesQuery();
  const [direction, setDirection] = useState(doc.direction);
  const [docDate, setDocDate] = useState(doc.docDate ?? "");
  const [vendorId, setVendorId] = useState(doc.vendorId ?? 0);
  const [vehicleId, setVehicleId] = useState<number | null>(doc.vehicleId);
  const [search, setSearch] = useState("");
  const isIn = direction === "IN";

  /** 차량번호 뒷자리·차종·동력원(전기/디젤)·연식으로 찾기(최대 12대) */
  const vehicleChoices = useMemo(() => {
    const k = search.replace(/\s/g, "").toLowerCase();
    if (!vehicles) return [];
    return vehicles
      .filter((v) => {
        if (!k) return true;
        const text = `${v.plateNo}${v.vehicleType}${POWERTRAIN_LABEL[v.powertrain]}${v.modelYear}`;
        return text.replace(/\s/g, "").toLowerCase().includes(k);
      })
      .slice(0, 12);
  }, [vehicles, search]);
  const selectedVehicle = vehicles?.find((v) => v.id === vehicleId);

  const directionChanged = direction !== doc.direction;
  const vehicleChanged =
    !isIn && vehicleId != null && vehicleId !== doc.vehicleId;
  const nextDate = docDate || null;
  const nextVendor = vendorId || null;
  const headerChanged =
    nextDate !== doc.docDate || (isIn && nextVendor !== doc.vendorId);
  const changed = directionChanged || vehicleChanged || headerChanged;

  const submit = async () => {
    try {
      await update.mutateAsync({
        version: doc.version,
        direction: directionChanged ? direction : undefined,
        vehicleId: vehicleChanged ? (vehicleId ?? undefined) : undefined,
        // 출고 문서는 거래처를 건드리지 않음(지금 값 그대로 보냄)
        header: headerChanged
          ? { docDate: nextDate, vendorId: isIn ? nextVendor : doc.vendorId }
          : undefined,
      });
      toast(
        directionChanged ||
          vehicleChanged ||
          (isIn && nextVendor !== doc.vendorId)
          ? "기본 정보를 고쳤습니다. 바뀐 정보로 줄 코드를 다시 찾았습니다."
          : "기본 정보를 고쳤습니다.",
        "success",
      );
      onClose();
    } catch (e) {
      toast(errorMessage(e), "danger");
    }
  };

  return (
    <Dialog
      open
      wide
      title="기본 정보 수정"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button
            variant="primary"
            icon="check"
            loading={update.isPending}
            disabled={!changed}
            onClick={submit}
          >
            저장
          </Button>
        </>
      }
    >
      {directionChanged && (
        <Warn role="alert">
          <Icon name="alert" size={15} />
          <span>
            구분을 {isIn ? "입고" : "출고"}로 바꾸면 모든 줄의 표준코드를
            처음부터 다시 찾습니다. 직접 고른 코드도 다시 골라야 할 수 있습니다.
          </span>
        </Warn>
      )}
      <Row2 style={{ marginBottom: 18 }}>
        <Label>
          구분
          <Dropdown
            value={direction}
            onChange={setDirection}
            aria-label="구분"
            block
            options={[
              { value: "IN", label: "입고" },
              { value: "OUT", label: "출고" },
            ]}
          />
        </Label>
        <Label>
          서류 일자
          <Input
            type="date"
            value={docDate}
            onChange={(e) => setDocDate(e.target.value)}
          />
        </Label>
      </Row2>

      {isIn ? (
        <Section>
          <h3>거래처</h3>
          <p>
            서류에서 읽은 표기: <b>{doc.rawVendor ?? "없음"}</b>. 거래처를
            바꾸면 확인이 필요한 줄의 코드를 다시 찾습니다.
          </p>
          <Dropdown
            value={vendorId}
            onChange={setVendorId}
            aria-label="거래처"
            block
            options={[
              { value: 0, label: "연결 안 함(미확인)" },
              ...(vendors ?? [])
                .filter((v) => v.active || v.id === doc.vendorId)
                .map((v) => ({ value: v.id, label: v.name })),
            ]}
          />
        </Section>
      ) : (
        <Section>
          <h3>차량</h3>
          <p>
            서류에서 읽은 차량번호: <b>{doc.rawPlate ?? "없음"}</b>. 차량을
            바꾸면 차종·연식에 맞춰 줄 코드를 다시 찾습니다.
          </p>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="차량번호 뒷자리, 차종, 전기/디젤, 연식으로 검색 (예: 3172)"
            aria-label="차량 검색"
          />
          <Choices>
            {vehicleChoices.map((v) => (
              <Choice
                key={v.id}
                type="button"
                $selected={v.id === vehicleId}
                aria-pressed={v.id === vehicleId}
                onClick={() => setVehicleId(v.id)}
              >
                {v.plateNo}
                <code>
                  {v.vehicleType} · {POWERTRAIN_LABEL[v.powertrain]} ·{" "}
                  {v.modelYear}
                </code>
              </Choice>
            ))}
            {vehicles && vehicleChoices.length === 0 && (
              <p>찾는 차량이 없습니다.</p>
            )}
          </Choices>
          <p>
            선택한 차량:{" "}
            <b>
              {selectedVehicle
                ? `${selectedVehicle.plateNo} · ${selectedVehicle.vehicleType} (${POWERTRAIN_LABEL[selectedVehicle.powertrain]}, ${selectedVehicle.modelYear}년식)`
                : "없음(차량 미확인)"}
            </b>
          </p>
        </Section>
      )}
    </Dialog>
  );
}

function AddLineDialog({
  doc,
  onClose,
}: {
  doc: DocumentDetail;
  onClose: () => void;
}) {
  const add = useAddItemMutation(doc.id);
  const { data: parts } = usePartsQuery();
  const { data: kinds } = usePartKindsQuery();
  const isIn = doc.direction === "IN";
  const [rawName, setRawName] = useState("");
  const [rawPartNo, setRawPartNo] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [kindName, setKindName] = useState("");
  const [search, setSearch] = useState("");
  const [partId, setPartId] = useState<number | null>(null);
  const [remember, setRemember] = useState(false);

  /** 부품종류를 고르면 그 종류 전체, 검색어가 있으면 거기서 다시 거름 */
  const choices = useMemo(() => {
    const k = search.trim().toLowerCase();
    if (!parts || (!kindName && !k)) return [];
    return parts
      .filter((p) => !kindName || p.kindName === kindName)
      .filter(
        (p) =>
          !k ||
          p.code.toLowerCase().includes(k) ||
          p.name.toLowerCase().includes(k),
      )
      .slice(0, 12);
  }, [parts, kindName, search]);

  const selected = parts?.find((p) => p.id === partId);

  const submit = async () => {
    try {
      const before = new Set(doc.items.map((i) => i.id));
      const next = await add.mutateAsync({
        version: doc.version,
        rawName: rawName.trim(),
        rawPartNo: rawPartNo.trim() || null,
        quantity: quantity === "" ? null : Number(quantity),
        unitPrice: !isIn || unitPrice === "" ? null : Number(unitPrice),
        partId,
        remember,
      });
      const added = next.items.find((i) => !before.has(i.id));
      if (added?.issue)
        toast(
          `${added.lineNo}번 줄을 추가했습니다. ‘${added.issue}’ 확인이 남아 있습니다.`,
          "warning",
        );
      else
        toast(
          added ? `${added.lineNo}번 줄을 추가했습니다.` : "줄을 추가했습니다.",
          "success",
        );
      onClose();
    } catch (e) {
      toast(errorMessage(e), "danger");
    }
  };

  return (
    <Dialog
      open
      wide
      title="줄 추가"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button
            variant="primary"
            icon="plus"
            loading={add.isPending}
            disabled={!rawName.trim()}
            onClick={submit}
          >
            추가
          </Button>
        </>
      }
    >
      <Section>
        <p>
          서류에 적힌 그대로 입력하세요.
          {doc.readStatus === "FAILED" &&
            " 판독에 실패한 문서는 직접 입력한 줄로 판독 완료 처리됩니다."}
        </p>
        <Row2>
          <Label>
            품명(서류 표기, 필수)
            <Input
              value={rawName}
              onChange={(e) => setRawName(e.target.value)}
              placeholder="예: 오일필타"
              autoFocus
            />
          </Label>
          <Label>
            품번(있으면)
            <Input
              value={rawPartNo}
              onChange={(e) => setRawPartNo(e.target.value)}
              placeholder="예: 26300-35505"
            />
          </Label>
        </Row2>
      </Section>

      <Section>
        <h3>표준코드</h3>
        <p>
          부품종류를 고르거나 품명·코드로 검색해 고르세요. 고르지 않으면
          별칭·품번으로 자동으로 찾고, 못 찾으면 빨간 줄로 남습니다.
          {!isIn &&
            ` 출고 차량: ${doc.plateNo ?? "미확인"}${doc.vehicleLabel ? ` · ${doc.vehicleLabel}` : ""}`}
        </p>
        <Row2>
          <Dropdown
            value={kindName}
            onChange={(name) => {
              setKindName(name);
              setPartId(null);
            }}
            aria-label="부품종류"
            block
            options={[
              { value: "", label: "부품종류 전체" },
              ...(kinds ?? []).map((k) => ({ value: k.name, label: k.name })),
            ]}
          />
          <Input
            type="search"
            placeholder="품명이나 코드로 검색"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="표준코드 검색"
          />
        </Row2>
        {choices.length > 0 ? (
          <Choices>
            {choices.map((p) => (
              <Choice
                key={p.id}
                type="button"
                $selected={partId === p.id}
                onClick={() => setPartId(partId === p.id ? null : p.id)}
              >
                {p.name} <code>{p.code}</code>
              </Choice>
            ))}
          </Choices>
        ) : (
          (kindName || search.trim()) && <p>맞는 표준코드가 없습니다.</p>
        )}
        <p>
          선택한 코드:{" "}
          <b>
            {selected ? `${selected.name} (${selected.code})` : "자동으로 찾기"}
          </b>
        </p>
        {selected && rawName.trim() && (
          <Checkbox>
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            ‘{rawName.trim()}’을(를) 별칭으로 기억 — 다음부터 자동으로
            연결합니다
          </Checkbox>
        )}
      </Section>

      <Row2>
        <Label>
          수량
          <Input
            type="number"
            min={0}
            inputMode="numeric"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </Label>
        {isIn && (
          <Label>
            단가(원, 공급가)
            <Input
              type="number"
              min={0}
              inputMode="numeric"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
            />
          </Label>
        )}
      </Row2>
    </Dialog>
  );
}

/* ---------- 화면 ---------- */

interface Ask {
  title: string;
  body: string;
  label: string;
  run: () => void | Promise<void>;
}

export function ReviewDetailPage() {
  const id = Number(useParams().id);
  const { data: doc, isPending, error, refetch } = useDocumentQuery(id);
  const { data: parts } = usePartsQuery();
  const { data: kinds } = usePartKindsQuery();
  const approve = useApproveMutation(id);
  const reject = useRejectMutation(id);
  const unapprove = useUnapproveMutation(id);
  const update = useUpdateItemMutation(id);
  const removeItem = useRemoveItemMutation(id);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [expanded, setExpanded] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingHeader, setEditingHeader] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);
  const [removeReason, setRemoveReason] = useState("");
  const [dialog, setDialog] = useState<
    "approve" | "cancel" | "photo" | "audit" | null
  >(null);
  const [reason, setReason] = useState("");
  // 부품 아님·별칭 등록·AI 추천 승인은 확인 창을 거침(시안 결정 12/14)
  const [ask, setAsk] = useState<Ask | null>(null);
  const [photoOpen, setPhotoOpen] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [rotate, setRotate] = useState(0);
  const audit = useDocumentAuditQuery(id, dialog === "audit");

  if (isPending) return <Loading />;
  if (error || !doc) return <ErrorState error={error} onRetry={refetch} />;

  const isIn = doc.direction === "IN";
  const lineProblems = doc.items.filter((i) => i.issue).length;
  const dirtyItems = doc.items.filter((i) => isDirty(i, drafts[i.id]));
  const blockedText =
    [
      ...doc.documentIssues,
      ...(lineProblems > 0 ? [`확인이 필요한 줄 ${lineProblems}개`] : []),
    ].join(" · ") || "확인이 필요한 항목이 있습니다";
  const confirmed = doc.status === "CONFIRMED";
  const cancelling = confirmed ? unapprove : reject;
  const reviewing = doc.status === "REVIEW_PENDING";
  const reading = doc.readStatus === "WAITING" || doc.readStatus === "READING";
  const editable = reviewing && !reading;
  // 고친 값(저장 전)까지 반영한 합계
  const supply = supplyTotal(
    doc.items.map((i) => ({ ...i, ...valuesOf(i, drafts[i.id]) })),
  );
  const removingItem = doc.items.find((i) => i.id === removing);

  const setDraft = (itemId: number, patch: Draft) =>
    setDrafts((d) => ({ ...d, [itemId]: { ...d[itemId], ...patch } }));
  const clearDraft = (itemId: number) =>
    setDrafts((d) => {
      const next = { ...d };
      delete next[itemId];
      return next;
    });

  const failed = (e: unknown) => {
    toast(errorMessage(e), "danger");
    if (e instanceof ApiError && e.status === 409) refetch();
  };

  /** 부품종류를 바로 바꿈(후보가 새로 옴). 고르던 코드는 버림 */
  const changeKind = async (
    item: DocumentItem,
    patch: Pick<ItemPatch, "recommendedKind" | "partKindId">,
  ) => {
    try {
      await update.mutateAsync({
        itemId: item.id,
        version: doc.version,
        ...patch,
      });
      setDraft(item.id, { partId: undefined, remember: false });
    } catch (e) {
      failed(e);
    }
  };

  const recommend = (item: DocumentItem, kindName: string) =>
    setAsk({
      title: `AI 추천 ‘${kindName}’을(를) 승인할까요?`,
      body: `${item.lineNo}번 줄(${item.rawName})의 부품종류를 ‘${kindName}’로 정하고 그 종류의 표준코드 후보를 불러옵니다. 승인 기록은 수정이력에 남습니다.`,
      label: "승인",
      run: async () => {
        await changeKind(item, { recommendedKind: kindName });
        setAsk(null);
      },
    });

  const markNotPart = (item: DocumentItem, notPart: boolean) =>
    setAsk({
      title: notPart
        ? `${item.lineNo}번 줄을 부품 아님으로 표시할까요?`
        : `${item.lineNo}번 줄의 부품 아님을 해제할까요?`,
      body: notPart
        ? `‘${item.rawName}’ 줄을 운반비·공임처럼 부품이 아닌 줄로 보고 재고와 승인 검사에서 뺍니다.`
        : `‘${item.rawName}’ 줄을 다시 부품으로 보고 재고와 승인 검사에 넣습니다.`,
      label: notPart ? "부품 아님으로 표시" : "해제",
      run: async () => {
        try {
          await update.mutateAsync({
            itemId: item.id,
            version: doc.version,
            notPart,
          });
          clearDraft(item.id);
          setAsk(null);
        } catch (e) {
          setAsk(null);
          failed(e);
        }
      },
    });

  /** 고친 줄들을 차례로 보냄. 매번 돌아온 version을 다음 요청에 씀 */
  const saveAll = async () => {
    setSaving(true);
    let version = doc.version;
    let saved = 0;
    try {
      for (const item of dirtyItems) {
        const draft = drafts[item.id];
        const v = valuesOf(item, draft);
        const patch: ItemPatch = { itemId: item.id, version };
        if (draft.partId !== undefined && draft.partId !== item.partId) {
          patch.partId = draft.partId;
          patch.remember = Boolean(draft.remember);
        }
        if (v.quantity !== item.quantity || v.unitPrice !== item.unitPrice)
          patch.values = {
            quantity: v.quantity,
            unitPrice: isIn ? v.unitPrice : item.unitPrice,
          };
        const next = await update.mutateAsync(patch);
        version = next.version;
        clearDraft(item.id);
        saved++;
      }
      toast(`${saved}개 줄을 저장했습니다.`);
    } catch (e) {
      if (saved > 0) toast(`${saved}개 줄은 저장했습니다.`, "warning");
      failed(e);
    } finally {
      setSaving(false);
      setAsk(null);
    }
  };

  const onSave = () => {
    const remembered = dirtyItems.filter(
      (i) =>
        drafts[i.id].remember &&
        drafts[i.id].partId !== undefined &&
        drafts[i.id].partId !== i.partId,
    );
    if (remembered.length === 0) return saveAll();
    const names = remembered
      .map((i) => {
        const p = parts?.find((x) => x.id === drafts[i.id].partId);
        return `‘${i.rawName}’ → ${p ? `${p.name}(${p.code})` : "고른 코드"}`;
      })
      .join(", ");
    setAsk({
      title: `${dirtyItems.length}개 줄을 저장할까요?`,
      body: `${names}을(를) 별칭으로 등록해 다음 서류부터 자동으로 연결합니다.`,
      label: "저장",
      run: saveAll,
    });
  };

  const closeRemove = () => {
    setRemoving(null);
    setRemoveReason("");
  };

  const onRemove = async () => {
    if (!removingItem) return;
    try {
      await removeItem.mutateAsync({
        itemId: removingItem.id,
        version: doc.version,
        reason: removeReason.trim(),
      });
      toast(`${removingItem.lineNo}번 줄을 삭제했습니다.`, "warning");
      clearDraft(removingItem.id);
      setExpanded(null);
      closeRemove();
    } catch (e) {
      failed(e);
    }
  };

  const onApprove = async () => {
    try {
      await approve.mutateAsync(doc.version);
      setDialog(null);
      toast(`${doc.docNo}를 승인했습니다. 재고에 반영됐습니다.`, "success");
    } catch (e) {
      setDialog(null);
      failed(e);
    }
  };

  const onCancel = async () => {
    try {
      await cancelling.mutateAsync({
        version: doc.version,
        reason: reason.trim(),
      });
      setDialog(null);
      setReason("");
      toast(
        confirmed
          ? "승인을 취소했습니다. 재고에서 빠졌습니다."
          : "반려했습니다. 정비원에게 사유와 함께 돌아갑니다.",
        "warning",
      );
    } catch (e) {
      failed(e);
    }
  };

  const toggle = (itemId: number) =>
    setExpanded((cur) => (cur === itemId ? null : itemId));

  return (
    <>
      <Back to="/admin/review">
        <Icon name="chevronLeft" size={18} />
        검토 목록
      </Back>

      <Head>
        <div>
          <h1>
            <DirectionLabel direction={doc.direction} /> {doc.docType}
            <DocStatusBadge status={doc.status} />
            {doc.autoForwarded && (
              <Badge tone="warning" icon="clock">
                정비원 미확인
              </Badge>
            )}
            {doc.readStatus === "FAILED" && (
              <ReadStatusBadge status={doc.readStatus} />
            )}
          </h1>
          <MetaLine>
            <span className="code">{doc.docNo}</span> · {doc.registeredBy} 등록{" "}
            {formatDateTime(doc.registeredAt)}
            {doc.approvedAt &&
              ` · ${doc.approvedBy} ${formatDateTime(doc.approvedAt)} 승인`}{" "}
            ·{" "}
            <button type="button" onClick={() => setDialog("audit")}>
              수정이력
            </button>
          </MetaLine>
        </div>
        <Actions>
          {reviewing && !reading && dirtyItems.length > 0 ? (
            <BlockedHint>
              <Icon name="alertCircle" size={15} />
              저장하지 않은 줄 {dirtyItems.length}개
            </BlockedHint>
          ) : (
            reviewing &&
            !doc.canApprove &&
            !reading && (
              <BlockedHint>
                <Icon name="alertCircle" size={15} />
                {blockedText}
              </BlockedHint>
            )
          )}
          {(reviewing || confirmed) && (
            <Button variant="danger" onClick={() => setDialog("cancel")}>
              {confirmed ? "승인 취소" : "반려"}
            </Button>
          )}
          {reviewing && (
            <Button
              variant="primary"
              icon="check"
              disabled={!doc.canApprove || dirtyItems.length > 0}
              onClick={() => setDialog("approve")}
            >
              승인
            </Button>
          )}
        </Actions>
      </Head>

      {doc.photoUrl && (
        <PhotoBox aria-label="원본 사진">
          <PhotoStage $open={photoOpen}>
            <img
              src={doc.photoUrl}
              alt={`${doc.docType} 원본 사진`}
              style={{ transform: `rotate(${rotate}deg) scale(${zoom})` }}
              onClick={() => setDialog("photo")}
            />
          </PhotoStage>
          <PhotoTools $open={photoOpen}>
            {photoOpen ? (
              <>
                <button
                  type="button"
                  aria-label="사진 확대"
                  onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
                >
                  +
                </button>
                <button
                  type="button"
                  aria-label="사진 축소"
                  onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                >
                  −
                </button>
                <button
                  type="button"
                  aria-label="사진 돌리기"
                  onClick={() => setRotate((r) => (r + 90) % 360)}
                >
                  ↻
                </button>
                <button type="button" onClick={() => setPhotoOpen(false)}>
                  사진 접기
                </button>
              </>
            ) : (
              <>
                <PhotoFolded>원본 사진을 접었습니다.</PhotoFolded>
                <button type="button" onClick={() => setPhotoOpen(true)}>
                  사진 펼치기
                </button>
              </>
            )}
          </PhotoTools>
        </PhotoBox>
      )}

      <Card aria-labelledby="items-title">
        <TableTop>
          <h2 id="items-title">문서 내용</h2>
          <p>
            {editable
              ? "수량·단가는 칸에서 고치고 아래 ‘저장’, 줄을 누르면 근거가 펼쳐집니다"
              : "줄을 누르면 판단 근거가 펼쳐집니다. 검토 대기 문서만 고칠 수 있습니다."}
          </p>
        </TableTop>
        <InfoBar aria-label="기본 정보">
          <dl>
            {isIn ? (
              <div>
                <dt>거래처</dt>
                <dd className={doc.vendorId ? undefined : "bad"}>
                  {doc.vendorId ? doc.vendorName : "거래처 미확인"}
                  {!doc.vendorId && doc.rawVendor && (
                    <small>
                      서류 표기 ‘{doc.rawVendor}’ · 기준 정보에 없음
                    </small>
                  )}
                </dd>
              </div>
            ) : (
              <div>
                <dt>차량</dt>
                <dd className={doc.vehicleId ? undefined : "bad"}>
                  {doc.vehicleId ? doc.plateNo : "차량 미확인"}
                  {doc.vehicleId
                    ? doc.vehicleLabel && <small>{doc.vehicleLabel}</small>
                    : doc.rawPlate && (
                        <small>
                          서류 표기 ‘{doc.rawPlate}’ · 기준 정보에 없음
                        </small>
                      )}
                </dd>
              </div>
            )}
            <div>
              <dt>서류 일자</dt>
              <dd className={doc.docDate ? undefined : "bad"}>
                {doc.docDate ?? "읽지 못함"}
              </dd>
            </div>
          </dl>
          {editable && (
            <EditInfoButton
              size="sm"
              icon="edit"
              onClick={() => setEditingHeader(true)}
            >
              기본 정보 수정
            </EditInfoButton>
          )}
        </InfoBar>
        {reading ? (
          <ReadingBox role="status">
            <Spinner /> AI가 아직 서류를 읽고 있습니다.
          </ReadingBox>
        ) : (
          <>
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
                  const lineEditable = editable && !item.notPart;
                  return (
                    <Line
                      key={item.id}
                      $issue={Boolean(item.issue) && !dirty && !open}
                      $open={open}
                    >
                      <LineMain
                        $muted={item.notPart}
                        onClick={(e) => {
                          // 칸 안의 입력·드롭다운을 누른 것은 펼치지 않음
                          if (
                            (e.target as HTMLElement).closest(
                              "input, button, [role=listbox]",
                            )
                          )
                            return;
                          toggle(item.id);
                        }}
                      >
                        <div className="c-no num muted">{item.lineNo}</div>
                        <div className="c-raw">
                          <Raw>
                            {item.rawName}
                            {item.rawPartNo && <small>{item.rawPartNo}</small>}
                          </Raw>
                        </div>
                        <div className="c-part">
                          {item.notPart ? (
                            <span className="muted">부품 아님</span>
                          ) : lineEditable ? (
                            <PartCell
                              doc={doc}
                              item={item}
                              draft={draft}
                              kinds={kinds ?? []}
                              parts={parts ?? []}
                              disabled={update.isPending || saving}
                              onPick={(partId) => setDraft(item.id, { partId })}
                              onKind={(partKindId) =>
                                changeKind(item, { partKindId })
                              }
                              onRecommend={(name) => recommend(item, name)}
                            />
                          ) : (
                            <Raw>
                              {item.partCode ? (
                                <span>
                                  {item.partName} <code>{item.partCode}</code>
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
                                value={draft?.quantity ?? item.quantity ?? ""}
                                onChange={(e) =>
                                  setDraft(item.id, {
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
                                    draft?.unitPrice ?? item.unitPrice ?? ""
                                  }
                                  onChange={(e) =>
                                    setDraft(item.id, {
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
                          {dirty ? (
                            <Badge tone="info" icon="edit">
                              저장 전
                            </Badge>
                          ) : (
                            <Badge tone={status.tone} icon={status.icon}>
                              {status.label}
                            </Badge>
                          )}
                        </div>
                        <div className="c-toggle">
                          <Toggle
                            type="button"
                            $open={open}
                            aria-expanded={open}
                            aria-label={`${item.lineNo}번 줄 판단 근거 ${open ? "접기" : "펼치기"}`}
                            onClick={() => toggle(item.id)}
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
                          parts={parts ?? []}
                          editable={editable}
                          onDraft={(patch) => setDraft(item.id, patch)}
                          onNotPart={(notPart) => markNotPart(item, notPart)}
                          onRemove={() => setRemoving(item.id)}
                        />
                      )}
                    </Line>
                  );
                })}
                {doc.items.length === 0 && (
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
            <Foot>
              <div>
                {editable && (
                  <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
                    줄 추가
                  </Button>
                )}
              </div>
              <FootRight>
                {isIn && (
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
                )}
                {editable && (
                  <>
                    <Button
                      disabled={dirtyItems.length === 0 || saving}
                      onClick={() => setDrafts({})}
                    >
                      초기화
                    </Button>
                    <Button
                      variant="primary"
                      loading={saving}
                      disabled={dirtyItems.length === 0}
                      onClick={onSave}
                    >
                      저장
                    </Button>
                  </>
                )}
              </FootRight>
            </Foot>
          </>
        )}
      </Card>

      {adding && <AddLineDialog doc={doc} onClose={() => setAdding(false)} />}
      {editingHeader && (
        <HeaderDialog doc={doc} onClose={() => setEditingHeader(false)} />
      )}

      <ConfirmDialog
        open={ask != null}
        title={ask?.title}
        confirmLabel={ask?.label ?? "확인"}
        loading={update.isPending || saving}
        onConfirm={() => ask?.run()}
        onClose={() => setAsk(null)}
      >
        {ask?.body}
      </ConfirmDialog>

      <ConfirmDialog
        open={removingItem != null}
        title={`${removingItem?.lineNo}번 줄을 삭제할까요?`}
        confirmLabel="삭제"
        confirmVariant="danger"
        confirmDisabled={!removeReason.trim()}
        loading={removeItem.isPending}
        onConfirm={onRemove}
        onClose={closeRemove}
      >
        <p style={{ marginTop: 0 }}>
          ‘{removingItem?.rawName}’ 줄을 문서에서 뺍니다. 지운 내용과 사유는
          수정이력에 남습니다.
          {removingItem &&
            !removingItem.notPart &&
            " 운반비·공임처럼 부품이 아닌 줄이면 삭제 대신 ‘부품 아님으로 표시’를 쓰세요."}
        </p>
        <Label>
          삭제 사유(필수)
          <Textarea
            rows={2}
            value={removeReason}
            onChange={(e) => setRemoveReason(e.target.value)}
            placeholder="예: 같은 줄이 두 번 읽힘"
          />
        </Label>
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === "approve"}
        title={`${doc.docNo}를 승인할까요?`}
        confirmLabel="승인"
        loading={approve.isPending}
        onConfirm={onApprove}
        onClose={() => setDialog(null)}
      >
        {doc.items.filter((i) => !i.notPart).length}개 줄이{" "}
        {isIn ? "입고" : "출고"}로 재고에 반영됩니다. 승인한 문서는 고칠 수
        없고, 잘못 승인했다면 ‘승인 취소’(사유 필수) 후 다시 처리합니다.
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === "cancel"}
        title={confirmed ? "승인을 취소할까요?" : "이 문서를 반려할까요?"}
        confirmLabel={confirmed ? "승인 취소" : "반려"}
        confirmVariant="danger"
        confirmDisabled={!reason.trim()}
        loading={cancelling.isPending}
        onConfirm={onCancel}
        onClose={() => setDialog(null)}
      >
        <p style={{ marginTop: 0 }}>
          {confirmed
            ? "재고에 반영된 수량이 빠지고, 문서는 다시 검토 대기로 돌아갑니다."
            : "정비원에게 사유와 함께 돌려보냅니다. 정비원이 다시 찍거나 등록을 취소합니다. 재고에는 반영되지 않습니다."}
        </p>
        <Label>
          {confirmed
            ? "승인 취소 사유(필수)"
            : "반려 사유(필수, 정비원에게 그대로 보임)"}
          <Textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={
              confirmed
                ? "예: 수량을 잘못 확인함"
                : "예: 사진이 흐려 단가가 안 보입니다"
            }
          />
        </Label>
      </ConfirmDialog>

      <Dialog
        open={dialog === "audit"}
        title={`${doc.docNo} 수정이력`}
        onClose={() => setDialog(null)}
      >
        {audit.isPending ? (
          <Spinner />
        ) : audit.error ? (
          <p>{errorMessage(audit.error)}</p>
        ) : audit.data.length > 0 ? (
          <AuditList>
            {audit.data.map((log) => (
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
                {log.before != null && log.after != null && (
                  <small className="detail">
                    {log.before} → {log.after}
                  </small>
                )}
                {log.reason && <small className="detail">사유: {log.reason}</small>}
              </li>
            ))}
          </AuditList>
        ) : (
          <p>아직 수정한 기록이 없습니다.</p>
        )}
      </Dialog>

      <Dialog
        open={dialog === "photo"}
        title={`${doc.docNo} 원본 사진`}
        onClose={() => setDialog(null)}
        wide
      >
        {doc.photoUrl && (
          <img
            src={doc.photoUrl}
            alt={`${doc.docType} 원본 사진`}
            style={{ width: "100%", borderRadius: 8 }}
          />
        )}
      </Dialog>
    </>
  );
}
