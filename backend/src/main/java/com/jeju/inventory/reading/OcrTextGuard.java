package com.jeju.inventory.reading;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * VLM이 칸을 나눈 결과를 OCR 글자와 맞춰 본다. 글자는 OCR이 읽은 것이 원문이다(2026-12-16 결정).
 * 지시문으로 "OCR 글자를 그대로 쓰라"고 해도 AI가 오타를 고치거나 숫자를 지어낼 수 있어서, 그때를 대비한 안전장치다.
 * AI가 사진을 보고 글자를 고치게 하는 방식은 시험(120장)에서 틀린 칸은 줄었지만, 빈 수량 칸에 숫자를 채우고 서류 오타를
 * 바른 말로 고쳐 써서 쓰지 않기로 했다(2026-12-16 결정: VLM이 글자를 예측해 만들어 내면 안 됨).
 * <ul>
 *   <li>품명·품번·거래처·차량번호: OCR 줄에 그대로 있으면 둔다. 없으면 가장 비슷한 OCR 글자로 되돌린다.
 *       비슷한 것도 없으면 품번·거래처·차량번호는 비우고, 품명(빈칸 불가)은 그대로 둔 채 판독상태를 '일부'로 한다</li>
 *   <li>일자: OCR에 있는 일자와 월·일(적혀 있으면 연도까지)이 같으면 OCR 글자로 둔다. AI가 없는 연도를 붙였으면 OCR 글자로
 *       되돌아간다. 같은 일자가 OCR에 없으면 비우고 '일부'로 한다(비슷한 다른 날짜로 바꾸지 않음)</li>
 *   <li>수량: OCR에 그 숫자가 따로 적혀 있을 때만 믿는다(WrittenQuantity). 적힌 숫자 하나는 한 줄에만 쓴다</li>
 *   <li>단가·금액: OCR 글자에 그 숫자가 없으면 비우고 '일부'로 한다(지어낸 숫자를 장부에 넣지 않게)</li>
 *   <li>품목 줄의 차량번호: OCR 줄에 그대로 있으면 둔다. 없으면 비슷한 글자로 되돌리지 않고 비운다(checkPlate)</li>
 *   <li>단위: OCR 글자에 그 단위가 없으면 비운다(checkUnit). 비면 SET로 관리하는 부품은 "단위 확인 필요"가 된다</li>
 * </ul>
 * 바꾼 것은 모두 changes로 돌려주어 판독 로그(ai_raw)에 남긴다.
 */
public final class OcrTextGuard {

    /** 이보다 덜 비슷하면 "비슷한 OCR 글자 없음"으로 본다(0~1, 1이 같음) */
    static final double MIN_SIMILARITY = 0.5;

    public record Guarded(ReadResult result, List<Map<String, String>> changes) {
    }

    private OcrTextGuard() {
    }

    public static Guarded apply(ReadResult r, List<OcrResult.Line> ocrLines) {
        return apply(r, ocrLines, false);
    }

