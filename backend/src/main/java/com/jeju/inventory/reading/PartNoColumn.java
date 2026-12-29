package com.jeju.inventory.reading;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 입고 서류에서 옆 칸 글자가 섞인 품번·품명 칸을 바로잡는다(2026-12-29, 입고 사진 10장 41줄에서 실제로 나온 모양).
 * 글자를 고치거나 짐작하지 않는다: 구글이 읽은 글자 안에서 다른 칸의 글자를 떼거나, 같은 높이에 적힌 품번으로 되돌리기만 한다.
 * <ul>
 *   <li>줄이 밀린 품번: 구글은 품번 8개를 제자리에서 맞게 읽었는데 AI가 3번 줄 품번을 4번 줄에 적었다(태우상사).
 *       이름과 같은 높이에 있는 품번으로 되돌린다</li>
 *   <li>품번 끝의 /: 받은 물건을 확인하며 그은 V 표시다(254168D500/)</li>
 *   <li>품번 앞의 순번: 구글이 순번과 품번을 붙여 읽는다(5번 줄 59420-8D000 → 559420-80000). 떼면 등록된 품번이 될 때만 뗀다.
 *       진짜 품번의 첫 숫자를 지우지 않기 위해서다</li>
 *   <li>품명 앞의 차종 글자: 조양상사 영수증은 순번 아래 차종 칸(7NO)이 있어 "7NO 센서 - 차압"으로 읽힌다</li>
 * </ul>
 * 바꾼 것은 모두 changes로 돌려주어 판독 로그(ai_raw)에 남긴다.
 */
final class PartNoColumn {

    /** 품번만 적힌 글자. 띄어쓰기와 끝의 /를 뺀 모양으로 본다. 금액은 쉼표가 있어 걸리지 않는다 */
    private static final Pattern PART_NO = Pattern.compile("(?=(?:\\D*\\d){5})[0-9A-Z][0-9A-Z-]{4,}");
    private static final Pattern EDGE_SLASH = Pattern.compile("^[/\\s]+|[/\\s]+$");
    /** 차종 칸 글자(7NO). 바로 뒤에 한글 품명이 이어질 때만 */
    private static final Pattern VEHICLE_CODE = Pattern.compile("^\\d[A-Z][A-Z0]\\s+(?=[가-힣])");

    record Applied(ReadResult result, List<Map<String, String>> changes) {
    }

    private PartNoColumn() {
    }

    /** @param registered 등록된 품번인지(하이픈과 D·0처럼 헷갈리는 글자 차이는 무시) */
    static Applied apply(ReadResult r, List<OcrResult.Line> ocrLines, Predicate<String> registered) {
        List<Map<String, String>> changes = new ArrayList<>();
        List<String> partNos = onNameRow(r.lines(), ocrLines, changes);
        boolean vehicleColumn = ocrLines.stream()
                .anyMatch(o -> o.text() != null && OcrTextGuard.squash(o.text()).contains("차종"));
        List<ReadResult.Line> lines = new ArrayList<>();
        for (int i = 0; i < r.lines().size(); i++) {
            ReadResult.Line line = r.lines().get(i);
            String at = (i + 1) + "줄 ";
            String partNo = change(at + "품번", partNos.get(i), withoutSlash(partNos.get(i)), "끝의 / 표시를 뺌", changes);
            partNo = change(at + "품번", partNo, withoutRowNumber(partNo, i + 1, registered), "앞에 붙은 순번을 뺌", changes);
            String name = line.rawName();
            if (vehicleColumn && name != null) {
                name = change(at + "품명", name, VEHICLE_CODE.matcher(name).replaceFirst(""), "앞에 붙은 차종 글자를 뺌",
                        changes);
            }
            lines.add(new ReadResult.Line(name, partNo, line.quantity(), line.unitPrice(), line.amount(), line.rawPlate(),
                    line.newVehicle(), line.rawUnit(), line.quantityGuessed(), line.firstName()));
        }
        return new Applied(new ReadResult(r.docType(), r.vendor(), r.plate(), r.rawDate(), r.outcome(), r.failReason(),
                lines, r.raw(), r.retakeReason()), changes);
    }

