import styled from "@emotion/styled";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError } from "@/api/client";
import {
  useAddItemMutation,
  useAliasesQuery,
  useApproveMutation,
  useDocumentAuditQuery,
  useDocumentQuery,
  useLatestStocksMutation,
  usePartKindsQuery,
  usePartsQuery,
  useRejectMutation,
  useRereadMutation,
  useReresolveMutation,
  useRemoveItemMutation,
  useUnapproveMutation,
  useUpdateHeaderMutation,
  useUpdateItemMutation,
  useVehicleFitQuery,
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
import { Button, DeleteButton, EditButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog, Dialog } from "@/components/ui/Dialog";
import { Checkbox, CheckInput, Input, Label, Textarea } from "@/components/ui/Field";
import { Dropdown, type DropdownOption } from "@/components/ui/Dropdown";
import { Icon } from "@/components/ui/Icon";
import { ItemName } from "@/components/ui/ItemName";
import { MasterCreateDialog } from "@/components/domain/MasterEditDialog";
import { Paginated } from "@/components/ui/Pagination";
import { Table, TableWrap } from "@/components/ui/Table";
import {
  ErrorState,
  errorMessage,
  Loading,
  Spinner,
} from "@/components/ui/States";
import { toast } from "@/components/ui/Toast";
import { formatDateTime, formatNumber, formatWon } from "@/lib/format";
import { lineStatusOf, reasonsOf } from "@/lib/lineReasons";
import { negativeAfterOut, type NegativeStock } from "@/lib/stock";
import { usePageTab } from "@/hooks/usePageTab";
import { usePageTabsStore } from "@/stores/usePageTabsStore";
import { StatusIcon } from "@/components/ui/StatusIcon";
import { amountTotal, vatOf, withVat } from "@/lib/money";
import {
  convertValues,
  lineAmount,
  setQuantityText,
  UNIT_KIND_LABEL,
  unitFactor,
  type UnitKind,
} from "@/lib/units";
import { Segmented } from "@/components/ui/Segmented";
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
  ${({ theme }) => theme.typography.body}
  color: ${({ theme }) => theme.colors.textBody};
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
    ${({ theme }) => theme.typography.pageTitle}
  }

  p {
    margin: 4px 0 0;
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    ${({ theme }) => theme.typography.body}
    color: ${({ theme }) => theme.colors.textBody};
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
  ${({ theme }) => theme.typography.bodySub}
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
    ${({ theme }) => theme.typography.label}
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
  ${({ theme }) => theme.typography.bodySub}
  color: #fff;
`;

const Raw = styled.div`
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

/** 서류 표기 아래 "2 SET = 20개" */
const SetText = styled.span`
  ${({ theme }) => theme.typography.caption}
  color: ${({ theme }) => theme.colors.textMuted};
`;

const Method = styled.span`
  ${({ theme }) => theme.typography.caption}
  color: ${({ theme }) => theme.colors.textMuted};
`;

/* 문서 품목: 표(table) 대신 줄마다 카드 한 장. 열 폭은 --line-cols 하나로 맞춤 */
const LINE_COLS_IN =
  "28px minmax(120px, 1fr) minmax(260px, 2.4fr) 104px 124px 40px 28px";
const LINE_COLS_OUT =
  "28px minmax(120px, 1fr) minmax(260px, 2.6fr) 104px 40px 28px";

/** 품목 목록이 이보다 좁으면 줄을 위아래로 쌓음. 창 폭이 아니라 목록 폭으로 정해야 메뉴를 펼쳤을 때도 칸이 넘치지 않음 */
const NARROW_LINES = "@container lines (max-width: 819px)";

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

/** 차량에 붙는 문서 경고 문구(백엔드 PR #18: 차량번호 끝 4자리만 일치) */
function plateWarningsOf(doc: DocumentDetail): string[] {
  if (!doc.documentWarnings.includes("PLATE_LAST_DIGITS")) return [];
  const written = doc.rawPlate ? `서류에는 ‘${doc.rawPlate}’로 읽혔어요. ` : "";
  return [
    `차량번호 끝 4자리만 일치: ${written}끝 4자리로 찾은 차량이 맞는지 사진과 확인해 주세요.`,
  ];
}

/** 서류 일자에 붙는 문서 경고 문구(PRD 7장 마-2, 9장 라 연도 보완) */
function dateWarningsOf(doc: DocumentDetail): string[] {
  const out: string[] = [];
  if (doc.documentWarnings.includes("YEAR_FILLED")) {
    const year = doc.docDate?.slice(0, 4);
    out.push(
      `연도 보완: 서류에 연도가 없어 ${year ? `${year}년을` : "연도를"} 붙였어요. 사진과 맞는지 확인해 주세요.`,
    );
  }
  if (doc.documentWarnings.includes("DATE_CHECK")) {
    const diff = doc.docDateDiffDays;
    const basis = doc.dateCheckDays != null ? ` (기준 ${doc.dateCheckDays}일)` : "";
    out.push(
      diff != null
        ? `일자 확인: 등록일과 ${Math.abs(diff)}일 차이 나요${basis}.`
        : `일자 확인: 등록일과 차이가 커요${basis}.`,
    );
  }
  return out;
}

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

/* ---------- 판단 근거 ---------- */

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

const ReadingBox = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 24px;
  color: ${({ theme }) => theme.colors.textBody};
`;

/* ---------- 줄 수정(A-03) ---------- */

const Section = styled.div`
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

const Choices = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;

/** 창 안 소제목 줄: 왼쪽 제목, 오른쪽 '새로 추가' 버튼 */
const SectionHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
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
  ${({ theme }) => theme.typography.bodySub}
  text-align: left;
  color: ${({ theme, $bad }) =>
    $bad ? theme.colors.textMuted : theme.colors.text};

  code {
    ${({ theme }) => theme.typography.micro}
    color: ${({ theme }) => theme.colors.textMuted};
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
    ${({ theme }) => theme.typography.cardTitle}
  }

  p {
    margin: 0;
    ${({ theme }) => theme.typography.bodySub}
    color: ${({ theme }) => theme.colors.textBody};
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

  .fit {
    font-weight: 700;
    margin-right: 4px;
  }
  .fit.ok {
    color: ${({ theme }) => theme.status.success.fg};
  }
  .fit.no {
    color: ${({ theme }) => theme.status.danger.fg};
  }

  small {
    ${({ theme }) => theme.typography.caption}
    color: ${({ theme }) => theme.colors.textMuted};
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
  margin-left: auto;
`;

/** 부품종류 바꾸기(저장 전). AI 추천 승인이면 recommended */
interface KindDraft {
  name: string;
  partKindId?: number;
  recommended?: boolean;
}

/** 저장 전 고친 값. 줄 id별. 모두 [저장]을 눌러야 서버에 감 */
interface Draft {
  partId?: number;
  quantity?: string;
  unitPrice?: string;
  /** 고른 단위. 수량·단가는 이 단위로 환산한 값으로 보임 */
  unit?: UnitKind;
  remember?: boolean;
  notPart?: boolean;
  kind?: KindDraft;
  /** 있으면 삭제 예정(사유) */
  removeReason?: string;
}

type Drafts = Record<number, Draft>;

/** 기본 정보 고친 값(저장 전) */
interface HeaderDraft {
  direction: DocumentDetail["direction"];
  docDate: string | null;
  vendorId: number | null;
  vehicleId: number | null;
}

/** 추가 예정 줄(저장 전) */
interface NewLine {
  key: number;
  rawName: string;
  rawPartNo: string | null;
  quantity: number | null;
  unitPrice: number | null;
  partId: number | null;
  remember: boolean;
}

type PartOpt = { id: number; code: string; name: string; kindName: string };

/** 저장된 값과 다른 코드를 새로 골랐는지(기억 체크를 쓸 수 있는지) */
const pickedNew = (item: DocumentItem, draft: Draft | undefined) =>
  draft?.partId !== undefined &&
  (draft.partId !== item.partId || draft.kind !== undefined);

/** 저장 전 부품 아님 여부 */
const notPartOf = (item: DocumentItem, draft: Draft | undefined) =>
  draft?.notPart ?? item.notPart;

const toNum = (v: string) => (v.trim() === "" ? null : Number(v));

/** 고른 단위를 반영한, 지금 수량·단가에 곱해진 개수 */
const factorOf = (item: DocumentItem, draft: Draft | undefined) =>
  unitFactor({
    unit: draft?.unit ?? item.unit,
    unitsPerSet: item.unitsPerSet,
  });

/** 고친 값을 반영한 수량·단가 */
function valuesOf(item: DocumentItem, draft: Draft | undefined) {
  const base = convertValues(item, unitFactor(item), factorOf(item, draft));
  return {
    quantity:
      draft?.quantity !== undefined ? toNum(draft.quantity) : base.quantity,
    unitPrice:
      draft?.unitPrice !== undefined ? toNum(draft.unitPrice) : base.unitPrice,
  };
}

/** 고친 값을 반영한 줄 금액. 수량·단가를 고치지 않았으면 서버가 준 금액 그대로 */
function amountOf(item: DocumentItem, draft: Draft | undefined) {
  const v = valuesOf(item, draft);
  return v.quantity === item.quantity && v.unitPrice === item.unitPrice
    ? item.amount
    : lineAmount(v, factorOf(item, draft));
}

/** 단위 고르기(저장 전). 직접 고친 수량·단가도 같은 비율로 바꿈 */
function chooseUnit(
  item: DocumentItem,
  draft: Draft | undefined,
  unit: UnitKind,
): Draft {
  const v = convertValues(
    valuesOf(item, draft),
    factorOf(item, draft),
    factorOf(item, { unit }),
  );
  const text = (n: number | null) => (n == null ? "" : String(n));
  return {
    unit,
    ...(draft?.quantity !== undefined && { quantity: text(v.quantity) }),
    ...(draft?.unitPrice !== undefined && { unitPrice: text(v.unitPrice) }),
  };
}

/** 저장할 것이 있는 줄인지 */
function isDirty(item: DocumentItem, draft: Draft | undefined) {
  if (!draft) return false;
  const v = valuesOf(item, draft);
  return (
    draft.removeReason !== undefined ||
    notPartOf(item, draft) !== item.notPart ||
    draft.kind !== undefined ||
    (draft.partId !== undefined && draft.partId !== item.partId) ||
    (draft.unit !== undefined && draft.unit !== item.unit) ||
    v.quantity !== item.quantity ||
    v.unitPrice !== item.unitPrice
  );
}

interface PartCellProps {
  item: DocumentItem;
  draft: Draft | undefined;
  kinds: { id: number; name: string }[];
  parts: PartOpt[];
  /** 출고 차량에 맞는 부품인지(입고·차량 없음·불러오는 중이면 null) */
  fits: (partId: number, fallback: boolean | null) => boolean | null;
  disabled: boolean;
  onPick: (partId: number) => void;
  onKind: (partKindId: number) => void;
  onRecommend: (kindName: string) => void;
}

/**
 * 연결된 부품 칸. 후보 코드, AI 추천 부품종류, 부품종류 바꾸기를 한 목록에서 고름.
 * 모두 저장 전 값으로만 바뀌고 [저장]을 눌러야 반영됨. 부품종류를 바꾸면
 * 그 종류의 표준코드를 기준 정보에서 후보로 보여 줌.
 */
function PartCell({
  item,
  draft,
  kinds,
  parts,
  fits,
  disabled,
  onPick,
  onKind,
  onRecommend,
}: PartCellProps) {
  const mark = (fit: boolean | null) => (fit === null ? "" : fit ? "✓ " : "✗ ");
  const kind = draft?.kind;
  // 부품종류를 바꿨으면 원래 코드·후보는 버리고 그 종류의 코드를 후보로
  const partId = kind ? draft?.partId : (draft?.partId ?? item.partId);
  const kindName = kind ? kind.name : item.partKind;
  const candidates = kind
    ? parts
        .filter((p) => p.kindName === kind.name)
        .map((p) => ({
          partId: p.id,
          code: p.code,
          name: p.name,
          fitsVehicle: fits(p.id, null),
        }))
    : item.candidates.map((c) => ({
        ...c,
        fitsVehicle: fits(c.partId, c.fitsVehicle),
      }));
  const current =
    candidates.find((c) => c.partId === partId) ??
    parts.find((p) => p.id === partId);

  const options: DropdownOption<string>[] = [
    ...candidates.map((c) => ({
      value: `p:${c.partId}`,
      text: c.name,
      label: (
        <>
          {mark(c.fitsVehicle)}
          <ItemName name={c.name} /> <code>{c.code}</code>
        </>
      ),
    })),
    // 후보 밖에서 고른 코드(품번 일치·직접 찾기)
    ...(current && !candidates.some((c) => c.partId === partId)
      ? [
          {
            value: `p:${partId}`,
            text: current.name,
            label: (
              <>
                {partId != null && mark(fits(partId, null))}
                <ItemName name={current.name} /> <code>{current.code}</code>
              </>
            ),
          },
        ]
      : []),
    ...item.recommendations
      .filter((name) => name !== kindName)
      .map((name) => ({
        value: `r:${name}`,
        text: name,
        label: `AI 추천 ${item.recommendations.indexOf(name) + 1}순위 · ${name}`,
      })),
    ...kinds
      .filter((k) => k.name !== kindName)
      .map((k) => ({
        value: `k:${k.id}`,
        text: k.name,
        label: `부품종류 바꾸기 · ${k.name}`,
      })),
  ];

  const recs = item.recommendations;
  const currentFit =
    partId == null
      ? null
      : (candidates.find((c) => c.partId === partId)?.fitsVehicle ??
        fits(partId, null));
  const label = current ? (
    <PartLabel>
      <span>
        {currentFit !== null && (
          <span
            className={`fit ${currentFit ? "ok" : "no"}`}
            title={
              currentFit ? "이 차량에 맞는 부품" : "이 차량에 맞지 않는 부품"
            }
          >
            {currentFit ? "✓" : "✗"}
          </span>
        )}
        <ItemName name={current.name} />
      </span>
      <small>
        {current.code}
        {draft?.partId !== undefined && draft.partId !== item.partId
          ? " · 저장 전"
          : ` · ${MAPPING_METHOD_LABEL[item.mappingMethod]}`}
      </small>
    </PartLabel>
  ) : kind ? (
    <PartLabel>
      {candidates.length > 0
        ? `부품 선택 (후보 ${candidates.length}개)`
        : `${kind.name} 코드 선택`}
      <small>
        {kind.recommended ? "AI 추천 승인" : "부품종류 바꿈"} · {kind.name} ·
        저장 전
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
      invalid={Boolean(item.issue) && !isDirty(item, draft)}
      disabled={disabled}
      aria-label={`${item.lineNo}번 줄 연결된 부품`}
      onChange={(v) => {
        const [type, rest] = [v.slice(0, 1), v.slice(2)];
        if (type === "p") onPick(Number(rest));
        else if (type === "k") onKind(Number(rest));
        else onRecommend(rest);
      }}
    />
  );
}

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
function LineDetail({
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
        {editable && !removed && !notPart && item.unitsPerSet != null && (
          <ActionBar
            aria-label={`${item.lineNo}번 줄 단위 고르기`}
            role="group"
          >
            <BarNote>서류의 수량은</BarNote>
            <Segmented>
              {(["SET", "EA"] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  aria-pressed={(draft?.unit ?? item.unit) === unit}
                  onClick={() => onUnit(unit)}
                >
                  {UNIT_KIND_LABEL[unit]}
                </button>
              ))}
            </Segmented>
            <BarNote>
              1SET = {item.unitsPerSet}개
              {item.rawUnit && ` · 서류에 적힌 단위 ‘${item.rawUnit}’`}
            </BarNote>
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

/**
 * 줄 추가. 서류에는 있는데 AI가 빠뜨린 줄(판독 실패 문서 포함)을 직접 넣음.
 * 표준코드도 이 창에서 고름. 고르지 않으면 서버가 별칭·품번으로 찾은 결과를 그대로 씀.
 */
/** 음수가 되는 승인 후 재고 */
const NegativeCell = styled.td`
  color: ${({ theme }) => theme.status.danger.fg};
  font-weight: 700;
`;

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
  ${({ theme }) => theme.typography.bodySub}

  svg {
    flex: none;
    margin-top: 2px;
  }
`;

const DialogNote = styled.p`
  margin-top: 0;
  ${({ theme }) => theme.typography.bodySub}
`;

/** 문서 기본 정보(구분·서류 일자·거래처·차량) 고치기. [적용]은 저장 전 값으로만 바꿈 */
function HeaderDialog({
  doc,
  initial,
  onApply,
  onClose,
}: {
  doc: DocumentDetail;
  /** 지금 보이는 값(저장 전 값 포함) */
  initial: HeaderDraft;
  onApply: (next: HeaderDraft) => void;
  onClose: () => void;
}) {
  const { data: vendors } = useVendorsQuery();
  const { data: vehicles } = useVehiclesQuery();
  const [direction, setDirection] = useState(initial.direction);
  const [docDate, setDocDate] = useState(initial.docDate ?? "");
  const [vendorId, setVendorId] = useState(initial.vendorId ?? 0);
  const [vehicleId, setVehicleId] = useState<number | null>(initial.vehicleId);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState<"vendors" | "vehicles" | null>(null);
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
  const next: HeaderDraft = {
    direction,
    docDate: docDate || null,
    vendorId: vendorId || null,
    vehicleId,
  };
  const changed =
    next.direction !== initial.direction ||
    next.docDate !== initial.docDate ||
    (isIn && next.vendorId !== initial.vendorId) ||
    (!isIn && next.vehicleId !== initial.vehicleId);

  const submit = () => {
    onApply(next);
    onClose();
  };

  return (
    <>
      <Dialog
        open
        wide
        title="기본 정보 수정"
        // 추가 창이 떠 있으면 Esc·바깥 클릭은 추가 창만 닫음
        onClose={creating ? () => {} : onClose}
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              닫기
            </Button>
            <Button
              variant="primary"
              icon="check"
              disabled={!changed}
              onClick={submit}
            >
              적용
            </Button>
          </>
        }
      >
        <DialogNote>
          적용한 내용은 화면에만 표시되고, 아래 ‘저장’을 눌러야 반영됩니다.
        </DialogNote>
        {directionChanged && (
          <Warn role="alert">
            <Icon name="alert" size={15} />
            <span>
              구분을 {isIn ? "입고" : "출고"}로 바꾸면 저장할 때 모든 줄의
              표준코드를 처음부터 다시 찾습니다. 직접 고른 코드도 다시 골라야 할
              수 있습니다.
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
            <SectionHead>
              <h3>거래처</h3>
              <Button
                size="sm"
                icon="plus"
                onClick={() => setCreating("vendors")}
              >
                새 거래처 추가
              </Button>
            </SectionHead>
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
            <SectionHead>
              <h3>차량</h3>
              <Button
                size="sm"
                icon="plus"
                onClick={() => setCreating("vehicles")}
              >
                새 차량 추가
              </Button>
            </SectionHead>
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
      {creating && (
        <MasterCreateDialog
          type={creating}
          initial={
            creating === "vendors"
              ? { name: doc.rawVendor ?? "" }
              : { plateNo: (doc.rawPlate ?? "").replace(/\s+/g, "") }
          }
          onCreated={(newId) => {
            if (creating === "vendors") setVendorId(newId);
            else {
              setVehicleId(newId);
              setSearch("");
            }
          }}
          onClose={() => setCreating(null)}
        />
      )}
    </>
  );
}

function AddLineDialog({
  doc,
  isIn,
  onAdd,
  onClose,
}: {
  doc: DocumentDetail;
  /** 저장 전 구분까지 반영한 입고 여부 */
  isIn: boolean;
  onAdd: (line: Omit<NewLine, "key">) => void;
  onClose: () => void;
}) {
  const { data: parts } = usePartsQuery();
  const { data: kinds } = usePartKindsQuery();
  const [rawName, setRawName] = useState("");
  const [rawPartNo, setRawPartNo] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [kindName, setKindName] = useState("");
  const [search, setSearch] = useState("");
  const [partId, setPartId] = useState<number | null>(null);
  const [remember, setRemember] = useState(false);
  const [creating, setCreating] = useState(false);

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

  const submit = () => {
    onAdd({
      rawName: rawName.trim(),
      rawPartNo: rawPartNo.trim() || null,
      quantity: quantity === "" ? null : Number(quantity),
      unitPrice: !isIn || unitPrice === "" ? null : Number(unitPrice),
      partId,
      remember: Boolean(partId) && remember,
    });
    onClose();
  };

  return (
    <>
      <Dialog
        open
        wide
        title="줄 추가"
        // 추가 창이 떠 있으면 Esc·바깥 클릭은 추가 창만 닫음
        onClose={creating ? () => {} : onClose}
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              닫기
            </Button>
            <Button
              variant="primary"
              icon="plus"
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
            서류에 적힌 그대로 입력하세요. 추가한 줄은 아래 ‘저장’을 눌러야
            반영됩니다.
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
          <SectionHead>
            <h3>표준코드</h3>
            <Button size="sm" icon="plus" onClick={() => setCreating(true)}>
              새 부품 추가
            </Button>
          </SectionHead>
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
                  <ItemName name={p.name} /> <code>{p.code}</code>
                </Choice>
              ))}
            </Choices>
          ) : (
            (kindName || search.trim()) && <p>맞는 표준코드가 없습니다.</p>
          )}
          <p>
            선택한 코드:{" "}
            <b>
              {selected ? (
                <>
                  <ItemName name={selected.name} /> ({selected.code})
                </>
              ) : (
                "자동으로 찾기"
              )}
            </b>
          </p>
          {selected && rawName.trim() && (
            <Checkbox>
              <CheckInput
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
      {creating && (
        <MasterCreateDialog
          type="parts"
          initial={{
            name: search.trim() || rawName.trim(),
            partKindId: kinds?.find((k) => k.name === kindName)?.id,
          }}
          onCreated={(newId) => {
            setPartId(newId);
            setSearch("");
          }}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}

/* ---------- 화면 ---------- */

interface Ask {
  title: string;
  body: string[];
  /** 저장 전에 꼭 봐야 할 경고(부품종류 불일치·차량 부적합·별칭 덮어쓰기) */
  warnings?: string[];
  label: string;
  run: () => void | Promise<void>;
}

export function ReviewDetailPage() {
  const id = Number(useParams().id);
  const { data: doc, isPending, error, refetch } = useDocumentQuery(id);
  const { data: parts } = usePartsQuery();
  const { data: kinds } = usePartKindsQuery();
  const approve = useApproveMutation(id);
  const latestStocks = useLatestStocksMutation();
  const reject = useRejectMutation(id);
  const reread = useRereadMutation(id);
  const reresolve = useReresolveMutation(id);
  const unapprove = useUnapproveMutation(id);
  const update = useUpdateItemMutation(id);
  const removeItem = useRemoveItemMutation(id);
  const updateHeader = useUpdateHeaderMutation(id);
  const addItem = useAddItemMutation(id);
  const { data: vendors } = useVendorsQuery();
  const { data: vehicles } = useVehiclesQuery();
  const { data: aliases } = useAliasesQuery();
  // 모든 고친 값은 저장 전 상태로만 들고 있다가 [저장]에서 한 번에 보냄
  const [drafts, setDrafts] = useState<Drafts>({});
  const [headerDraft, setHeaderDraft] = useState<HeaderDraft | null>(null);
  const [newLines, setNewLines] = useState<NewLine[]>([]);
  // 출고 문서면 (저장 전 값까지 반영한) 차량에 맞는 부품 id. ✓/✗ 표시에 씀
  const fitVehicleId =
    doc && (headerDraft?.direction ?? doc.direction) === "OUT"
      ? headerDraft
        ? headerDraft.vehicleId
        : doc.vehicleId
      : null;
  const { data: fitSet } = useVehicleFitQuery(fitVehicleId);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingHeader, setEditingHeader] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);
  // 줄 펼친 칸에서 '새 부품 추가'를 누른 줄과 미리 채울 품명
  const [creatingPart, setCreatingPart] = useState<{
    item: DocumentItem;
    name: string;
  } | null>(null);
  const [removeReason, setRemoveReason] = useState("");
  const [dialog, setDialog] = useState<
    "approve" | "negative" | "cancel" | "reread" | "reresolve" | "photo" | "audit" | null
  >(null);
  // 승인하면 재고가 음수가 되는 부품(경고 창에 보여 줌)
  const [negatives, setNegatives] = useState<NegativeStock[]>([]);
  const [reason, setReason] = useState("");
  // 부품 아님·별칭 등록·AI 추천 승인은 [저장] 때 확인 창을 거침(시안 결정 12/14)
  const [ask, setAsk] = useState<Ask | null>(null);
  const [photoOpen, setPhotoOpen] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [rotate, setRotate] = useState(0);
  const audit = useDocumentAuditQuery(id, dialog === "audit");
  usePageTab({
    title: doc?.docNo,
    dirty:
      headerDraft != null ||
      newLines.length > 0 ||
      (doc?.items.some((i) => isDirty(i, drafts[i.id])) ?? false),
  });

  /** 검토 목록에서 고른 상태·구분으로 돌아감. 목록 탭을 닫았으면 기본 목록 */
  const listUrl = usePageTabsStore(
    (s) => s.tabs.find((t) => t.key === "/admin/review")?.url ?? "/admin/review",
  );

  if (isPending) return <Loading />;
  if (error || !doc) return <ErrorState error={error} onRetry={refetch} />;

  const header: HeaderDraft = headerDraft ?? {
    direction: doc.direction,
    docDate: doc.docDate,
    vendorId: doc.vendorId,
    vehicleId: doc.vehicleId,
  };
  const isIn = header.direction === "IN";
  const headerChanged =
    headerDraft != null &&
    (header.direction !== doc.direction ||
      header.docDate !== doc.docDate ||
      (isIn && header.vendorId !== doc.vendorId) ||
      (!isIn && header.vehicleId !== doc.vehicleId));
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
  const lineProblems = doc.items.filter((i) => i.issue).length;
  const dirtyItems = doc.items.filter((i) => isDirty(i, drafts[i.id]));
  const pendingCount =
    dirtyItems.length + newLines.length + (headerChanged ? 1 : 0);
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
  // 고친 값(저장 전)까지 반영한 합계. 삭제 예정 줄은 빼고 추가 예정 줄은 넣음
  const supply = amountTotal([
    ...doc.items
      .filter((i) => drafts[i.id]?.removeReason === undefined)
      .map((i) => ({
        amount: amountOf(i, drafts[i.id]),
        notPart: notPartOf(i, drafts[i.id]),
      })),
    ...newLines.map((l) => ({ amount: lineAmount(l), notPart: false })),
  ]);
  const removingItem = doc.items.find((i) => i.id === removing);
  const vendorName = vendors?.find((v) => v.id === header.vendorId)?.name;
  // 저장 전에 거래처를 바꿨으면 그 거래처의 부가세 구분으로 미리 보여 줌(서류 이름으로 정해진 구분은 그대로)
  const vatOfVendor = (vendorId: number | null) =>
    vendors?.find((v) => v.id === vendorId)?.vatIncluded === true;
  const vatIncluded =
    header.vendorId === doc.vendorId
      ? doc.vatIncluded
      : vatOfVendor(header.vendorId) ||
        (vatOfVendor(doc.vendorId)
          ? doc.docType.includes("영수증")
          : doc.vatIncluded);
  const vehicle = vehicles?.find((v) => v.id === header.vehicleId);
  const plateNo = headerDraft ? vehicle?.plateNo : doc.plateNo;
  const vehicleLabel = headerDraft
    ? vehicle && `${vehicle.vehicleType} · ${vehicle.modelYear}년식`
    : doc.vehicleLabel;

  /** 차량에 맞는 부품인지. 차량 목록을 못 받았으면 서버 후보 값(fallback)을 씀 */
  const fits = (partId: number, fallback: boolean | null) =>
    isIn || header.vehicleId == null
      ? null
      : fitSet
        ? fitSet.has(partId)
        : headerChanged
          ? null
          : fallback;

  const setDraft = (itemId: number, patch: Draft) =>
    setDrafts((d) => ({ ...d, [itemId]: { ...d[itemId], ...patch } }));
  /** 코드 고르기·기억 체크. 원래 코드로 되돌리면 기억 체크도 풂 */
  const editDraft = (item: DocumentItem, patch: Draft) =>
    setDrafts((d) => {
      const next = { ...d[item.id], ...patch };
      if (!pickedNew(item, next)) next.remember = false;
      return { ...d, [item.id]: next };
    });
  const clearDraft = (itemId: number) =>
    setDrafts((d) => {
      const next = { ...d };
      delete next[itemId];
      return next;
    });

  /** 초기화: 들어왔을 때(마지막으로 저장한) 값으로 되돌림 */
  const resetAll = () => {
    setDrafts({});
    setHeaderDraft(null);
    setNewLines([]);
  };

  const failed = (e: unknown) => {
    toast(errorMessage(e), "danger");
    if (e instanceof ApiError && e.status === 409) refetch();
  };

  /** 부품종류 바꾸기(저장 전). 고르던 코드는 버림 */
  const changeKind = (item: DocumentItem, kind: KindDraft) => {
    if (kind.name === item.partKind) {
      // 원래 종류로 되돌림
      setDraft(item.id, {
        kind: undefined,
        partId: undefined,
        remember: false,
      });
      return;
    }
    setDraft(item.id, { kind, partId: undefined, remember: false });
  };

  const markNotPart = (item: DocumentItem, notPart: boolean) =>
    setDraft(
      item.id,
      notPart
        ? { notPart, kind: undefined, partId: undefined, remember: false }
        : { notPart },
    );

  /**
   * 고친 것을 차례로 보냄. 매번 돌아온 version을 다음 요청에 씀.
   * 순서: 기본 정보(코드를 다시 찾음) → 줄 삭제 → 줄 고치기 → 줄 추가
   */
  const saveAll = async () => {
    setSaving(true);
    let version = doc.version;
    // 지금 서버에 저장된 줄. 앞 요청에서 수량·단가가 다시 환산될 수 있어 매번 받은 값과 비교함
    let latest = doc;
    let saved = 0;
    let warned: string | null = null;
    try {
      if (headerChanged && headerDraft) {
        const next = await updateHeader.mutateAsync({
          version,
          direction:
            header.direction !== doc.direction ? header.direction : undefined,
          vehicleId:
            !isIn &&
            header.vehicleId != null &&
            header.vehicleId !== doc.vehicleId
              ? header.vehicleId
              : undefined,
          header:
            header.docDate !== doc.docDate ||
            (isIn && header.vendorId !== doc.vendorId)
              ? {
                  docDate: header.docDate,
                  vendorId: isIn ? header.vendorId : doc.vendorId,
                }
              : undefined,
        });
        version = next.version;
        latest = next;
        setHeaderDraft(null);
        saved++;
      }

      for (const item of dirtyItems) {
        const draft = drafts[item.id];
        if (draft.removeReason === undefined) continue;
        const next = await removeItem.mutateAsync({
          itemId: item.id,
          version,
          reason: draft.removeReason,
        });
        version = next.version;
        clearDraft(item.id);
        saved++;
      }

      for (const item of dirtyItems) {
        const draft = drafts[item.id];
        if (draft.removeReason !== undefined) continue;
        const notPart = notPartOf(item, draft);
        if (notPart !== item.notPart) {
          const next = await update.mutateAsync({
            itemId: item.id,
            version,
            notPart,
          });
          version = next.version;
        }
        if (!notPart) {
          const current =
            latest.items.find((i) => i.id === item.id) ?? item;
          const patch: ItemPatch = { itemId: item.id, version };
          if (
            draft.unit !== undefined &&
            draft.unit !== current.unit &&
            current.unitsPerSet != null
          )
            patch.unit = draft.unit;
          // 직접 고친 수량·단가만 보냄. 단위만 골랐으면 서버가 환산한 값을 그대로 둠
          const shown = valuesOf(item, draft);
          const untouched = valuesOf(item, { unit: draft.unit });
          if (
            shown.quantity !== untouched.quantity ||
            (isIn && shown.unitPrice !== untouched.unitPrice)
          ) {
            const unit = patch.unit ?? current.unit;
            const factor = unitFactor({ ...current, unit });
            const typed = convertValues(shown, factorOf(item, draft), factor);
            const kept = convertValues(current, unitFactor(current), factor);
            patch.values = {
              quantity:
                shown.quantity !== untouched.quantity
                  ? typed.quantity
                  : kept.quantity,
              unitPrice:
                isIn && shown.unitPrice !== untouched.unitPrice
                  ? typed.unitPrice
                  : kept.unitPrice,
            };
          }
          if (patch.unit || patch.values) {
            const next = await update.mutateAsync(patch);
            version = next.version;
          }
          if (draft.kind) {
            const next = await update.mutateAsync({
              itemId: item.id,
              version,
              ...(draft.kind.recommended
                ? { recommendedKind: draft.kind.name }
                : { partKindId: draft.kind.partKindId }),
            });
            version = next.version;
          }
          if (
            draft.partId !== undefined &&
            (draft.partId !== item.partId || draft.kind)
          ) {
            const next = await update.mutateAsync({
              itemId: item.id,
              version,
              partId: draft.partId,
              remember: Boolean(draft.remember),
            });
            version = next.version;
          }
        }
        clearDraft(item.id);
        saved++;
      }

      let ids = new Set(doc.items.map((i) => i.id));
      for (const line of newLines) {
        const { key, ...body } = line;
        const next = await addItem.mutateAsync({ ...body, version });
        version = next.version;
        setNewLines((ls) => ls.filter((l) => l.key !== key));
        const added = next.items.find((i) => !ids.has(i.id));
        ids = new Set(next.items.map((i) => i.id));
        if (added?.issue && !warned)
          warned = `${added.lineNo}번 줄은 ‘${added.issue}’ 확인이 남아 있습니다.`;
        saved++;
      }

      toast(
        warned
          ? `${saved}건을 저장했습니다. ${warned}`
          : `${saved}건을 저장했습니다.`,
        warned ? "warning" : "success",
      );
    } catch (e) {
      if (saved > 0) toast(`${saved}건은 저장했습니다.`, "warning");
      failed(e);
    } finally {
      setSaving(false);
      setAsk(null);
    }
  };

  const onSave = () => {
    const partName = (pid: number | undefined) => {
      const p = parts?.find((x) => x.id === pid);
      return p ? `${p.name}(${p.code})` : "고른 코드";
    };
    const notes: string[] = [];
    if (headerChanged) {
      notes.push(
        header.direction !== doc.direction ||
          (isIn
            ? header.vendorId !== doc.vendorId
            : header.vehicleId !== doc.vehicleId)
          ? "기본 정보를 고치고, 바뀐 정보로 줄 코드를 다시 찾습니다."
          : "기본 정보를 고칩니다.",
      );
    }
    for (const i of dirtyItems) {
      const d = drafts[i.id];
      if (d.removeReason !== undefined)
        notes.push(`${i.lineNo}번 줄(${i.rawName})을 삭제합니다.`);
      else if (notPartOf(i, d) !== i.notPart)
        notes.push(
          d.notPart
            ? `${i.lineNo}번 줄(${i.rawName})을 부품 아님으로 표시해 재고와 승인 검사에서 뺍니다.`
            : `${i.lineNo}번 줄(${i.rawName})의 부품 아님을 해제합니다.`,
        );
      if (d.removeReason === undefined && !notPartOf(i, d)) {
        if (d.kind?.recommended)
          notes.push(
            `${i.lineNo}번 줄의 AI 추천 부품종류 ‘${d.kind.name}’을(를) 승인합니다.`,
          );
        if (d.remember && pickedNew(i, d)) {
          // 입고+거래처면 코드까지(거래처 전용), 아니면 부품종류만 공용 별칭으로 남음(서버 규칙)
          const p = parts?.find((x) => x.id === d.partId);
          notes.push(
            isIn && header.vendorId != null
              ? `‘${i.rawName}’ → ${partName(d.partId)}을(를) 이 거래처 전용 별칭으로 등록해 다음 서류부터 자동으로 연결합니다.`
              : `‘${i.rawName}’ → ${p?.kindName ?? "고른 부품종류"}을(를) 별칭으로 등록해 다음 서류부터 이 부품종류로 연결합니다.`,
          );
        }
      }
    }
    if (newLines.length > 0)
      notes.push(`줄 ${newLines.length}개를 추가합니다.`);

    const warnings = collectWarnings();
    if (notes.length === 0 && warnings.length === 0) return saveAll();
    setAsk({
      title: `변경 ${pendingCount}건을 저장할까요?`,
      body: notes,
      warnings,
      label: warnings.length > 0 ? "그래도 저장" : "저장",
      run: saveAll,
    });
  };

  /** 차량에 맞지 않는 코드가 연결된 줄(저장 전 값 반영, 삭제 예정·부품 아님 제외) */
  const unfitLines = () =>
    doc.items.flatMap((i) => {
      const d = drafts[i.id];
      if (d?.removeReason !== undefined || notPartOf(i, d)) return [];
      const pid = d?.kind ? d.partId : (d?.partId ?? i.partId);
      if (pid == null) return [];
      const fallback =
        pid === i.partId
          ? (i.candidates.find((c) => c.partId === pid)?.fitsVehicle ?? null)
          : null;
      if (fits(pid, fallback) !== false) return [];
      const p = parts?.find((x) => x.id === pid);
      return [
        `${i.lineNo}번 줄 ‘${i.rawName}’의 ${p ? `${p.name}(${p.code})` : "연결된 코드"}은(는) 이 차량(${plateNo ?? "선택한 차량"})에 맞지 않는 부품입니다.`,
      ];
    });

  /**
   * 저장 전에 알릴 위험한 변경.
   * - 부품종류가 원래(서류 표기로 연결된) 종류와 달라짐
   * - 출고 차량에 맞지 않는 코드
   * - 별칭 등록이 같은 표기의 기존 별칭을 다른 대상으로 바꿈(서버는 덮어씀)
   */
  const collectWarnings = () => {
    const warnings: string[] = [];
    const partOf = (pid: number | null | undefined) =>
      pid == null ? undefined : parts?.find((x) => x.id === pid);
    const norm = (t: string) => t.replace(/\s+/g, "").toUpperCase();
    // 입고이고 거래처가 있으면 거래처 전용 별칭, 아니면 공용 별칭에 저장됨
    const vendorName =
      isIn && header.vendorId != null
        ? (vendors?.find((v) => v.id === header.vendorId)?.name ?? null)
        : null;
    const aliasWarning = (
      rawName: string,
      kindName: string,
      fixedCode: string | null,
    ) => {
      const found = aliases?.find(
        (a) =>
          norm(a.alias) === norm(rawName) &&
          (a.fixedVendor ?? null) ===
            (vendorName && fixedCode ? vendorName : null),
      );
      if (!found) return;
      if (
        found.partKind === kindName &&
        (found.fixedCode ?? null) === fixedCode
      )
        return;
      const before = found.fixedCode
        ? `${found.partKind} / ${found.fixedCode}`
        : found.partKind;
      const after = fixedCode ? `${kindName} / ${fixedCode}` : kindName;
      warnings.push(
        `기존 별칭 ‘${found.alias}’ → ${before}${found.fixedVendor ? `(${found.fixedVendor} 전용)` : "(공용)"}이(가) ‘${after}’(으)로 바뀝니다. 다음 서류부터 ‘${found.alias}’은(는) 모두 바뀐 대상으로 연결됩니다.`,
      );
    };

    for (const i of dirtyItems) {
      const d = drafts[i.id];
      if (d.removeReason !== undefined || notPartOf(i, d)) continue;
      const picked = pickedNew(i, d) ? partOf(d.partId) : undefined;
      const newKind = d.kind?.name ?? picked?.kindName;
      if (i.partKind && newKind && newKind !== i.partKind)
        warnings.push(
          `${i.lineNo}번 줄 ‘${i.rawName}’의 부품종류가 ‘${i.partKind}’에서 ‘${newKind}’(으)로 바뀝니다. 서류 표기와 맞는지 확인하세요. 승인하면 ‘${newKind}’ 재고가 움직입니다.`,
        );
      if (picked && d.remember)
        aliasWarning(
          i.rawName,
          picked.kindName,
          vendorName ? picked.code : null,
        );
      // AI 추천 승인은 '기억'과 상관없이 공용 별칭을 남김
      if (d.kind?.recommended) {
        const found = aliases?.find(
          (a) => norm(a.alias) === norm(i.rawName) && a.fixedVendor == null,
        );
        if (found && (found.partKind !== d.kind.name || found.fixedCode))
          warnings.push(
            `AI 추천 승인으로 기존 별칭 ‘${found.alias}’ → ${found.partKind}(공용)이(가) ‘${d.kind.name}’(으)로 바뀝니다.`,
          );
      }
    }

    // 고치지 않은 줄도 차량에 맞지 않으면 알림(차량을 바꿨거나 전에 잘못 고른 경우)
    warnings.push(...unfitLines());

    for (const l of newLines) {
      const p = partOf(l.partId);
      if (!p) continue;
      if (fits(p.id, null) === false)
        warnings.push(
          `추가할 줄 ‘${l.rawName}’에 고른 ${p.name}(${p.code})은(는) 이 차량에 맞지 않는 부품입니다.`,
        );
      if (l.remember)
        aliasWarning(l.rawName, p.kindName, vendorName ? p.code : null);
    }
    return warnings;
  };

  const closeRemove = () => {
    setRemoving(null);
    setRemoveReason("");
  };

  /** 줄 삭제(저장 전). 사유만 받아 두고 [저장] 때 지움 */
  const onRemove = () => {
    if (!removingItem) return;
    setDrafts((d) => ({
      ...d,
      [removingItem.id]: { removeReason: removeReason.trim() },
    }));
    closeRemove();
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

  /** 출고는 승인 직전에 지금 재고를 확인해, 음수가 되는 부품이 있으면 경고 창을 한 번 거침 */
  const onApproveClick = async () => {
    if (doc.direction === "OUT") {
      try {
        const found = negativeAfterOut(
          doc.items,
          await latestStocks.mutateAsync(),
        );
        if (found.length > 0) {
          setNegatives(found);
          setDialog("negative");
          return;
        }
      } catch (e) {
        // 재고를 확인하지 못한 채로는 승인하지 않음. 창은 그대로 두어 다시 누를 수 있게 함
        toast(
          `재고를 확인하지 못해 승인하지 않았습니다. ${errorMessage(e)}`,
          "danger",
        );
        return;
      }
    }
    await onApprove();
  };

  const onReread = async () => {
    try {
      await reread.mutateAsync(doc.version);
      setDialog(null);
      setDrafts({});
      setHeaderDraft(null);
      setNewLines([]);
      setExpanded(null);
      toast(
        "AI가 서류를 다시 읽고 있습니다. 끝나면 품목이 새로 바뀝니다.",
        "info",
      );
    } catch (e) {
      setDialog(null);
      failed(e);
    }
  };

  /** 별칭·품번·적용 조건을 고친 뒤 이 문서에 반영. 무엇이 바뀌었는지 줄 수로 알려 줌 */
  const onReresolve = async () => {
    try {
      const next = await reresolve.mutateAsync(doc.version);
      setDialog(null);
      const changed = next.items.filter((item) => {
        const before = doc.items.find((i) => i.id === item.id);
        return (
          before?.partId !== item.partId ||
          before?.partKind !== item.partKind ||
          before?.mappingMethod !== item.mappingMethod
        );
      }).length;
      toast(
        changed > 0
          ? `품목 ${changed}줄의 연결이 바뀌었습니다.`
          : "다시 정했지만 바뀐 품목이 없습니다.",
        changed > 0 ? "success" : "info",
      );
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
      <Back to={listUrl}>
        <Icon name="chevronLeft" size={18} />
        검토 목록
      </Back>

      <Head>
        <div>
          <h1>
            <DirectionLabel direction={doc.direction} /> {doc.docType}
            <DocStatusBadge status={doc.status} />
            {doc.autoForwarded && (
              <Badge tone="notice">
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
          {reviewing && !reading && pendingCount > 0 ? (
            <BlockedHint>
              <Icon name="alertCircle" size={15} />
              저장하지 않은 변경 {pendingCount}건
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
          {reviewing && doc.readStatus === "DONE" && (
            <Button
              disabled={pendingCount > 0}
              title={
                pendingCount > 0
                  ? "저장하지 않은 변경을 먼저 저장하거나 취소하세요."
                  : undefined
              }
              onClick={() => setDialog("reresolve")}
            >
              코드 다시 정하기
            </Button>
          )}
          {reviewing && doc.photoUrl && (
            <Button
              icon="refresh"
              disabled={reading}
              onClick={() => setDialog("reread")}
            >
              {reading ? "판독 중" : "AI 재판독"}
            </Button>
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
              disabled={!doc.canApprove || pendingCount > 0}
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
              ? "고친 내용은 아래 ‘저장’을 눌러야 반영되고 ‘초기화’로 되돌릴 수 있습니다. 줄을 누르면 근거가 펼쳐집니다"
              : "줄을 누르면 판단 근거가 펼쳐집니다. 검토 대기 문서만 고칠 수 있습니다."}
          </p>
        </TableTop>
        <InfoBar aria-label="기본 정보">
          <dl>
            {isIn ? (
              <div>
                <dt>거래처</dt>
                <dd className={header.vendorId ? undefined : "bad"}>
                  {header.vendorId
                    ? headerDraft
                      ? vendorName
                      : doc.vendorName
                    : "거래처 미확인"}
                  {headerChanged && <small>저장 전</small>}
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
                  {headerChanged && <small>저장 전</small>}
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
          {editable && (
            <EditInfoButton
              size="sm"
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
                  const setText = setQuantityText({
                    ...item,
                    ...v,
                    unit: draft?.unit ?? item.unit,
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
                          toggle(item.id);
                        }}
                      >
                        <div className="c-no num muted">{item.lineNo}</div>
                        <div className="c-raw">
                          <Raw>
                            <ItemName name={item.rawName} />
                            {item.rawPartNo && <small>{item.rawPartNo}</small>}
                            {setText && <SetText>{setText}</SetText>}
                          </Raw>
                        </div>
                        <div className="c-part">
                          {notPart ? (
                            <span className="muted">부품 아님</span>
                          ) : lineEditable ? (
                            <PartCell
                              item={item}
                              draft={draft}
                              kinds={kinds ?? []}
                              parts={parts ?? []}
                              fits={fits}
                              disabled={saving}
                              onPick={(partId) => editDraft(item, { partId })}
                              onKind={(partKindId) =>
                                changeKind(item, {
                                  partKindId,
                                  name:
                                    kinds?.find((k) => k.id === partKindId)
                                      ?.name ?? "",
                                })
                              }
                              onRecommend={(name) =>
                                changeKind(item, { name, recommended: true })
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
                                    draft?.unitPrice ?? v.unitPrice ?? ""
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
                          onDraft={(patch) => editDraft(item, patch)}
                          onUnit={(unit) =>
                            setDraft(item.id, chooseUnit(item, draft, unit))
                          }
                          onNotPart={(next) => markNotPart(item, next)}
                          onRemove={() => setRemoving(item.id)}
                          onUndoRemove={() =>
                            setDraft(item.id, { removeReason: undefined })
                          }
                          onCreatePart={(name) =>
                            setCreatingPart({ item, name })
                          }
                        />
                      )}
                    </Line>
                  );
                })}
                {newLines.map((line, idx) => {
                  const p = parts?.find((x) => x.id === line.partId);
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
                            onClick={() =>
                              setNewLines((ls) =>
                                ls.filter((l) => l.key !== line.key),
                              )
                            }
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
            <Foot>
              <div>
                {editable && (
                  <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
                    줄 추가
                  </Button>
                )}
              </div>
              <FootRight>
                {isIn && vatIncluded && (
                  // 영수증·부가세 포함 거래처: 적힌 금액에 부가세가 이미 들어 있어 합계만 보여 줌(PRD A-02, PR #26)
                  <Sum>
                    <span className="total">
                      합계(부가세 포함) <b>{formatWon(supply)}</b>
                    </span>
                  </Sum>
                )}
                {isIn && !vatIncluded && (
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
                  <Actions>
                    <Button
                      disabled={pendingCount === 0 || saving}
                      onClick={resetAll}
                    >
                      초기화
                    </Button>
                    <Button
                      variant="primary"
                      loading={saving}
                      disabled={pendingCount === 0}
                      onClick={onSave}
                    >
                      저장
                    </Button>
                  </Actions>
                )}
              </FootRight>
            </Foot>
          </>
        )}
      </Card>

      {adding && (
        <AddLineDialog
          doc={doc}
          isIn={isIn}
          onAdd={(line) =>
            setNewLines((ls) => [...ls, { ...line, key: Date.now() }])
          }
          onClose={() => setAdding(false)}
        />
      )}
      {creatingPart && (
        <MasterCreateDialog
          type="parts"
          initial={{
            name: creatingPart.name,
            // 바꾼 부품종류 → 지금 부품종류 → AI 1순위 추천 순으로 이름으로 찾음
            partKindId: kinds?.find(
              (k) =>
                k.name ===
                (drafts[creatingPart.item.id]?.kind?.name ??
                  creatingPart.item.partKind ??
                  creatingPart.item.recommendations[0]),
            )?.id,
          }}
          onCreated={(newId) => editDraft(creatingPart.item, { partId: newId })}
          onClose={() => setCreatingPart(null)}
        />
      )}

      {editingHeader && (
        <HeaderDialog
          doc={doc}
          initial={header}
          onApply={setHeaderDraft}
          onClose={() => setEditingHeader(false)}
        />
      )}

      <ConfirmDialog
        open={ask != null}
        title={ask?.title}
        confirmLabel={ask?.label ?? "확인"}
        loading={saving}
        onConfirm={() => ask?.run()}
        onClose={() => setAsk(null)}
      >
        {ask?.warnings && ask.warnings.length > 0 && (
          <Warn role="alert">
            <Icon name="alert" size={15} />
            <span>
              {ask.warnings.map((w) => (
                <span key={w} style={{ display: "block", marginBottom: 4 }}>
                  {w}
                </span>
              ))}
            </span>
          </Warn>
        )}
        {ask && ask.body.length > 0 && (
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {ask.body.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={removingItem != null}
        title={`${removingItem?.lineNo}번 줄을 삭제할까요?`}
        confirmLabel="삭제"
        confirmVariant="danger"
        confirmDisabled={!removeReason.trim()}
        onConfirm={onRemove}
        onClose={closeRemove}
      >
        <p style={{ marginTop: 0 }}>
          ‘{removingItem?.rawName}’ 줄을 삭제 예정으로 표시합니다. 아래 ‘저장’을
          누르면 문서에서 빠지고, 지운 내용과 사유는 수정이력에 남습니다.
          {removingItem &&
            !notPartOf(removingItem, drafts[removingItem.id]) &&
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
        confirmLabel={
          dialog === "approve" && unfitLines().length > 0
            ? "그래도 승인"
            : "승인"
        }
        loading={latestStocks.isPending || approve.isPending}
        onConfirm={onApproveClick}
        // 재고를 확인하는 동안 닫으면 닫은 뒤에 승인될 수 있어 끝날 때까지 닫지 않음
        onClose={() => !latestStocks.isPending && setDialog(null)}
      >
        {dialog === "approve" && unfitLines().length > 0 && (
          <Warn role="alert">
            <Icon name="alert" size={15} />
            <span>
              {unfitLines().map((w) => (
                <span key={w} style={{ display: "block", marginBottom: 4 }}>
                  {w}
                </span>
              ))}
            </span>
          </Warn>
        )}
        {doc.items.filter((i) => !i.notPart).length}개 줄이{" "}
        {isIn ? "입고" : "출고"}로 재고에 반영됩니다. 승인한 문서는 고칠 수
        없고, 잘못 승인했다면 ‘승인 취소’(사유 필수) 후 다시 처리합니다.
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === "negative"}
        title="승인하면 재고가 음수가 됩니다"
        confirmLabel="그래도 승인"
        confirmVariant="danger"
        loading={approve.isPending}
        onConfirm={onApprove}
        onClose={() => setDialog(null)}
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

      <ConfirmDialog
        open={dialog === "reresolve"}
        title="품목의 코드를 다시 정할까요?"
        confirmLabel="다시 정하기"
        loading={reresolve.isPending}
        onConfirm={onReresolve}
        onClose={() => setDialog(null)}
      >
        지금의 별칭·품번·부품 적용 조건으로 품목의 부품종류와 코드를 다시
        정합니다. 사진은 다시 읽지 않습니다. 사람이 직접 고르거나 승인한 줄은
        그대로 두고, 바뀐 줄은 수정이력에 남습니다.
      </ConfirmDialog>

      <ConfirmDialog
        open={dialog === "reread"}
        title="AI로 서류를 다시 읽을까요?"
        confirmLabel="재판독"
        loading={reread.isPending}
        onConfirm={onReread}
        onClose={() => setDialog(null)}
      >
        원본 사진을 AI가 처음부터 다시 읽습니다. 판독이 끝나면 지금 품목과 고친
        내용은 새로 읽은 줄로 바뀌고, 지워진 줄은 수정이력에 남습니다.
        {pendingCount > 0 && (
          <Warn role="alert" style={{ marginTop: 12 }}>
            <Icon name="alert" size={15} />
            <span>저장하지 않은 변경 {pendingCount}건은 버려집니다.</span>
          </Warn>
        )}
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
                    {log.before != null && log.after != null && (
                      <small className="detail">
                        {log.before} → {log.after}
                      </small>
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
