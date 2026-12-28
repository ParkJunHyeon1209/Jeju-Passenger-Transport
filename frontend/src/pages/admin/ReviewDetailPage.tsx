import styled from "@emotion/styled";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError } from "@/api/client";
import {
  useAddItemMutation,
  useAliasesQuery,
  useApproveMutation,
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
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog, Dialog } from "@/components/ui/Dialog";
import { Label, Textarea } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { MasterCreateDialog } from "@/components/domain/MasterEditDialog";
import { ErrorState, errorMessage, Loading, Spinner } from "@/components/ui/States";
import { toast } from "@/components/ui/Toast";
import { formatDateTime } from "@/lib/format";
import { negativeAfterOut, type NegativeStock } from "@/lib/stock";
import { usePageTab } from "@/hooks/usePageTab";
import { usePageTabsStore } from "@/stores/usePageTabsStore";
import { amountTotal } from "@/lib/money";
import { convertValues, lineAmount, unitFactor } from "@/lib/units";
import type { DocumentItem } from "@/types/domain";
import { AddLineDialog } from "./reviewDetail/AddLineDialog";
import { AuditDialog } from "./reviewDetail/AuditDialog";
import { DocumentInfo } from "./reviewDetail/DocumentInfo";
import { DocumentLines } from "./reviewDetail/DocumentLines";
import { HeaderDialog } from "./reviewDetail/HeaderDialog";
import { NegativeStockDialog } from "./reviewDetail/NegativeStockDialog";
import { PhotoPanel, RotatedPhoto } from "./reviewDetail/PhotoPanel";
import { Totals } from "./reviewDetail/Totals";
import {
  amountOf,
  type Draft,
  type Drafts,
  factorOf,
  unitPicked,
  type HeaderDraft,
  isDirty,
  type KindDraft,
  type NewLine,
  notPartOf,
  pickedNew,
  valuesOf,
  withContainers,
} from "./reviewDetail/drafts";
import {
  type SaveCheck,
  saveNotes,
  saveWarnings,
  unfitLines,
} from "./reviewDetail/saveCheck";
import { Warn } from "./reviewDetail/styles";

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

const ReadingBox = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 24px;
  color: ${({ theme }) => theme.colors.textBody};
`;

/** 왼쪽 원본 사진, 오른쪽 문서 내용. 창 폭이 아니라 본문 폭으로 정해야 메뉴를 펼쳤을 때도 칸이 좁아지지 않음 */
const Body = styled.div`
  container: review / inline-size;
`;

const Columns = styled.div<{ $photo: boolean }>`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: 16px;

  @container review (min-width: 800px) {
    ${({ $photo }) => $photo && "grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);"}

    /* 줄이 많아 아래로 내려가도 사진을 보며 맞춰 볼 수 있게 붙여 둠 */
    > .photo {
      --photo-height: min(640px, calc(100dvh - ${({ theme }) => theme.layout.pageTabsHeight} - 32px));
      position: sticky;
      top: calc(${({ theme }) => theme.layout.pageTabsHeight} + 16px);
    }
  }
