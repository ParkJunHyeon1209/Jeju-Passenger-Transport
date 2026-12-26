import { useMemo, useState } from "react";
import { usePartKindsQuery, usePartsQuery } from "@/api/queries";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Checkbox, CheckInput, Input, Label } from "@/components/ui/Field";
import { Dropdown } from "@/components/ui/Dropdown";
import { ItemName } from "@/components/ui/ItemName";
import { MasterCreateDialog } from "@/components/domain/MasterEditDialog";
import type { DocumentDetail } from "@/types/domain";
import type { NewLine } from "./drafts";
import { Choice, Choices, Row2, Section, SectionHead } from "./styles";

/**
 * 줄 추가. 서류에는 있는데 AI가 빠뜨린 줄(판독 실패 문서 포함)을 직접 넣음.
 * 표준코드도 이 창에서 고름. 고르지 않으면 서버가 별칭·품번으로 찾은 결과를 그대로 씀.
 */
export function AddLineDialog({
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
