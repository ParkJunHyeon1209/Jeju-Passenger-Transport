package com.jeju.inventory.reading;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * AI가 적은 수량이 OCR이 읽은 글자에 있는지 본다.
 * 2026-12-28 staging 정비일지 10/16: 구글이 "제네레다 벨트"의 수량을 못 읽었는데 AI가 1을 채웠고, 일자 10/16의 1 때문에 통과했다.
 * 그래서 서류 어딘가에 그 숫자가 들어 있는지가 아니라, 숫자 하나로 따로 적혀 있고 다른 줄이 쓰지 않았는지를 본다.
 * <ul>
 *   <li>더 긴 숫자의 일부(11의 1)와 일자·품번처럼 / . - : 로 이어진 숫자(10/16)는 수량이 아니다</li>
 *   <li>적힌 숫자 하나는 품목 한 줄에만 쓴다. 품명과 같은 높이의 숫자를 먼저 맞추고, 남은 줄은 남은 숫자에서 찾는다
 *       (기울게 찍은 사진은 높이가 어긋나므로 높이가 다르다고 버리지는 않는다)</li>
 *   <li>단위 앞의 I·l·|·/는 세로로 그은 1로 본다(1EA를 IEA로 읽음)</li>
 * </ul>
 */
final class WrittenQuantity {

    private static final Pattern NUMBER = Pattern.compile(
            "(?<![\\d.,])(?<!\\d[/:-])(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)(?![\\d]|[/.,:-]\\d)");
    private static final Pattern STROKE = Pattern.compile(
            "(?<![0-9A-Za-z가-힣])[Il|ㅣ/]\\s*(?:EA|개|SET|세트|통|드럼|BOX|박스|L|리터|KG)(?![A-Za-z가-힣])",
            Pattern.CASE_INSENSITIVE);

    private record Written(BigDecimal value, OcrResult.Line line) {
    }

    private WrittenQuantity() {
    }

    /** 줄마다 수량을 믿어도 되는지. 수량이 비었거나 0(못 찾았다는 뜻)이면 볼 것이 없어 true */
    static List<Boolean> check(List<ReadResult.Line> lines, List<OcrResult.Line> ocrLines) {
        List<Written> left = new ArrayList<>();
        for (OcrResult.Line ocr : ocrLines) {
            if (ocr.text() == null) {
                continue;
            }
            Matcher m = NUMBER.matcher(ocr.text());
            while (m.find()) {
                left.add(new Written(new BigDecimal(m.group(1).replace(",", "")), ocr));
            }
            m = STROKE.matcher(ocr.text());
            while (m.find()) {
                left.add(new Written(BigDecimal.ONE, ocr));
            }
        }
        List<Boolean> ok = new ArrayList<>();
        for (ReadResult.Line line : lines) {
            ok.add(line.quantity() == null || line.quantity().signum() == 0
                    || take(left, line.quantity(), nameLines(line, ocrLines)));
        }
        for (int i = 0; i < lines.size(); i++) {
            if (!ok.get(i)) {
                ok.set(i, take(left, lines.get(i).quantity(), null));
            }
        }
        return ok;
    }

    /** @param rows 이 줄들과 같은 높이에서만 찾는다. null이면 어디서든 */
    private static boolean take(List<Written> left, BigDecimal quantity, List<OcrResult.Line> rows) {
        for (Written w : left) {
            if (w.value().compareTo(quantity) == 0
                    && (rows == null || rows.stream().anyMatch(r -> sameRow(r.box(), w.line().box())))) {
                left.remove(w);
                return true;
            }
        }
        return false;
    }

    private static List<OcrResult.Line> nameLines(ReadResult.Line line, List<OcrResult.Line> ocrLines) {
        if (line.rawName() == null || line.rawName().isBlank()) {
            return List.of();
        }
        String name = OcrTextGuard.squash(line.rawName());
        return ocrLines.stream().filter(o -> o.text() != null && OcrTextGuard.squash(o.text()).contains(name)).toList();
    }

    /** 한쪽의 세로 가운데가 다른 쪽 높이 안에 있으면 같은 줄 */
    private static boolean sameRow(List<Integer> a, List<Integer> b) {
        int middleA = (a.get(1) + a.get(3)) / 2;
        int middleB = (b.get(1) + b.get(3)) / 2;
        return middleA >= b.get(1) && middleA <= b.get(3) || middleB >= a.get(1) && middleB <= a.get(3);
    }
}
