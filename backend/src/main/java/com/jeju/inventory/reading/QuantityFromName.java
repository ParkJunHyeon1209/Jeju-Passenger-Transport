package com.jeju.inventory.reading;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 정비일지·메모에서 품명에 붙은 수량과 "교환"을 나눈다(2026-12-28 staging: 화이트보드 "톱니벨트B79 1개 교환").
 * 지시문에 줄 끝의 숫자를 수량 칸에 쓰라고 했지만, 수량 뒤에 "교환"이나 위와 같다는 표시(〃)가 있으면 AI가 줄을 통째로 품명에 넣는다.
 * 그러면 품명이 별칭과 달라 부품이 연결되지 않고 수량도 빈다. OCR이 읽은 한 줄 안에서 칸만 나누고 글자는 만들지 않는다.
 * <ul>
 *   <li>품명 끝의 "교환"·"교체"와 〃 표시를 뺀다</li>
 *   <li>그 앞의 "1개"·"8L"·"x1"을 수량(과 단위)으로 옮긴다. AI가 이미 다른 수량을 적었으면 건드리지 않는다</li>
 *   <li>수량 1을 세로로 그은 획이 품명 끝에 /로 붙었으면 뗀다("LED헤드램프(조수석)/", 2026-12-29 staging). 수량이 1일 때만</li>
 *   <li>단위도 x도 없는 숫자(에어샵 고무 661)는 규격일 수 있어 그대로 둔다</li>
 *   <li>수량이 적혀 있지 않으면 1로 채우지 않고 비워 둔다(수량 누락으로 관리팀이 넣음)</li>
 * </ul>
 * 나눈 줄은 changes로 돌려주어 판독 로그(ai_raw)에 남긴다.
 */
public final class QuantityFromName {

    /** 띄어 쓴 〃 표시. 구글은 〃를 따옴표로 읽는다 */
    private static final Pattern DITTO = Pattern.compile("\\s+[\"“”″〃]+$");
    private static final Pattern WORK = Pattern.compile("\\s*(?:교환|교체)$");
    private static final Pattern STROKE = Pattern.compile("(.*[\\s가-힣)])/");
    /** 앞이 띄어쓰기·한글·괄호일 때만 수량으로 본다. "B791개"처럼 붙은 숫자는 어디부터 수량인지 알 수 없다 */
    private static final Pattern QUANTITY = Pattern.compile("(.*?[\\s가-힣)])(?:"
            + "[xX×]\\s*(\\d+(?:\\.\\d+)?)|(\\d+(?:\\.\\d+)?)(?=\\s*[^\\s\\d]))"
            + "\\s*(개|EA|통|드럼|L|리터|ㄴ|KG|SET|세트|BOX|박스)?", Pattern.CASE_INSENSITIVE);

    public record Split(ReadResult result, List<Map<String, String>> changes) {
    }

    private QuantityFromName() {
    }

    public static Split apply(ReadResult r, List<OcrResult.Line> ocrLines) {
        List<String> texts = ocrLines.stream().map(OcrResult.Line::text).filter(t -> t != null)
                .map(OcrTextGuard::squash).toList();
        List<Map<String, String>> changes = new ArrayList<>();
        List<ReadResult.Line> lines = new ArrayList<>();
        int no = 1;
        for (ReadResult.Line line : r.lines()) {
            // OCR에 없는 품명은 AI가 쓴 글자라, 거기서 숫자를 꺼내지 않는다
            boolean written = line.rawName() != null
                    && texts.stream().anyMatch(t -> t.contains(OcrTextGuard.squash(line.rawName())));
            ReadResult.Line split = written ? split(line) : line;
            if (split != line) {
                changes.add(Map.of("칸", no + "줄 품명", "AI", line.rawName(), "나눔", split.rawName()
                        + (split.quantity() == null ? "" : " / 수량 " + split.quantity().toPlainString())));
            }
            lines.add(split);
            no++;
        }
        return new Split(new ReadResult(r.docType(), r.vendor(), r.plate(), r.rawDate(), r.outcome(), r.failReason(),
                lines, r.raw(), r.retakeReason()), changes);
    }

    private static ReadResult.Line split(ReadResult.Line line) {
        String name = WORK.matcher(DITTO.matcher(line.rawName().strip()).replaceFirst("")).replaceFirst("").strip();
        if (name.isEmpty()) {
            return line;
        }
        BigDecimal quantity = line.quantity();
        String unit = line.rawUnit();
        boolean guessed = line.quantityGuessed();
        Matcher stroke = STROKE.matcher(name);
        if (stroke.matches() && !stroke.group(1).isBlank() && quantity != null
                && quantity.compareTo(BigDecimal.ONE) == 0) {
            name = stroke.group(1).strip();
        }
        Matcher m = QUANTITY.matcher(name);
        if (m.matches() && !m.group(1).isBlank()) {
            BigDecimal found = new BigDecimal(m.group(2) != null ? m.group(2) : m.group(3));
            // AI는 수량을 못 찾으면 빈칸 대신 0을 쓰기도 한다(2026-12-28 staging)
            if (quantity == null || quantity.signum() == 0 || quantity.compareTo(found) == 0) {
                name = m.group(1).strip();
                quantity = found;
                guessed = false;
                unit = unit == null ? m.group(4) : unit;
            }
        }
        return name.equals(line.rawName()) ? line : new ReadResult.Line(name, line.rawPartNo(), quantity,
                line.unitPrice(), line.amount(), line.rawPlate(), line.newVehicle(), unit, guessed);
    }
}
