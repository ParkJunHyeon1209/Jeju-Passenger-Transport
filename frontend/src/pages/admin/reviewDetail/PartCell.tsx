import styled from "@emotion/styled";
import {
  useAliasesQuery,
  usePartNumbersQuery,
  useSynonymsQuery,
} from "@/api/queries";
import { Dropdown, type DropdownOption } from "@/components/ui/Dropdown";
import { ItemName } from "@/components/ui/ItemName";
import { squash, suggestPartKinds } from "@/lib/partKindSearch";
import { includesKeyword } from "@/lib/search";
import { MAPPING_METHOD_LABEL, type DocumentItem } from "@/types/domain";
import { type Draft, type Fits, isDirty, type PartOpt } from "./drafts";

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

/** 목록에서 품명·코드 아래에 작게 보이는 품번 */
const OptionNumbers = styled.small`
  display: block;
  ${({ theme }) => theme.typography.caption}
  font-weight: 400;
  color: ${({ theme }) => theme.colors.textBody};
`;

interface PartCellProps {
  item: DocumentItem;
  draft: Draft | undefined;
  kinds: { id: number; name: string }[];
  parts: PartOpt[];
  fits: Fits;
  disabled: boolean;
  onPick: (partId: number) => void;
  onKind: (partKindId: number) => void;
  onRecommend: (kindName: string) => void;
}

/**
 * 연결된 부품 칸. 펼친 목록 맨 위에서 부품·품번·부품종류를 검색할 수 있음. 후보 코드, AI 추천 부품종류, 부품종류 바꾸기를 한 목록에서 고름.
 * 모두 저장 전 값으로만 바뀌고 [저장]을 눌러야 반영됨. 부품종류를 바꾸면
 * 그 종류의 표준코드를 기준 정보에서 후보로 보여 줌.
 * 서류의 품번과 견줘 고를 수 있게 부품마다 등록된 품번을 함께 보여 줌.
 */
export function PartCell({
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
  const { data: aliases = [] } = useAliasesQuery();
  const { data: synonyms = [] } = useSynonymsQuery();
  const { data: partNumbers } = usePartNumbersQuery();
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

  /** 부품 한 줄. 거래처 전용 품번은 거래처 이름을 붙임 */
  const partOption = (
    id: number,
    part: { name: string; code: string },
    fit: boolean | null,
  ): DropdownOption<string> => {
    const numbers = partNumbers?.filter((n) => n.partId === id);
    return {
      value: `p:${id}`,
      text: [part.name, part.code, ...(numbers ?? []).map((n) => n.partNo)].join(" "),
      label: (
        <>
          {mark(fit)}
          <ItemName name={part.name} /> <code>{part.code}</code>
          {numbers && (
            <OptionNumbers>
              {numbers.length > 0
                ? `품번 ${numbers
                    .map((n) =>
                      n.vendorName ? `${n.partNo} (${n.vendorName})` : n.partNo,
                    )
                    .join(", ")}`
                : "등록된 품번 없음"}
            </OptionNumbers>
          )}
        </>
      ),
    };
  };

  const options: DropdownOption<string>[] = [
    ...candidates.map((c) => partOption(c.partId, c, c.fitsVehicle)),
    // 후보 밖에서 고른 코드(품번 일치·직접 찾기)
    ...(partId != null &&
    current &&
    !candidates.some((c) => c.partId === partId)
      ? [partOption(partId, current, fits(partId, null))]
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

  /** 적은 글이 품명·코드·품번에 든 부품과, 이름·별칭·유사어로 찾은 부품종류 */
  const search = (text: string) => {
    const query = squash(text);
    const found = suggestPartKinds(text, kinds, aliases, synonyms);
    const rank = new Map(found.map((k, i) => [`k:${k.value}`, i]));
    const names = new Set(found.map((k) => k.text));
    return [
      ...options.filter((o) =>
        o.value.startsWith("p:")
          ? includesKeyword(query, squash(o.text ?? ""))
          : o.value.startsWith("r:") && names.has(o.text ?? ""),
      ),
      ...options
        .filter((o) => rank.has(o.value))
        .sort((a, b) => rank.get(a.value)! - rank.get(b.value)!)
        .map((o) => {
          const note = found[rank.get(o.value)!].note;
          return note ? { ...o, label: `${o.label} (별칭 ${note})` } : o;
        }),
    ];
  };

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
      search={search}
      searchPlaceholder="부품·품번·부품종류 검색 (예: 쇼바)"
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
