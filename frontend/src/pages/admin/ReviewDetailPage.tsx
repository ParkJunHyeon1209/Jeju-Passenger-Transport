import styled from "@emotion/styled";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError } from "@/api/client";
import {
  useAddItemMutation,
  useApproveMutation,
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
  IssueCountBadge,
  ReadStatusBadge,
} from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog, Dialog } from "@/components/ui/Dialog";
import { Checkbox, Input, Label, Textarea } from "@/components/ui/Field";
import { Dropdown } from "@/components/ui/Dropdown";
import { Icon } from "@/components/ui/Icon";
import {
  ErrorState,
  errorMessage,
  Loading,
  Spinner,
} from "@/components/ui/States";
import { Table, TableWrap } from "@/components/ui/Table";
import { toast } from "@/components/ui/Toast";
import { formatDateTime, formatNumber, formatWon } from "@/lib/format";
import { supplyTotal, vatOf, withVat } from "@/lib/money";
import {
  MAPPING_METHOD_LABEL,
  POWERTRAIN_LABEL,
  type DocumentDetail,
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

const Layout = styled.div`
  display: grid;
  grid-template-columns: minmax(240px, 320px) minmax(0, 1fr);
  gap: 16px;
  align-items: start;

  ${({ theme }) => theme.breakpoints.tablet} {
    grid-template-columns: 1fr;
  }
`;

const PhotoCard = styled(Card)`
  position: sticky;
  top: 72px;
`;

const Photo = styled.button`
  position: relative;
  display: block;
  width: 100%;
  padding: 0;
  border: none;
  background: #111;
  cursor: zoom-in;

  img {
    display: block;
    width: 100%;
    max-height: 520px;
    object-fit: contain;
  }

  span {
    position: absolute;
    right: 8px;
    bottom: 8px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 8px;
    border-radius: 6px;
    background: rgba(0, 0, 0, 0.65);
    color: #fff;
    font-size: 12px;
  }
`;

const Meta = styled.dl`
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px 16px;
  margin: 0;
  font-size: 14px;

  dt {
    color: ${({ theme }) => theme.colors.textSub};
  }

  dd {
    margin: 0;
    font-weight: 600;
  }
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

const RowActions = styled.div`
  display: flex;
  gap: 4px;
  justify-content: flex-end;
  white-space: nowrap;
`;

const IssueRow = styled.tr<{ $issue: boolean; $muted: boolean }>`
  background: ${({ theme, $issue }) =>
    $issue ? theme.status.danger.bg : "transparent"};
  opacity: ${({ $muted }) => ($muted ? 0.55 : 1)};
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

const Fit = styled.span<{ $ok: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 12px;
  font-weight: 700;
  color: ${({ theme, $ok }) =>
    $ok ? theme.status.success.fg : theme.status.danger.fg};
`;

const Row2 = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
`;

interface EditLineProps {
  doc: DocumentDetail;
  itemId: number;
  onClose: () => void;
}

/**
 * 줄 하나 고치기. 부품종류(AI 추천 승인·직접 선택)는 바로 서버에 반영해 그 종류의 표준코드 후보를 다시 받고,
 * 표준코드·수량·단가·부품 아님은 ‘저장’ 때 한꺼번에 보냄.
 */
function EditLineDialog({ doc, itemId, onClose }: EditLineProps) {
  const item = doc.items.find((i) => i.id === itemId);
  const update = useUpdateItemMutation(doc.id);
  const { data: parts } = usePartsQuery();
  const { data: kinds } = usePartKindsQuery();
  const isIn = doc.direction === "IN";
  const [partId, setPartId] = useState<number | null>(item?.partId ?? null);
  const [search, setSearch] = useState("");
  const [quantity, setQuantity] = useState(item?.quantity?.toString() ?? "");
  const [unitPrice, setUnitPrice] = useState(item?.unitPrice?.toString() ?? "");
  const [notPart, setNotPart] = useState(item?.notPart ?? false);
  const [remember, setRemember] = useState(false);

  const searchResults = useMemo(() => {
    const k = search.trim().toLowerCase();
    if (!k || !parts) return [];
    return parts
      .filter(
        (p) =>
          p.code.toLowerCase().includes(k) || p.name.toLowerCase().includes(k),
      )
      .slice(0, 8);
  }, [parts, search]);

  if (!item) return null;

  const selected =
    parts?.find((p) => p.id === partId) ??
    item.candidates.find((c) => c.partId === partId);

  /** 부품종류를 바로 바꿈(후보가 새로 옴) */
  const changeKind = async (
    patch: Pick<ItemPatch, "recommendedKind" | "partKindId">,
  ) => {
    try {
      await update.mutateAsync({
        itemId: item.id,
        version: doc.version,
        ...patch,
      });
      setPartId(null);
    } catch (e) {
      toast(errorMessage(e), "danger");
    }
  };

  const save = async () => {
    const patch: ItemPatch = { itemId: item.id, version: doc.version };
    if (notPart !== item.notPart) patch.notPart = notPart;
    if (!notPart) {
      if (partId != null && partId !== item.partId) {
        patch.partId = partId;
        patch.remember = remember;
      }
      const q = quantity === "" ? null : Number(quantity);
      const u = !isIn
        ? item.unitPrice
        : unitPrice === ""
          ? null
          : Number(unitPrice);
      if (q !== item.quantity || u !== item.unitPrice)
        patch.values = { quantity: q, unitPrice: u };
    }
    try {
      await update.mutateAsync(patch);
      toast(`${item.lineNo}번 줄을 고쳤습니다.`);
      onClose();
    } catch (e) {
      toast(errorMessage(e), "danger");
    }
  };

  return (
    <Dialog
      open
      wide
      title={`${item.lineNo}번 줄 수정 · ${item.rawName}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button variant="primary" loading={update.isPending} onClick={save}>
            저장
          </Button>
        </>
      }
    >
      <Section>
        <p>
          서류 표기 <b>{item.rawName}</b>
          {item.rawPartNo && ` · 품번 ${item.rawPartNo}`} · 원문은 증빙이라
          고치지 않습니다.
        </p>
        <Checkbox>
          <input
            type="checkbox"
            checked={notPart}
            onChange={(e) => setNotPart(e.target.checked)}
          />
          부품 아님(운반비·공임 등) — 재고와 승인 검사에서 뺍니다
        </Checkbox>
      </Section>

      {!notPart && (
        <>
          <Section>
            <h3>부품종류</h3>
            {item.recommendations.length > 0 && (
              <>
                <p>
                  <Icon name="sparkle" size={14} /> AI 추천 — 누르면 이 종류로
                  정하고 표준코드 후보를 불러옵니다.
                </p>
                <Choices>
                  {item.recommendations.map((rec) => (
                    <Choice
                      key={rec}
                      type="button"
                      $selected={item.partKind === rec}
                      disabled={update.isPending}
                      onClick={() => changeKind({ recommendedKind: rec })}
                    >
                      {rec}
                    </Choice>
                  ))}
                </Choices>
              </>
            )}
            <Dropdown
              value={kinds?.find((k) => k.name === item.partKind)?.id ?? 0}
              onChange={(partKindId) => changeKind({ partKindId })}
              disabled={update.isPending}
              aria-label="부품종류 직접 선택"
              placeholder="부품종류 직접 선택"
              block
              options={(kinds ?? []).map((k) => ({
                value: k.id,
                label: k.name,
              }))}
            />
          </Section>

          {item.candidates.length > 0 && (
            <Section>
              <h3>‘{item.partKind}’ 표준코드 후보</h3>
              {!isIn && (
                <p>
                  차량({doc.plateNo ?? "미확인"})에 맞는 부품은 ✓, 맞지 않는
                  부품은 ✗로 표시합니다.
                </p>
              )}
              <Choices>
                {item.candidates.map((c) => (
                  <Choice
                    key={c.partId}
                    type="button"
                    $selected={partId === c.partId}
                    $bad={c.fitsVehicle === false}
                    onClick={() => setPartId(c.partId)}
                  >
                    {c.fitsVehicle !== null && (
                      <Fit
                        $ok={c.fitsVehicle}
                        aria-label={
                          c.fitsVehicle ? "차량에 맞음" : "차량에 맞지 않음"
                        }
                      >
                        <Icon name={c.fitsVehicle ? "check" : "x"} size={13} />
                      </Fit>
                    )}
                    {c.name} <code>{c.code}</code>
                  </Choice>
                ))}
              </Choices>
            </Section>
          )}

          <Section>
            <h3>표준코드 직접 찾기</h3>
            <Input
              type="search"
              placeholder="품명이나 코드로 검색"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="표준코드 검색"
            />
            {searchResults.length > 0 && (
              <Choices>
                {searchResults.map((p) => (
                  <Choice
                    key={p.id}
                    type="button"
                    $selected={partId === p.id}
                    onClick={() => setPartId(p.id)}
                  >
                    {p.name} <code>{p.code}</code>
                  </Choice>
                ))}
              </Choices>
            )}
            <p>
              선택한 코드:{" "}
              <b>
                {selected
                  ? `${selected.name} (${selected.code})`
                  : (item.partCode ?? "없음")}
              </b>
            </p>
            {partId != null && partId !== item.partId && (
              <Checkbox>
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                ‘{item.rawName}’을(를) 별칭으로 기억 — 다음부터 자동으로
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
        </>
      )}
    </Dialog>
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

const ReadAs = styled.small`
  font-size: 12px;
  font-weight: 400;
  color: ${({ theme }) => theme.colors.textSub};
`;

/** 문서 머리 정보(구분·서류 일자·거래처·차량) 고치기 */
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
          ? "머리 정보를 고쳤습니다. 바뀐 정보로 줄 코드를 다시 찾았습니다."
          : "머리 정보를 고쳤습니다.",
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
      title="머리 정보 수정"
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

export function ReviewDetailPage() {
  const id = Number(useParams().id);
  const { data: doc, isPending, error, refetch } = useDocumentQuery(id);
  const approve = useApproveMutation(id);
  const reject = useRejectMutation(id);
  const unapprove = useUnapproveMutation(id);
  const removeItem = useRemoveItemMutation(id);
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [editingHeader, setEditingHeader] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);
  const [removeReason, setRemoveReason] = useState("");
  const [dialog, setDialog] = useState<"approve" | "cancel" | "photo" | null>(
    null,
  );
  const [reason, setReason] = useState("");

  if (isPending) return <Loading />;
  if (error || !doc) return <ErrorState error={error} onRetry={refetch} />;

  const isIn = doc.direction === "IN";
  // 승인 가능 여부는 서버 판단(canApprove)을 따름
  const lineProblems = doc.items.filter((i) => i.issue).length;
  const blockedText =
    [
      ...doc.documentIssues,
      ...(lineProblems > 0 ? [`확인이 필요한 줄 ${lineProblems}개`] : []),
    ].join(" · ") || "확인이 필요한 항목이 있습니다";
  const confirmed = doc.status === "CONFIRMED";
  const cancelling = confirmed ? unapprove : reject;
  const reviewing = doc.status === "REVIEW_PENDING";
  const reading = doc.readStatus === "WAITING" || doc.readStatus === "READING";
  const supply = supplyTotal(doc.items);
  const removingItem = doc.items.find((i) => i.id === removing);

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
      closeRemove();
    } catch (e) {
      toast(errorMessage(e), "danger");
      if (e instanceof ApiError && e.status === 409) refetch();
    }
  };

  const onApprove = async () => {
    try {
      await approve.mutateAsync(doc.version);
      setDialog(null);
      toast(`${doc.docNo}를 승인했습니다. 재고에 반영됐습니다.`, "success");
    } catch (e) {
      setDialog(null);
      toast(errorMessage(e), "danger");
      if (e instanceof ApiError && e.status === 409) refetch();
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
      toast(errorMessage(e), "danger");
      if (e instanceof ApiError && e.status === 409) refetch();
    }
  };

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
          </h1>
          <p>
            <span className="code">{doc.docNo}</span>· {doc.registeredBy} ·{" "}
            {formatDateTime(doc.registeredAt)} 등록
            {doc.approvedAt &&
              ` · ${doc.approvedBy} ${formatDateTime(doc.approvedAt)} 승인`}
          </p>
        </div>
        <Actions>
          {reviewing && !doc.canApprove && !reading && (
            <BlockedHint>
              <Icon name="alertCircle" size={15} />
              {blockedText} — 해결해야 승인할 수 있습니다
            </BlockedHint>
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
              disabled={!doc.canApprove}
              onClick={() => setDialog("approve")}
            >
              승인
            </Button>
          )}
        </Actions>
      </Head>

      <Layout>
        <PhotoCard>
          <Photo
            type="button"
            onClick={() => setDialog("photo")}
            aria-label="원본 사진 크게 보기"
          >
            {doc.photoUrl && <img src={doc.photoUrl} alt="" />}
            <span>
              <Icon name="zoom" size={14} />
              크게 보기
            </span>
          </Photo>
          <CardBody>
            <Meta>
              <dt>구분</dt>
              <dd>{isIn ? "입고" : "출고"}</dd>
              <dt>{isIn ? "거래처" : "차량번호"}</dt>
              <dd>
                {isIn
                  ? doc.vendorId
                    ? doc.vendorName
                    : "미확인"
                  : doc.vehicleId
                    ? doc.plateNo
                    : "미확인"}
                {!isIn && doc.vehicleLabel && (
                  <small> · {doc.vehicleLabel}</small>
                )}
                {/* 기준 정보에 연결되지 않았으면 서류에서 읽은 글자를 보여 줌 */}
                {(isIn
                  ? !doc.vendorId && doc.rawVendor
                  : !doc.vehicleId && doc.rawPlate) && (
                  <ReadAs>
                    {" "}
                    (서류 표기: {isIn ? doc.rawVendor : doc.rawPlate})
                  </ReadAs>
                )}
              </dd>
              <dt>서류 일자</dt>
              <dd>{doc.docDate ?? "-"}</dd>
              <dt>판독</dt>
              <dd>
                <ReadStatusBadge status={doc.readStatus} />
              </dd>
            </Meta>
            {reviewing && !reading && (
              <Button
                size="sm"
                icon="edit"
                style={{ marginTop: 14, width: "100%" }}
                onClick={() => setEditingHeader(true)}
              >
                정보 수정
              </Button>
            )}
          </CardBody>
        </PhotoCard>

        <Card>
          <CardHeader
            title="문서 품목"
            description={
              reviewing
                ? "빨간 줄은 승인을 막습니다. ‘수정’을 눌러 고쳐 주세요."
                : "검토 대기 문서만 고칠 수 있습니다."
            }
            actions={
              reviewing ? (
                <>
                  <IssueCountBadge count={lineProblems} />
                  {!reading && (
                    <Button
                      size="sm"
                      icon="plus"
                      onClick={() => setAdding(true)}
                    >
                      줄 추가
                    </Button>
                  )}
                </>
              ) : null
            }
          />
          <CardBody>
            {reading ? (
              <ReadingBox role="status">
                <Spinner /> AI가 아직 서류를 읽고 있습니다.
              </ReadingBox>
            ) : (
              <>
                <TableWrap>
                  <Table>
                    <caption className="sr-only">문서 품목</caption>
                    <thead>
                      <tr>
                        <th scope="col" className="num">
                          #
                        </th>
                        <th scope="col">서류 표기</th>
                        <th scope="col">연결된 부품 · 방법</th>
                        <th scope="col" className="num">
                          수량
                        </th>
                        {isIn && (
                          <>
                            <th scope="col" className="num">
                              단가
                            </th>
                            <th scope="col" className="num">
                              공급가액
                            </th>
                          </>
                        )}
                        <th scope="col">확인</th>
                        {reviewing && <th scope="col" />}
                      </tr>
                    </thead>
                    <tbody>
                      {doc.items.map((item) => {
                        const issue = item.issue;
                        return (
                          <IssueRow
                            key={item.id}
                            $issue={Boolean(issue)}
                            $muted={item.notPart}
                          >
                            <td className="num muted">{item.lineNo}</td>
                            <td>
                              <Raw>
                                {item.rawName}
                                {item.rawPartNo && (
                                  <small>{item.rawPartNo}</small>
                                )}
                              </Raw>
                            </td>
                            <td>
                              <Raw>
                                {item.notPart ? (
                                  <span className="muted">부품 아님</span>
                                ) : item.partCode ? (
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
                            </td>
                            <td className="num">
                              {formatNumber(item.quantity)}
                            </td>
                            {isIn && (
                              <>
                                <td className="num">
                                  {formatWon(item.unitPrice)}
                                </td>
                                <td className="num">
                                  {item.quantity != null &&
                                  item.unitPrice != null
                                    ? formatWon(item.quantity * item.unitPrice)
                                    : "-"}
                                </td>
                              </>
                            )}
                            <td>
                              {issue ? (
                                <Badge tone="danger" icon="alertCircle">
                                  {issue}
                                </Badge>
                              ) : item.warnings.length > 0 ? (
                                <Badge tone="warning" icon="alert">
                                  {item.warnings[0]}
                                </Badge>
                              ) : (
                                <Badge tone="success" icon="check">
                                  OK
                                </Badge>
                              )}
                            </td>
                            {reviewing && (
                              <td>
                                <RowActions>
                                  <Button
                                    size="sm"
                                    variant={issue ? "primary" : "ghost"}
                                    onClick={() => setEditing(item.id)}
                                  >
                                    수정
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    aria-label={`${item.lineNo}번 줄 삭제`}
                                    onClick={() => setRemoving(item.id)}
                                  >
                                    삭제
                                  </Button>
                                </RowActions>
                              </td>
                            )}
                          </IssueRow>
                        );
                      })}
                      {doc.items.length === 0 && (
                        <tr>
                          <td
                            colSpan={isIn ? 8 : 6}
                            className="muted"
                            style={{ textAlign: "center", padding: 24 }}
                          >
                            읽힌 줄이 없습니다.{" "}
                            {reviewing &&
                              "‘줄 추가’로 서류의 품목을 직접 넣어 주세요."}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </Table>
                </TableWrap>
                {isIn && (
                  <Sum>
                    <span>
                      공급가액 <b>{formatWon(supply)}</b>
                    </span>
                    <span>
                      부가세(10%) <b>{formatWon(vatOf(supply))}</b>
                    </span>
                    <span className="total">
                      입고 금액(총액) <b>{formatWon(withVat(supply))}</b>
                    </span>
                  </Sum>
                )}
              </>
            )}
          </CardBody>
        </Card>
      </Layout>

      {editing != null && (
        <EditLineDialog
          doc={doc}
          itemId={editing}
          onClose={() => setEditing(null)}
        />
      )}
      {adding && <AddLineDialog doc={doc} onClose={() => setAdding(false)} />}
      {editingHeader && (
        <HeaderDialog doc={doc} onClose={() => setEditingHeader(false)} />
      )}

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
            " 운반비·공임처럼 부품이 아닌 줄이면 삭제 대신 ‘수정 → 부품 아님’을 쓰세요."}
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
