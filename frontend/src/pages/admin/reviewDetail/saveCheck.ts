import type { Alias, DocumentDetail, DocumentItem } from "@/types/domain";
import {
  type Drafts,
  type Fits,
  type HeaderDraft,
  type NewLine,
  notPartOf,
  type PartOpt,
  pickedNew,
} from "./drafts";

/** 확인 문구를 만드는 데 필요한 지금 값(저장 전 값 포함) */
export interface SaveCheck {
  doc: DocumentDetail;
  drafts: Drafts;
  dirtyItems: DocumentItem[];
  newLines: NewLine[];
  header: HeaderDraft;
  headerChanged: boolean;
  plateNo: string | null | undefined;
  fits: Fits;
  parts: PartOpt[] | undefined;
  vendors: { id: number; name: string }[] | undefined;
  aliases: Alias[] | undefined;
}

/** 저장하면 무엇이 바뀌는지. [저장] 확인 창에 한 줄씩 보여 줌 */
export function saveNotes({
  doc,
  drafts,
  dirtyItems,
  newLines,
  header,
  headerChanged,
  parts,
}: SaveCheck) {
  const isIn = header.direction === "IN";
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
  return notes;
}

/** 차량에 맞지 않는 코드가 연결된 줄(저장 전 값 반영, 삭제 예정·부품 아님 제외) */
export const unfitLines = ({ doc, drafts, parts, fits, plateNo }: SaveCheck) =>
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
export function saveWarnings(check: SaveCheck) {
  const { drafts, dirtyItems, newLines, header, parts, vendors, aliases, fits } =
    check;
  const isIn = header.direction === "IN";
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
  warnings.push(...unfitLines(check));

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
}
