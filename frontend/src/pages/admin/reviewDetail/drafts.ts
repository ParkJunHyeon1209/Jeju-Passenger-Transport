import { convertValues, lineAmount, unitFactor, type UnitKind } from "@/lib/units";
import type { DocumentDetail, DocumentItem, Part } from "@/types/domain";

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

/** 오일류 줄에 부품의 용기당 용량과 사 오는 단위를 채움(서류 응답에는 없음) */
export const withContainers = (
  doc: DocumentDetail,
  parts: Part[] | undefined,
): DocumentDetail => ({
  ...doc,
  items: doc.items.map((item) => {
    if (!item.stockUnit) return item;
    const part = parts?.find((p) => p.id === item.partId);
    return {
      ...item,
      // 이미 통으로 환산한 줄은 그때 쓴 용량을 그대로 씀
      containerCapacity:
        item.unitFactor !== 1 ? item.unitFactor : part?.containerCapacity,
      containerUnit: part?.containerUnit,
    };
  }),
});

/** 단위를 골라야 승인할 수 있는 줄 */
const needsUnit = (item: DocumentItem) =>
  item.checkCodes.includes("UNIT_CHECK_REQUIRED");

/** 이 단위를 고르면 적힌 수량에 곱할 수 */
const factorOfUnit = (item: DocumentItem, unit: UnitKind) =>
  unit === "SET"
    ? (item.unitsPerSet ?? 1)
    : unit === "CONTAINER"
      ? (item.containerCapacity ?? 1)
      : 1;

/** 고른 단위를 반영한, 지금 수량·단가에 곱해진 수 */
export const factorOf = (item: DocumentItem, draft: Draft | undefined) =>
  draft?.unit ? factorOfUnit(item, draft.unit) : unitFactor(item);

/** 단위를 새로 골랐는지. "1통"을 통으로 정하면 단위는 같아도 막힌 것이 풀리므로 저장해야 함 */
export const unitPicked = (item: DocumentItem, draft: Draft | undefined) =>
  draft?.unit !== undefined && (draft.unit !== item.unit || needsUnit(item));

/** 고친 값을 반영한 단위. 화면에 눌린 단위와 "1 드럼 = 200L" 표시에 씀 */
export function unitsOf(item: DocumentItem, draft: Draft | undefined) {
  if (draft?.unit) return { unit: draft.unit, unitFactor: factorOf(item, draft) };
  if (item.stockUnit && (needsUnit(item) || item.unit === null)) {
    // 단위를 모르던 오일류의 수량을 직접 고치면 서버가 L·KG로 정함
    if (
      draft?.quantity !== undefined &&
      toNum(draft.quantity) !== item.quantity
    )
      return { unit: item.stockUnit, unitFactor: 1 };
    if (needsUnit(item)) return { unit: null, unitFactor: item.unitFactor };
    // 단위가 안 적힌 입고 줄은 서버가 부품의 사 오는 단위로 봄
    return {
      unit: item.unitFactor === 1 ? item.stockUnit : ("CONTAINER" as const),
      unitFactor: item.unitFactor,
    };
  }
  return { unit: item.unit, unitFactor: item.unitFactor };
}

/** 고친 값을 반영한 수량·단가 */
export function valuesOf(item: DocumentItem, draft: Draft | undefined) {
  const base = convertValues(
    item,
    unitFactor(item),
    factorOf(item, draft),
    item.stockUnit,
  );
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
    factorOfUnit(item, unit),
    item.stockUnit,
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
    unitPicked(item, draft) ||
    v.quantity !== item.quantity ||
    v.unitPrice !== item.unitPrice
  );
}
