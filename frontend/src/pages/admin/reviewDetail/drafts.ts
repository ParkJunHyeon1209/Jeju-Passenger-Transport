import { convertValues, lineAmount, unitFactor, type UnitKind } from "@/lib/units";
import type { DocumentDetail, DocumentItem } from "@/types/domain";

/** 부품종류 바꾸기(저장 전). AI 추천 승인이면 recommended */
export interface KindDraft {
  name: string;
  partKindId?: number;
  recommended?: boolean;
}

/** 저장 전 고친 값. 줄 id별. 모두 [저장]을 눌러야 서버에 감 */
export interface Draft {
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

export type Drafts = Record<number, Draft>;

/** 기본 정보 고친 값(저장 전) */
export interface HeaderDraft {
  direction: DocumentDetail["direction"];
  docDate: string | null;
  vendorId: number | null;
  vehicleId: number | null;
}

/** 추가 예정 줄(저장 전) */
export interface NewLine {
  key: number;
  rawName: string;
  rawPartNo: string | null;
  quantity: number | null;
  unitPrice: number | null;
  partId: number | null;
  remember: boolean;
}

export type PartOpt = { id: number; code: string; name: string; kindName: string };

/** 출고 차량에 맞는 부품인지(입고·차량 없음·불러오는 중이면 null) */
export type Fits = (partId: number, fallback: boolean | null) => boolean | null;

/** 저장된 값과 다른 코드를 새로 골랐는지(기억 체크를 쓸 수 있는지) */
export const pickedNew = (item: DocumentItem, draft: Draft | undefined) =>
  draft?.partId !== undefined &&
  (draft.partId !== item.partId || draft.kind !== undefined);

/** 저장 전 부품 아님 여부 */
export const notPartOf = (item: DocumentItem, draft: Draft | undefined) =>
  draft?.notPart ?? item.notPart;

const toNum = (v: string) => (v.trim() === "" ? null : Number(v));

/** 고른 단위를 반영한, 지금 수량·단가에 곱해진 개수 */
export const factorOf = (item: DocumentItem, draft: Draft | undefined) =>
  unitFactor({
    unit: draft?.unit ?? item.unit,
    unitsPerSet: item.unitsPerSet,
  });

/** 고친 값을 반영한 수량·단가 */
export function valuesOf(item: DocumentItem, draft: Draft | undefined) {
  const base = convertValues(item, unitFactor(item), factorOf(item, draft));
  return {
    quantity:
      draft?.quantity !== undefined ? toNum(draft.quantity) : base.quantity,
    unitPrice:
      draft?.unitPrice !== undefined ? toNum(draft.unitPrice) : base.unitPrice,
  };
}

/** 고친 값을 반영한 줄 금액. 수량·단가를 고치지 않았으면 서버가 준 금액 그대로 */
export function amountOf(item: DocumentItem, draft: Draft | undefined) {
  const v = valuesOf(item, draft);
  return v.quantity === item.quantity && v.unitPrice === item.unitPrice
    ? item.amount
    : lineAmount(v, factorOf(item, draft));
}

/** 단위 고르기(저장 전). 직접 고친 수량·단가도 같은 비율로 바꿈 */
export function chooseUnit(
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
export function isDirty(item: DocumentItem, draft: Draft | undefined) {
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
