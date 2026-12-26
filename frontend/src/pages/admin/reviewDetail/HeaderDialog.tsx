import styled from "@emotion/styled";
import { useMemo, useState } from "react";
import { useVehiclesQuery, useVendorsQuery } from "@/api/queries";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input, Label } from "@/components/ui/Field";
import { Dropdown } from "@/components/ui/Dropdown";
import { Icon } from "@/components/ui/Icon";
import { MasterCreateDialog } from "@/components/domain/MasterEditDialog";
import { POWERTRAIN_LABEL, type DocumentDetail } from "@/types/domain";
import type { HeaderDraft } from "./drafts";
import { Choice, Choices, Row2, Section, SectionHead, Warn } from "./styles";

const DialogNote = styled.p`
  margin-top: 0;
  ${({ theme }) => theme.typography.bodySub}
`;

/** 문서 기본 정보(구분·서류 일자·거래처·차량) 고치기. [적용]은 저장 전 값으로만 바꿈 */
export function HeaderDialog({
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
