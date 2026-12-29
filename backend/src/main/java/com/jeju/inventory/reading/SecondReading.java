package com.jeju.inventory.reading;

import com.jeju.inventory.resolve.Jamo;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Predicate;

/**
 * 같은 출고 사진을 다른 크기로 한 번 더 읽은 글자로, 첫 번째에 못 읽은 칸만 채운다(2026-12-29).
 * 같은 정비일지도 크기에 따라 읽히는 글자가 다르다: B/PAD RR은 2400px에서 B/PAO RR, 1600px에서 B/PAD RR로 읽혔고,
 * 경유휠타의 수량 /는 1600px에서만 읽혔다. 그렇다고 한쪽을 통째로 믿을 수는 없다: 서머스타트 1개는 1600px에서 11개,
 * 작은 메모의 B/PAD FR 1은 키우면 13으로 읽혔다. 그래서 두 가지만 가져오고 숫자는 가져오지 않는다.
 * <ul>
 *   <li>품명: 등록된 이름이 아닐 때, 두 번째 사진의 같은 자리에 비슷하고 숫자가 같은 등록된 이름이 읽혔으면 그 글자를 쓴다.
 *       두 번 읽은 결과가 달랐다는 뜻이라 첫 번째 글자를 남기고 관리팀에 확인 표시를 보인다</li>
 *   <li>수량: 빈칸일 때, 두 번째 사진의 수량 칸에 /만 있으면 1로 보고 확인 표시를 붙인다(WrittenQuantity.loneStroke)</li>
 * </ul>
 */
final class SecondReading {

    /** 이만큼 비슷해야 같은 글자를 다르게 읽은 것으로 본다(챙바·챔바 0.8). 같은 자리의 다른 품목을 가져오지 않게 */
    private static final double SAME_WRITING = 0.7;
    /** 품명 앞뒤에 붙어 읽히는 목록 표시(-챔바, ・챔바) */
    private static final String LIST_MARKS = "^[-–—・·•.,:]+|[-–—・·•.,:]+$";

    record Applied(ReadResult result, List<Map<String, String>> changes) {
    }

    private SecondReading() {
    }

    /** 한 번 더 읽어 볼 줄이 있는지. 모두 읽혔으면 구글을 또 부르지 않는다 */
    static boolean needed(ReadResult r, Predicate<String> registered) {
        return r.lines().stream().anyMatch(l -> unknownName(l, registered) || noQuantity(l));
    }

    static Applied apply(ReadResult r, OcrResult first, OcrResult second, Predicate<String> registered) {
        List<Map<String, String>> changes = new ArrayList<>();
        List<ReadResult.Line> lines = new ArrayList<>();
        int no = 1;
        for (ReadResult.Line line : r.lines()) {
            String at = no++ + "줄 ";
            // 같은 품명이 두 번 적혀 있으면 어느 줄인지 모르므로 건드리지 않는다
            List<OcrResult.Line> written = WrittenQuantity.nameLines(line.rawName(), first.lines());
            if (written.size() != 1) {
                lines.add(line);
                continue;
            }
            String found = unknownName(line, registered)
                    ? registeredNameAt(line.rawName(), written.get(0), first, second, registered) : null;
            // 다른 줄에 이미 있는 이름이면 옆줄 품목을 가져온 것일 수 있다
            String name = r.lines().stream().anyMatch(o -> o != line && sameText(o.rawName(), found)) ? null : found;
            boolean stroke = noQuantity(line) && (WrittenQuantity.loneStroke(line.rawName(), second.lines())
                    || name != null && WrittenQuantity.loneStroke(name, second.lines()));
            if (name != null) {
                changes.add(Map.of("칸", at + "품명", "첫_번째", line.rawName(), "두_번째", name));
            }
            if (stroke) {
                changes.add(Map.of("칸", at + "수량", "두_번째", "/", "처리", "수량 칸에 /만 있어 1로 보고 확인 표시"));
            }
            lines.add(name == null && !stroke ? line : new ReadResult.Line(name == null ? line.rawName() : name,
                    line.rawPartNo(), stroke ? BigDecimal.ONE : line.quantity(), line.unitPrice(), line.amount(),
                    line.rawPlate(), line.newVehicle(), line.rawUnit(), line.quantityGuessed() || stroke,
                    name == null ? line.firstName() : line.rawName()));
        }
        return new Applied(new ReadResult(r.docType(), r.vendor(), r.plate(), r.rawDate(), r.outcome(), r.failReason(),
                lines, r.raw(), r.retakeReason()), changes);
    }

