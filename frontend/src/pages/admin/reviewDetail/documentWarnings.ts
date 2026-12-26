import type { DocumentDetail } from "@/types/domain";

/** 차량에 붙는 문서 경고 문구(백엔드 PR #18: 차량번호 끝 4자리만 일치) */
export function plateWarningsOf(doc: DocumentDetail): string[] {
  if (!doc.documentWarnings.includes("PLATE_LAST_DIGITS")) return [];
  const written = doc.rawPlate ? `서류에는 ‘${doc.rawPlate}’로 읽혔어요. ` : "";
  return [
    `차량번호 끝 4자리만 일치: ${written}끝 4자리로 찾은 차량이 맞는지 사진과 확인해 주세요.`,
  ];
}

/** 서류 일자에 붙는 문서 경고 문구(PRD 7장 마-2, 9장 라 연도 보완) */
export function dateWarningsOf(doc: DocumentDetail): string[] {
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