`;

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
  const { data, isPending, error, refetch } = useDocumentQuery(id);
  const { data: parts } = usePartsQuery();
  const doc = data && withContainers(data, parts);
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
  // 크게 보기 창에 이어 줄 사진 각도
  const [photoRotate, setPhotoRotate] = useState(0);
  // 승인하면 재고가 음수가 되는 부품(경고 창에 보여 줌)
  const [negatives, setNegatives] = useState<NegativeStock[]>([]);
  const [reason, setReason] = useState("");
  // 부품 아님·별칭 등록·AI 추천 승인은 [저장] 때 확인 창을 거침(시안 결정 12/14)
  const [ask, setAsk] = useState<Ask | null>(null);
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

  /** 저장·승인 전에 보여 줄 문구를 만드는 데 쓰는 지금 값 */
  const check: SaveCheck = {
    doc,
    drafts,
    dirtyItems,
    newLines,
    header,
    headerChanged,
    plateNo,
    fits,
    parts,
    vendors,
    aliases,
  };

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
            unitPicked(current, draft) &&
            current.unitChoices.includes(draft.unit)
          )
            patch.unit = draft.unit;
          // 직접 고친 수량·단가만 보냄. 단위만 골랐으면 서버가 환산한 값을 그대로 둠
          const shown = valuesOf(item, draft);
          const untouched = valuesOf(item, { unit: draft.unit });
          if (
            shown.quantity !== untouched.quantity ||
            (isIn && shown.unitPrice !== untouched.unitPrice)
          ) {
            const factor = patch.unit
              ? factorOf(item, draft)
              : unitFactor(current);
            const { stockUnit } = current;
            const typed = convertValues(
              shown,
              factorOf(item, draft),
              factor,
              stockUnit,
            );
            const kept = convertValues(
              current,
              unitFactor(current),
              factor,
              stockUnit,
            );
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
    const notes = saveNotes(check);
    const warnings = saveWarnings(check);
    if (notes.length === 0 && warnings.length === 0) return saveAll();
    setAsk({
      title: `변경 ${pendingCount}건을 저장할까요?`,
      body: notes,
      warnings,
      label: warnings.length > 0 ? "그래도 저장" : "저장",
      run: saveAll,
    });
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

      <Body>
        <Columns $photo={Boolean(doc.photoUrl)}>
          {doc.photoUrl && (
            <div className="photo">
              <PhotoPanel
                url={doc.photoUrl}
                alt={`${doc.docType} 원본 사진`}
                onOpen={(rotate) => {
                  setPhotoRotate(rotate);
                  setDialog("photo");
                }}
              />
            </div>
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
            <DocumentInfo
              doc={doc}
              header={header}
              changed={headerChanged}
              vendorName={headerDraft ? vendorName : doc.vendorName}
              plateNo={plateNo}
              vehicleLabel={vehicleLabel}
              onEdit={editable ? () => setEditingHeader(true) : undefined}
            />
            {reading ? (
              <ReadingBox role="status">
                <Spinner /> AI가 아직 서류를 읽고 있습니다.
              </ReadingBox>
            ) : (
              <>
                <DocumentLines
                  doc={doc}
                  isIn={isIn}
                  editable={editable}
                  saving={saving}
                  drafts={drafts}
                  newLines={newLines}
                  kinds={kinds ?? []}
                  parts={parts ?? []}
                  fits={fits}
                  expanded={expanded}
                  onToggle={toggle}
                  onDraft={setDraft}
                  onEditDraft={editDraft}
                  onKind={changeKind}
                  onNotPart={markNotPart}
                  onRemove={setRemoving}
                  onRemoveNew={(key) =>
                    setNewLines((ls) => ls.filter((l) => l.key !== key))
                  }
                  onCreatePart={(item, name) => setCreatingPart({ item, name })}
                />
                <Foot>
                  <div>
                    {editable && (
                      <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
                        줄 추가
                      </Button>
                    )}
                  </div>
                  <FootRight>
                    {isIn && <Totals supply={supply} vatIncluded={vatIncluded} />}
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
        </Columns>
      </Body>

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
          dialog === "approve" && unfitLines(check).length > 0
            ? "그래도 승인"
            : "승인"
        }
        loading={latestStocks.isPending || approve.isPending}
        onConfirm={onApproveClick}
        // 재고를 확인하는 동안 닫으면 닫은 뒤에 승인될 수 있어 끝날 때까지 닫지 않음
        onClose={() => !latestStocks.isPending && setDialog(null)}
      >
        {dialog === "approve" && unfitLines(check).length > 0 && (
          <Warn role="alert">
            <Icon name="alert" size={15} />
            <span>
              {unfitLines(check).map((w) => (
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

      <NegativeStockDialog
        open={dialog === "negative"}
        negatives={negatives}
        loading={approve.isPending}
        onConfirm={onApprove}
        onClose={() => setDialog(null)}
      />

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

      <AuditDialog
        doc={doc}
        open={dialog === "audit"}
        onClose={() => setDialog(null)}
      />

      <Dialog
        open={dialog === "photo"}
        title={`${doc.docNo} 원본 사진`}
        onClose={() => setDialog(null)}
        wide
      >
        {doc.photoUrl && (
          <RotatedPhoto
            url={doc.photoUrl}
            alt={`${doc.docType} 원본 사진`}
            rotate={photoRotate}
          />
        )}
      </Dialog>
    </>
  );
}