    private static boolean unknownName(ReadResult.Line line, Predicate<String> registered) {
        return line.rawName() != null && !line.rawName().isBlank()
                && (line.rawPartNo() == null || line.rawPartNo().isBlank()) && !registered.test(line.rawName());
    }

    private static boolean noQuantity(ReadResult.Line line) {
        return line.quantity() == null || line.quantity().signum() == 0;
    }

    /** 두 번째 사진의 같은 자리에서 가장 비슷한 등록된 이름. 없거나 똑같이 비슷한 것이 둘이면 null */
    private static String registeredNameAt(String rawName, OcrResult.Line written, OcrResult first, OcrResult second,
                                           Predicate<String> registered) {
        List<Integer> place = moveTo(written.box(), first.size(), second.size());
        if (place == null) {
            return null;
        }
        String jamo = Jamo.split(plain(rawName));
        String best = null;
        double bestScore = 0;
        boolean tie = false;
        for (OcrResult.Line line : second.lines()) {
            if (line.text() == null || !WrittenQuantity.sameRow(place, line.box())
                    || line.box().get(2) < place.get(0) || line.box().get(0) > place.get(2)) {
                continue;
            }
            for (String name : wordRuns(line.text())) {
                double score = Jamo.similarity(jamo, Jamo.split(plain(name)));
                if (score < SAME_WRITING || score < bestScore || sameText(name, best)
                        || !digits(name).equals(digits(rawName)) || !registered.test(name)) {
                    continue;
                }
                tie = score == bestScore;
                best = name;
                bestScore = score;
            }
        }
        return tie ? null : best;
    }

    /** 한 줄에 품명과 수량이 함께 읽히므로("-챔바 IEA") 이어진 낱말 묶음을 모두 본다 */
    private static List<String> wordRuns(String text) {
        List<String> words = Arrays.stream(text.strip().split("\\s+")).toList();
        List<String> out = new ArrayList<>();
        for (int from = 0; from < words.size(); from++) {
            for (int to = from + 1; to <= words.size(); to++) {
                String run = String.join(" ", words.subList(from, to)).replaceAll(LIST_MARKS, "").strip();
                if (!run.isEmpty()) {
                    out.add(run);
                }
            }
        }
        return out;
    }

    /** 두 사진은 크기만 다르므로 위치를 비율로 옮긴다 */
    private static List<Integer> moveTo(List<Integer> box, List<Integer> from, List<Integer> to) {
        if (from.get(0) <= 0 || from.get(1) <= 0 || to.get(0) <= 0 || to.get(1) <= 0) {
            return null;
        }
        double x = (double) to.get(0) / from.get(0);
        double y = (double) to.get(1) / from.get(1);
        return List.of((int) Math.round(box.get(0) * x), (int) Math.round(box.get(1) * y),
                (int) Math.round(box.get(2) * x), (int) Math.round(box.get(3) * y));
    }

    private static boolean sameText(String a, String b) {
        return a != null && b != null && plain(a).equals(plain(b));
    }

    private static String plain(String s) {
        return OcrTextGuard.squash(s).toUpperCase(Locale.ROOT);
    }

    private static String digits(String s) {
        return s.replaceAll("\\D+", " ").strip();
    }
}
