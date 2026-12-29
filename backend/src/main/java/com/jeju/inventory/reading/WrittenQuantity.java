package com.jeju.inventory.reading;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.function.BiPredicate;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * AI가 적은 수량이 OCR이 읽은 글자에 있는지 본다.
 * 2026-12-28 staging 정비일지 10/16: 구글이 "제네레다 벨트"의 수량을 못 읽었는데 AI가 1을 채웠고, 일자 10/16의 1 때문에 통과했다.
 * 그래서 서류 어딘가에 그 숫자가 들어 있는지가 아니라, 숫자 하나로 따로 적혀 있고 다른 줄이 쓰지 않았는지를 본다.
 * <ul>
 *   <li>더 긴 숫자의 일부(11의 1)와 일자·품번처럼 / . - : 로 이어진 숫자(10/16)는 수량이 아니다</li>
 *   <li>적힌 숫자 하나는 품목 한 줄에만 쓴다. 품명과 한 줄로 읽힌 숫자, 같은 높이의 숫자, 남은 숫자 순서로 맞춘다
 *       (기울게 찍은 사진은 높이가 어긋나므로 높이가 다르다고 버리지는 않는다)</li>
 *   <li>세로로 그은 1을 다른 글자로 읽은 것도 1로 본다: IEA·TEA(1EA), XI(x1), 줄 끝에 따로 있는 /(1).
 *       모두 2026-12-29 staging에서 실제로 읽힌 모양이고, AI도 1이라고 했을 때만 쓰인다. 〃를 읽은 //는 1이 아니다</li>
 *   <li>표 선에 걸친 1로 시작하는 숫자(11개)는 선까지 숫자로 읽었을 수 있어 믿지 않는다</li>
 * </ul>
 */
final class WrittenQuantity {

    private static final Pattern NUMBER = Pattern.compile(
            "(?<![\\d.,])(?<!\\d[/:-])(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)(?![\\d]|[/.,:-]\\d)");
    private static final Pattern STROKE = Pattern.compile(
            "(?<![0-9A-Za-z가-힣])(?:[Il|ㅣ/]\\s*(?:EA|개|SET|세트|통|드럼|BOX|박스|L|리터|KG)|TEA|[X×]\\s*[Il|ㅣ/])(?![0-9A-Za-z가-힣])"
                    + "|(?<=^|[\\s가-힣)])/$",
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
                if (!ocr.lineInNumber() || !m.group(1).startsWith("1")) {
                    left.add(new Written(new BigDecimal(m.group(1).replace(",", "")), ocr));
                }
            }
            m = STROKE.matcher(ocr.text());
            while (m.find()) {
                left.add(new Written(BigDecimal.ONE, ocr));
            }
        }
        List<Boolean> ok = new ArrayList<>();
        for (ReadResult.Line line : lines) {
            ok.add(line.quantity() == null || line.quantity().signum() == 0);
        }
        // 가까운 숫자부터 모든 줄에 맞춰야 옆으로 찍힌 사진에서 다른 줄의 숫자를 먼저 가져가지 않는다
        List<BiPredicate<OcrResult.Line, OcrResult.Line>> near = List.of((name, number) -> name == number,
                (name, number) -> sameRow(name.box(), number.box()));
        for (BiPredicate<OcrResult.Line, OcrResult.Line> rule : near) {
            for (int i = 0; i < lines.size(); i++) {
                List<OcrResult.Line> names = nameLines(lines.get(i).rawName(), ocrLines);
                if (!ok.get(i)) {
                    ok.set(i, take(left, lines.get(i).quantity(),
                            number -> names.stream().anyMatch(name -> rule.test(name, number))));
                }
            }
        }
        for (int i = 0; i < lines.size(); i++) {
            if (!ok.get(i)) {
                ok.set(i, take(left, lines.get(i).quantity(), number -> true));
            }
        }
        return ok;
    }

    /** 표 선에 걸친 1로 시작하는 숫자(11개)와 같은 수량인지. 선까지 숫자로 읽은 값일 수 있어 AI 값으로도 쓰지 않는다 */
    static boolean onTableLine(BigDecimal quantity, List<OcrResult.Line> ocrLines) {
        for (OcrResult.Line ocr : ocrLines) {
            Matcher m = NUMBER.matcher(ocr.text() == null || !ocr.lineInNumber() ? "" : ocr.text());
            while (m.find()) {
                if (m.group(1).startsWith("1")
                        && new BigDecimal(m.group(1).replace(",", "")).compareTo(quantity) == 0) {
                    return true;
                }
            }
        }
        return false;
    }

    /**
     * AI가 수량을 못 찾은 줄의 수량 칸에 / 하나만 읽혔는지. 세로로 그은 1을 구글이 /로 읽은 것이다.
     * 2026-12-29 staging 정비일지 11/21 "경유휠타 1차완품"은 구글이 /를 읽었는데 AI가 수량을 비워 빈칸이 됐다.
     * 비고 칸의 표시를 수량으로 가져오지 않도록 "수량" 제목 아래에 있을 때만 본다. 칸이 없는 메모와, 같은 품명이 두 번 적혀
     * 어느 줄인지 모르는 때는 쓰지 않는다
     */
    static boolean loneStroke(String rawName, List<OcrResult.Line> ocrLines) {
        List<OcrResult.Line> names = nameLines(rawName, ocrLines);
        if (names.size() != 1) {
            return false;
        }
        List<Integer> name = names.get(0).box();
        return ocrLines.stream().anyMatch(o -> o.text() != null && "/".equals(o.text().strip())
                && o.box().get(0) >= name.get(2) && sameRow(name, o.box()) && underQuantityTitle(o.box(), ocrLines));
    }

    /** 표 제목(품명·수량·비고) 가운데 "수량"이 가장 가까운지 */
    private static boolean underQuantityTitle(List<Integer> box, List<OcrResult.Line> ocrLines) {
        String nearest = null;
        int distance = Integer.MAX_VALUE;
        for (OcrResult.Line ocr : ocrLines) {
            String title = ocr.text() == null ? "" : OcrTextGuard.squash(ocr.text());
            int gap = Math.abs(ocr.box().get(0) + ocr.box().get(2) - box.get(0) - box.get(2));
            if (List.of("품명", "수량", "비고").contains(title) && gap < distance) {
                nearest = title;
                distance = gap;
            }
        }
        return "수량".equals(nearest);
    }

    private static boolean take(List<Written> left, BigDecimal quantity, Predicate<OcrResult.Line> where) {
        for (Written w : left) {
            if (w.value().compareTo(quantity) == 0 && where.test(w.line())) {
                left.remove(w);
                return true;
            }
        }
        return false;
    }

    /** 이 품명이 들어 있는 OCR 줄 */
    static List<OcrResult.Line> nameLines(String rawName, List<OcrResult.Line> ocrLines) {
        if (rawName == null || rawName.isBlank()) {
            return List.of();
        }
        String name = OcrTextGuard.squash(rawName);
        return ocrLines.stream().filter(o -> o.text() != null && OcrTextGuard.squash(o.text()).contains(name)).toList();
    }

    /** 한쪽의 세로 가운데가 다른 쪽 높이 안에 있으면 같은 줄 */
    static boolean sameRow(List<Integer> a, List<Integer> b) {
        int middleA = (a.get(1) + a.get(3)) / 2;
        int middleB = (b.get(1) + b.get(3)) / 2;
        return middleA >= b.get(1) && middleA <= b.get(3) || middleB >= a.get(1) && middleB <= a.get(3);
    }
}