    /**
     * @param keepGuessedQuantity OCR이 못 읽은 수량을 비우지 않고 AI가 읽은 값에 확인 표시를 붙여 둔다(출고, 2026-12-29).
     *                            QA 결과서의 출고 39줄에서 AI 수량은 36줄이 맞았는데, 모두 비우니 맞던 수량까지 사라졌다.
     *                            표 선에 걸린 숫자는 틀린 적이 있어(1개 → 11개) 그대로 비운다. 입고는 금액이 걸려 있어 쓰지 않는다
     */
    static Guarded apply(ReadResult r, List<OcrResult.Line> ocrLines, boolean keepGuessedQuantity) {
        List<String> texts = ocrLines.stream().map(OcrResult.Line::text).filter(t -> t != null && !t.isBlank())
                .toList();
        String allText = squash(String.join("", texts)).replace(",", "");
        List<String> pieces = pieces(texts);
        List<Map<String, String>> changes = new ArrayList<>();
        boolean partial = false;

        Fixed vendor = fixText("거래처", r.vendor(), texts, pieces, changes);
        Fixed plate = fixText("차량번호", r.plate(), texts, pieces, changes);
        Fixed date = fixDate(r.rawDate(), texts, changes);
        partial |= vendor.lost() || plate.lost() || date.lost();

        List<ReadResult.Line> lines = new ArrayList<>();
        List<Boolean> writtenQuantity = WrittenQuantity.check(r.lines(), ocrLines);
        int no = 1;
        for (ReadResult.Line line : r.lines()) {
            boolean quantityWritten = writtenQuantity.get(no - 1);
            String at = no++ + "줄 ";
            Fixed name = fixText(at + "품명", line.rawName(), texts, pieces, changes);
            String rawName = name.value() == null ? line.rawName() : name.value();
            Fixed partNo = fixText(at + "품번", line.rawPartNo(), texts, pieces, changes);
            boolean guessed = !quantityWritten && keepGuessedQuantity
                    && !WrittenQuantity.onTableLine(line.quantity(), ocrLines);
            // AI는 수량을 못 찾으면 빈칸이나 0을 쓴다. 그때 수량 칸에 /만 읽혔으면 1로 보고 확인 표시를 붙인다(출고, 2026-12-29)
            boolean stroke = keepGuessedQuantity && (line.quantity() == null || line.quantity().signum() == 0)
                    && WrittenQuantity.loneStroke(rawName, ocrLines);
            BigDecimal quantity = stroke ? BigDecimal.ONE : quantityWritten || guessed ? line.quantity() : null;
            if (stroke) {
                changes.add(Map.of("칸", at + "수량", "OCR", "/", "처리", "수량 칸에 /만 있어 1로 보고 확인 표시"));
            }
            if (!quantityWritten) {
                changes.add(Map.of("칸", at + "수량", "AI", line.quantity().stripTrailingZeros().toPlainString(),
                        "처리", guessed ? "OCR에 따로 적힌 수량이 없어 AI 값에 확인 표시" : "OCR에 따로 적힌 수량이 없어 비움"));
            }
            BigDecimal unitPrice = checkNumber(at + "단가", line.unitPrice(), allText, changes);
            // 금액은 단가를 계산하는 데 쓰이므로 수량·단가처럼 OCR에 있는 숫자만 믿는다(2026-12-18)
            BigDecimal amount = checkNumber(at + "금액", line.amount(), allText, changes);
            String rawPlate = checkPlate(at + "차량번호", line.rawPlate(), texts, changes);
            String rawUnit = checkUnit(at + "단위", line.rawUnit(), allText, changes);
            partial |= name.lost() || partNo.lost() || !stroke && !same(quantity, line.quantity())
                    || !same(unitPrice, line.unitPrice()) || !same(amount, line.amount())
                    || !Objects.equals(rawPlate, line.rawPlate());
            // 번호가 적혀 있었다는 사실(newVehicle)은 그대로 둔다: 믿을 수 없는 번호여도 윗줄 차량에 붙이지 않고 새 "차량 미확인" 서류로
            lines.add(new ReadResult.Line(rawName, partNo.value(), quantity, unitPrice, amount, rawPlate,
                    line.newVehicle(), rawUnit, guessed || stroke));
        }

        ReadResult.Outcome outcome = r.outcome();
        if (partial && outcome == ReadResult.Outcome.SUCCESS) {
            outcome = ReadResult.Outcome.PARTIAL;
        }
        String failReason = partial && r.failReason() == null ? "AI가 OCR에 없는 글자를 써서 일부 칸을 비움" : r.failReason();
        return new Guarded(new ReadResult(r.docType(), vendor.value(), plate.value(), date.value(), outcome, failReason,
                lines, r.raw(), r.retakeReason()), changes);
    }

    /** value: 쓸 값, lost: 비슷한 OCR 글자도 없어 믿을 수 없는 값 */
    private record Fixed(String value, boolean lost) {
    }

    private static Fixed fixText(String field, String value, List<String> texts, List<String> pieces,
                                 List<Map<String, String>> changes) {
        if (value == null || value.isBlank()) {
            return new Fixed(value, false);
        }
        String v = squash(value);
        for (String t : texts) {
            if (squash(t).contains(v)) {
                return new Fixed(value, false);
            }
        }
        String best = null;
        double bestScore = 0;
        for (String p : pieces) {
            double s = similarity(v, squash(p));
            if (s > bestScore) {
                bestScore = s;
                best = p;
            }
        }
        if (best != null && bestScore >= MIN_SIMILARITY) {
            changes.add(Map.of("칸", field, "AI", value, "OCR로_되돌림", best));
            return new Fixed(best, false);
        }
        changes.add(Map.of("칸", field, "AI", value, "처리", "OCR에 비슷한 글자 없음"));
        return new Fixed(null, true);
    }

    /**
     * 품목 줄의 차량번호는 OCR 줄에 그 글자가 그대로 있을 때만 믿는다. 비슷한 글자로 되돌리지 않는다(fixText를 쓰지 않음):
     * AI가 "30%"를 "3097"로 고쳐 쓰면 가장 비슷한 OCR 글자 "3099"로 되돌아가 다른 차량의 서류에 부품이 들어가기 때문이다(2026-12-21).
     * 번호 앞뒤에 숫자가 이어지면 다른 숫자다("모터 103899" 안의 99는 99호 차가 아니다). 없으면 null이고 changes에 남긴다.
     */
    private static String checkPlate(String field, String value, List<String> texts,
                                     List<Map<String, String>> changes) {
        if (value == null) {
            return null;
        }
        String v = squash(value);
        for (String t : texts) {
            if (containsAlone(t, v)) {
                return value;
            }
        }
        changes.add(Map.of("칸", field, "AI", value, "처리", "OCR에 없는 번호라 차량 미확인"));
        return null;
    }