    private static String change(String field, String before, String after, String why, List<Map<String, String>> changes) {
        if (before != null && !before.equals(after)) {
            changes.add(Map.of("칸", field, "전", before, "후", after, "처리", why));
        }
        return after;
    }

    private static String withoutSlash(String partNo) {
        String cut = partNo == null ? null : EDGE_SLASH.matcher(partNo).replaceAll("");
        return cut == null || cut.isEmpty() ? partNo : cut;
    }

    private static String withoutRowNumber(String partNo, int rowNo, Predicate<String> registered) {
        if (partNo == null || registered.test(partNo)) {
            return partNo;
        }
        Matcher m = Pattern.compile("^\\s*0?" + rowNo + "\\s*(?=[0-9A-Z])").matcher(partNo);
        return m.find() && registered.test(partNo.substring(m.end())) ? partNo.substring(m.end()) : partNo;
    }

    /**
     * 줄마다 쓸 품번. 이름과 품번의 높이가 맞는 줄이 어긋난 줄보다 많을 때만 어긋난 줄을 바꾼다.
     * 기울게 찍은 사진은 모든 줄이 한 칸씩 어긋나 보여, 높이만 믿으면 맞게 읽은 품번까지 옆줄로 옮기기 때문이다.
     */
    private static List<String> onNameRow(List<ReadResult.Line> lines, List<OcrResult.Line> ocrLines,
                                          List<Map<String, String>> changes) {
        List<String> partNos = new ArrayList<>(lines.stream().map(ReadResult.Line::rawPartNo).toList());
        List<OcrResult.Line> used = lines.stream().map(l -> only(WrittenQuantity.nameLines(l.rawPartNo(), ocrLines)))
                .toList();
        // 품번 칸 = AI가 품번으로 쓴 글자들이 있는 세로 자리. 비고 칸의 다른 번호(12B160107A)를 가져오지 않게 한다
        List<OcrResult.Line> column = ocrLines.stream().filter(o -> o.text() != null
                && PART_NO.matcher(withoutSlash(OcrTextGuard.squash(o.text()))).matches()
                && used.stream().anyMatch(u -> u != null && overlap(u.box(), o.box()))).toList();
        List<OcrResult.Line> onRow = new ArrayList<>();
        int same = 0;
        int different = 0;
        for (int i = 0; i < lines.size(); i++) {
            OcrResult.Line name = only(WrittenQuantity.nameLines(lines.get(i).rawName(), ocrLines));
            OcrResult.Line here = name == null ? null
                    : only(column.stream().filter(o -> WrittenQuantity.sameRow(name.box(), o.box())).toList());
            onRow.add(here);
            if (here != null && used.get(i) != null) {
                same += here == used.get(i) ? 1 : 0;
                different += here == used.get(i) ? 0 : 1;
            }
        }
        for (int i = 0; i < lines.size() && same > different; i++) {
            OcrResult.Line here = onRow.get(i);
            boolean blank = partNos.get(i) == null || partNos.get(i).isBlank();
            // 품번이 있는데 사진에서 한 곳으로 정해지지 않으면 어긋났는지 알 수 없으므로 그대로 둔다
            if (here == null || here == used.get(i) || used.get(i) == null && !blank
                    || onRow.stream().filter(o -> o == here).count() > 1) {
                continue;
            }
            changes.add(Map.of("칸", (i + 1) + "줄 품번", "전", blank ? "" : partNos.get(i), "후", here.text().strip(),
                    "처리", "품명과 같은 높이에 적힌 품번으로 되돌림"));
            partNos.set(i, here.text().strip());
        }
        return partNos;
    }

    private static OcrResult.Line only(List<OcrResult.Line> found) {
        return found.size() == 1 ? found.get(0) : null;
    }

    private static boolean overlap(List<Integer> a, List<Integer> b) {
        return a.get(0) < b.get(2) && b.get(0) < a.get(2);
    }
}