    /**
     * text 안에 v가 있고, 그 앞뒤가 숫자로 이어지지 않는 자리가 한 군데라도 있는지. v 안의 띄어쓰기는 무시한다("79아 3114").
     * 앞뒤는 띄어쓰기를 지우지 않은 원래 글자로 본다: 지우고 보면 날짜와 한 줄에 적힌 "26.11.03 3186"이 "26.11.033186"이 되어
     * 맞는 번호를 버리고 품목마다 차량 미확인 서류가 생겼다(2026-12-28 staging).
     */
    private static boolean containsAlone(String text, String v) {
        if (v.isEmpty()) {
            return false;
        }
        String spaced = v.chars().mapToObj(c -> Pattern.quote(String.valueOf((char) c)))
                .collect(Collectors.joining("\\s*"));
        String before = Character.isDigit(v.charAt(0)) ? "(?<!\\d)" : "";
        String after = Character.isDigit(v.charAt(v.length() - 1)) ? "(?!\\d)" : "";
        return Pattern.compile(before + spaced + after).matcher(text).find();
    }

    /** 줄을 이어서 찾는다: 인쇄 양식은 "2026년", "12월", "3일"이 따로 읽히기도 한다. */
    private static Fixed fixDate(String value, List<String> texts, List<Map<String, String>> changes) {
        if (value == null || value.isBlank()) {
            return new Fixed(value, false);
        }
        WrittenDate ai = WrittenDate.parse(value);
        WrittenDate found = null;
        if (ai != null) {
            for (WrittenDate d : WrittenDate.findAll(String.join(" ", texts))) {
                // 연도까지 적힌 글자가 있으면 그쪽을 쓴다(AI가 적힌 연도를 빠뜨린 경우)
                if (d.matches(ai) && (found == null || found.year() == null && d.year() != null)) {
                    found = d;
                }
            }
        }
        if (found == null) {
            changes.add(Map.of("칸", "일자", "AI", value, "처리", "OCR에 없는 일자라 비움"));
            return new Fixed(null, true);
        }
        if (!squash(found.text()).equals(squash(value))) {
            changes.add(Map.of("칸", "일자", "AI", value, "OCR로_되돌림", found.text()));
        }
        return new Fixed(found.text(), false);
    }

    private static BigDecimal checkNumber(String field, BigDecimal value, String allText,
                                          List<Map<String, String>> changes) {
        if (value == null) {
            return null;
        }
        String n = value.stripTrailingZeros().toPlainString();
        if (allText.contains(n)) {
            return value;
        }
        changes.add(Map.of("칸", field, "AI", n, "처리", "OCR에 없는 숫자라 비움"));
        return null;
    }

    /**
     * 단위는 OCR 글자에 있을 때만 믿는다. AI가 지어낸 "SET"를 믿으면 수량이 SET당 개수만큼 곱해지기 때문이다(DB v4.2).
     * 비워도 판독상태를 '일부'로 바꾸지 않는다: 단위는 SET로 관리하는 부품에서만 쓰고, 그때는 "단위 확인 필요"로 관리팀이 고른다
     */
    private static String checkUnit(String field, String value, String allText, List<Map<String, String>> changes) {
        if (value == null) {
            return null;
        }
        if (allText.toLowerCase(Locale.ROOT).contains(squash(value).toLowerCase(Locale.ROOT))) {
            return value;
        }
        changes.add(Map.of("칸", field, "AI", value, "처리", "OCR에 없는 단위라 비움"));
        return null;
    }

    /** 비교할 OCR 조각: 줄 전체와 줄을 띄어쓰기로 나눈 낱말(한 줄에 품번·품명이 붙어 읽힌 경우) */
    private static List<String> pieces(List<String> texts) {
        List<String> out = new ArrayList<>();
        for (String t : texts) {
            out.add(t.trim());
            String[] words = t.trim().split("\\s+");
            if (words.length > 1) {
                for (String w : words) {
                    out.add(w);
                }
            }
        }
        return out;
    }

    private static boolean same(BigDecimal a, BigDecimal b) {
        return a == null ? b == null : b != null && a.compareTo(b) == 0;
    }

    /** 띄어쓰기를 무시하고 비교한다(OCR은 "02휠너트", AI는 "휠 너트"처럼 띄어쓰기가 다를 수 있다) */
    static String squash(String s) {
        return s.replaceAll("\\s+", "");
    }

    /** 1 - (편집 거리 / 긴 쪽 길이). 같으면 1, 전혀 다르면 0 */
    static double similarity(String a, String b) {
        int max = Math.max(a.length(), b.length());
        return max == 0 ? 1 : 1 - (double) editDistance(a, b) / max;
    }

    private static int editDistance(String a, String b) {
        int[] prev = new int[b.length() + 1];
        int[] cur = new int[b.length() + 1];
        for (int j = 0; j <= b.length(); j++) {
            prev[j] = j;
        }
        for (int i = 1; i <= a.length(); i++) {
            cur[0] = i;
            for (int j = 1; j <= b.length(); j++) {
                int cost = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                cur[j] = Math.min(Math.min(cur[j - 1] + 1, prev[j] + 1), prev[j - 1] + cost);
            }
            int[] t = prev;
            prev = cur;
            cur = t;
        }
        return prev[b.length()];
    }
}
