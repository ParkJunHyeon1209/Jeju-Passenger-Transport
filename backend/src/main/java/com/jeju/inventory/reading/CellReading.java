package com.jeju.inventory.reading;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * 입고 서류의 품번·품명·거래처·일자 칸만 원본 사진에서 잘라 다시 읽는다(2026-12-29).
 * 서류 전체를 한 번에 읽으면 작은 글자가 틀린다: 삼발이가 삼박이로, 31945-84300이 3/945-84300으로 읽혔다.
 * 칸만 잘라 글자 크기와 밝기를 다섯 가지로 바꿔 읽고, <b>세 번 이상 똑같이 읽힌 글자로만</b> 바꾼다.
 * 세 번이 안 되면 처음 읽은 글자를 그대로 둔다. 등록된 이름을 보고 고치지 않으며, 바꾼 글자는 모두 구글이 사진에서 읽은 것이다.
 * <ul>
 *   <li>등록된 품번·이름으로 읽힌 칸도 다시 읽는다. 한 글자만 달라도 다른 부품일 수 있다(25653 · 25656)</li>
 *   <li>D와 0은 구글이 D를 0으로 읽는 쪽으로만 틀려서(120장 자료 포함), D로 읽힌 글자를 0으로 되돌리지 않는다</li>
 *   <li>품번 7번째 글자가 0으로 읽혔으면 사진의 글자 모양을 재어 D인지 본다(LetterShape)</li>
 * </ul>
 */
final class CellReading {

    /** 다섯 번 중 이만큼 같아야 바꾼다 */
    private static final int AGREE = 3;
    /** 처음 읽은 글자와 이만큼은 비슷해야 같은 칸을 읽은 것으로 본다. 옆 칸을 잘못 잘랐을 때를 막는다 */
    private static final double SAME_CELL = 0.5;
    /** 처음에 칸의 앞이나 뒤만 읽힌 것으로 보는 비슷한 정도 */
    private static final double PART_OF_CELL = 0.7;
    /** 품명이 같은 세로줄에서 시작한다고 보는 차이(글자 높이의 몇 배) */
    private static final double SAME_START = 0.5;
    /** 상자가 그 서류 품명들의 보통 높이보다 이만큼 높으면 두 줄이 묶인 것으로 본다 */
    private static final double TWO_ROWS = 1.4;
    /** 글자 높이(px)와 밝기 펴기 */
    private static final List<Look> LOOKS = List.of(new Look(70, false), new Look(110, false), new Look(160, false),
            new Look(110, true), new Look(160, true));
    /** 품번 모양: 25656-8K000 · 58302-I10 · 1214000100. 앞의 H(현대 부품 표시)는 뺀다 */
    private static final Pattern PART_NO = Pattern.compile(
            "(?<![0-9A-Z])(?:H\\s*)?(\\d{5})[\\s-]*([0-9A-Z]{5}|[0-9A-Z]{4}|[A-Z]\\d{2,3})(?![0-9A-Z])");
    private static final Pattern LEADING_DATE = Pattern.compile("^\\W*\\d{1,2}\\s*[/.]\\s*\\d{1,2}(?=[\\s가-힣A-Z|])");
    private static final Pattern LEADING_PART_NO = Pattern.compile("^[\\d/ ]{0,3}\\d{5}-?[0-9A-Z]{4,5}[\\s/|]+");
    /** 닫는 괄호 뒤에 홀로 남은 볼펜 체크: "[유니.BHD] V", "[유니.BHD]U" */
    private static final Pattern TRAILING_CHECK = Pattern.compile("(?<=[\\])])\\s*[VUvu√✓✔][\\s|\\]I1]*$");
    /** 품명 왼쪽에 이어진 글자로 보지 않는 것: 순번 · 일자 · 차종(7NO) */
    private static final Pattern NOT_NAME = Pattern.compile("[\\d/.,\\-|]*[A-Z]{0,2}");

    enum Kind { PART_NO, NAME, VENDOR, DATE }

    record Applied(ReadResult result, Map<String, Object> log) {
    }

    private record Look(int height, boolean gray) {
    }

    /** 사진에서 칸 하나의 자리. 기울기만큼 돌려 편 좌표(원본 사진 크기) */
    private record Cell(Kind kind, int row, double x1, double y1, double x2, double y2, double angle) {
    }

    private record Slot(Cell cell, double top, double bottom) {
    }

    private record Sheet(byte[] jpeg, BufferedImage image, List<Slot> slots, double scale) {
    }

    private record Box(OcrResult.Word word, double x1, double y1, double x2, double y2) {
        double height() {
            return y2 - y1;
        }
    }

    private CellReading() {
    }

    /**
     * @param first          처음에 서류 전체를 읽은 결과(위치는 긴 변 1600px 기준)
     * @param original       원본 사진을 세운 것(UprightPhoto). 줄이기 전이라 글자가 크다
     * @param ocr            자른 칸을 모은 사진을 읽는 곳(구글). 표 선은 보지 않는다
     * @param registeredPart 등록된 품번인지(D·0처럼 헷갈리는 글자 차이는 무시)
     */
    static Applied apply(ReadResult r, OcrResult first, BufferedImage original, Function<byte[], OcrResult> ocr,
                         Predicate<String> registeredPart) {
        List<Cell> cells = cells(r, first, original);
        if (cells.isEmpty()) {
            return new Applied(r, Map.of());
        }
        // 기울기를 펴는 계산이 오래 걸려, 칸마다 한 번만 자르고 크기·밝기만 바꾼다
        Map<Cell, BufferedImage> cut = new HashMap<>();
        cells.forEach(c -> cut.put(c, flat(original, c)));
        List<Sheet> sheets = new ArrayList<>();
        for (Look look : LOOKS) {
            // 품번과 품명은 칸 너비가 많이 달라 따로 모은다
            cells.stream().collect(Collectors.groupingBy(c -> c.kind() == Kind.PART_NO)).values()
                    .forEach(group -> sheets.add(sheet(cut, group, look)));
        }
        List<CompletableFuture<OcrResult>> answers = sheets.stream()
                .map(s -> CompletableFuture.supplyAsync(() -> ocr.apply(s.jpeg()))).toList();
        Map<Cell, List<String>> read = new HashMap<>();
        Map<Cell, List<Double>> shapes = new HashMap<>();
        for (int i = 0; i < sheets.size(); i++) {
            Sheet sheet = sheets.get(i);
            List<OcrResult.Word> words = answers.get(i).join().words();
            for (Slot slot : sheet.slots()) {
                List<OcrResult.Word> in = words.stream()
                        .filter(w -> w.centerY() >= slot.top() * sheet.scale() && w.centerY() < slot.bottom() * sheet.scale())
                        .sorted(Comparator.comparingDouble(OcrResult.Word::centerX)).toList();
                read.computeIfAbsent(slot.cell(), k -> new ArrayList<>())
                        .add(joined(in));
                if (slot.cell().kind() == Kind.PART_NO) {
                    Double shape = LetterShape.seventh(sheet.image(), in, sheet.scale());
                    if (shape != null) {
                        shapes.computeIfAbsent(slot.cell(), k -> new ArrayList<>()).add(shape);
                    }
                }
            }
        }
        return merge(r, cells, read, shapes, registeredPart);
    }

    /** 구글은 "도우징"도 "도우"와 "징"으로 나눈다. 글자 사이가 벌어진 곳만 띄어 쓴다 */
    private static String joined(List<OcrResult.Word> words) {
        StringBuilder text = new StringBuilder();
        OcrResult.Word before = null;
        for (OcrResult.Word w : words) {
            if (before != null && w.corners().get(0) - before.corners().get(2) > w.height() * 0.25) {
                text.append(' ');
            }
            text.append(w.text());
            before = w;
        }
        return text.toString();
    }

    private static Applied merge(ReadResult r, List<Cell> cells, Map<Cell, List<String>> read,
                                 Map<Cell, List<Double>> shapes, Predicate<String> registeredPart) {
        String[] names = r.lines().stream().map(ReadResult.Line::rawName).toArray(String[]::new);
        String[] partNos = r.lines().stream().map(ReadResult.Line::rawPartNo).toArray(String[]::new);
        String vendor = r.vendor();
        String date = r.rawDate();
        List<Map<String, Object>> changes = new ArrayList<>();
        for (Cell cell : cells) {
            List<String> texts = read.getOrDefault(cell, List.of());
            int row = cell.row();
            switch (cell.kind()) {
                case PART_NO -> {
                    String agreed = partNo(partNos[row], row + 1, texts, shapes.getOrDefault(cell, List.of()), registeredPart);
                    record(changes, (row + 1) + "줄 품번", partNos[row], agreed, texts);
                    partNos[row] = agreed;
                }
                case NAME -> {
                    String agreed = text(names[row], texts.stream().map(CellReading::name).toList());
                    record(changes, (row + 1) + "줄 품명", names[row], agreed, texts);
                    names[row] = agreed;
                }
                case VENDOR -> {
                    String agreed = text(vendor, texts);
                    record(changes, "거래처", vendor, agreed, texts);
                    vendor = agreed;
                }
                case DATE -> {
                    String agreed = text(date, texts.stream().filter(t -> WrittenDate.parse(t) != null).toList());
                    record(changes, "일자", date, agreed, texts);
                    date = agreed;
                }
            }
        }
        List<ReadResult.Line> lines = new ArrayList<>();
        for (int i = 0; i < r.lines().size(); i++) {
            ReadResult.Line l = r.lines().get(i);
            lines.add(new ReadResult.Line(names[i], partNos[i], l.quantity(), l.unitPrice(), l.amount(), l.rawPlate(),
                    l.newVehicle(), l.rawUnit(), l.quantityGuessed(), l.firstName()));
        }
        Map<String, Object> log = new LinkedHashMap<>();
        log.put("다시_읽은_칸", cells.size());
        log.put("칸", changes);
        return new Applied(new ReadResult(r.docType(), vendor, r.plate(), date, r.outcome(), r.failReason(), lines,
                r.raw(), r.retakeReason()), log);
    }

    private static void record(List<Map<String, Object>> changes, String field, String before, String after,
                               List<String> texts) {
        // 바꾸지 않은 칸도 남긴다. 왜 그대로 두었는지(몇 번 같았는지)를 나중에 볼 수 있어야 한다
        Map<String, Object> entry = new LinkedHashMap<>(Map.of("칸", field, "처음", before == null ? "" : before,
                "다시_읽은_글자", texts));
        if (after != null && !after.equals(before)) {
            entry.put("바꾼_글자", after);
        }
        changes.add(entry);
    }

    // ───────────── 여러 번 읽은 글자 합치기 ─────────────

    /**
     * 띄어쓰기와 문장 기호를 빼고 세 번 이상 같으면 그 글자(기호 차이는 같은 값, 2026-12-29 확인).
     * 띄어쓰기·기호는 읽을 때마다 달라 가장 여러 번 나온 모양을 쓴다
     */
    static String text(String before, List<String> texts) {
        String agreed = agreed(texts.stream().map(CellReading::noSymbols).toList());
        String first = before == null ? "" : noSymbols(before);
        // 처음 글자에서 앞이나 뒤만 빠진 것은 칸이 덜 잘린 것이다("제일모터스" → "제일모터")
        boolean shorter = agreed != null && agreed.length() < first.length()
                && (first.startsWith(agreed) || first.endsWith(agreed));
        if (before == null || agreed == null || shorter || !sameCell(first, agreed)) {
            return before;
        }
        List<String> same = texts.stream().filter(t -> noSymbols(t).equals(agreed)).map(String::strip).toList();
        Map<String, Long> shapes = same.stream().collect(Collectors.groupingBy(OcrTextGuard::squash, Collectors.counting()));
        String often = same.stream().max(Comparator.comparingLong(t -> shapes.get(OcrTextGuard.squash(t)))).orElse(before);
        return OcrTextGuard.squash(often).equals(OcrTextGuard.squash(before)) ? before : often;
    }

    /** 숫자 사이의 점은 남긴다(22.5와 225는 다른 부품) */
    private static String noSymbols(String text) {
        return text.toUpperCase(Locale.ROOT).replaceAll("(?<=\\d)\\s*\\.\\s*(?=\\d)", "\u0000")
                .replaceAll("[^\\p{L}\\p{N}\\u0000]", "");
    }

    /** 처음 글자와 비슷하거나, 처음에 앞이나 뒤만 읽힌 것("K110114" ← "에어드라이 ASM → K110114")이면 같은 칸 */
    private static boolean sameCell(String before, String agreed) {
        int n = before.length();
        return OcrTextGuard.similarity(before, agreed) >= SAME_CELL || n >= 3 && n < agreed.length()
                && Math.max(OcrTextGuard.similarity(before, agreed.substring(0, n)),
                        OcrTextGuard.similarity(before, agreed.substring(agreed.length() - n))) >= PART_OF_CELL;
    }

    static String partNo(String before, int rowNo, List<String> texts, List<Double> shapes,
                         Predicate<String> registered) {
        String now = compact(before);
        // 품번에는 글자 O가 없다. 0으로 보면 등록된 품번일 때만 0으로 적는다(25653-8KOOO)
        if (now.contains("O") && registered.test(now.replace('O', '0'))) {
            now = now.replace('O', '0');
        }
        String agreed = agreed(texts.stream().map(t -> partNoIn(t, rowNo, registered)).toList());
        String next = now;
        if (before != null && agreed != null && OcrTextGuard.similarity(now, agreed) >= SAME_CELL
                && !losesD(now, agreed) && (registered.test(agreed) || !registered.test(now))) {
            next = agreed;
        }
        if (next.length() == 10 && next.charAt(6) == '0' && LetterShape.isD(shapes)) {
            next = next.substring(0, 6) + 'D' + next.substring(7);
        }
        return next.equals(compact(before)) ? before : next.substring(0, 5) + "-" + next.substring(5);
    }

    /** 다른 글자는 같고 D만 0으로 바뀌는지 */
    private static boolean losesD(String before, String after) {
        return before.length() == after.length() && !before.equals(after)
                && before.replace('D', '0').equals(after.replace('D', '0'))
                && before.chars().filter(c -> c == 'D').count() > after.chars().filter(c -> c == 'D').count();
    }

    private static String agreed(List<String> texts) {
        return texts.stream().filter(t -> !t.isEmpty()).collect(Collectors.groupingBy(t -> t, Collectors.counting()))
                .entrySet().stream().filter(e -> e.getValue() >= AGREE).map(Map.Entry::getKey).findFirst().orElse("")
                .transform(s -> s.isEmpty() ? null : s);
    }

    /** 칸 글자에서 품번 하나. 두 개 이상 보이면 어느 것인지 몰라 빈 글자 */
    static String partNoIn(String text, int rowNo, Predicate<String> registered) {
        // 손글씨 1은 /로 읽힌다(3/945 → 31945). 숫자 사이의 /만 바꾼다. €은 E의 오독이다(79310-€110)
        String t = text.toUpperCase(Locale.ROOT).replace('€', 'E').replace('Η', 'H').replace('・', '-')
                .replaceAll("(?<=\\d)\\s*/\\s*(?=\\d)", "1").replace('/', ' ');
        t = t.replaceFirst("^\\W*0?" + rowNo + "[\\s|]+(?=\\d{5})", "");
        // 품번 앞의 H 표시를 4나 1로 읽어 붙인 것(H 28130 8D000 → 428130 80000). 떼면 등록된 품번일 때만 뗀다
        String digits = t.replaceAll("[^0-9A-Z]", "");
        if (digits.length() == 11 && registered.test(digits.substring(1))) {
            return digits.substring(1);
        }
        Matcher m = PART_NO.matcher(t);
        if (!m.find()) {
            return "";
        }
        String found = m.group(1) + m.group(2);
        return m.find() ? "" : found;
    }

    private static String name(String text) {
        String t = text.replaceAll("[✔✓√]", "").strip();
        t = LEADING_DATE.matcher(t).replaceFirst("");
        t = LEADING_PART_NO.matcher(t).replaceFirst("");
        t = t.strip().replaceAll("^[^\\p{L}\\p{N}(\\[]+|\\s*[|ㅣ]+\\s*$", "");
        return TRAILING_CHECK.matcher(t).replaceFirst("");
    }

    private static String compact(String partNo) {
        return partNo == null ? "" : partNo.toUpperCase(Locale.ROOT).replaceAll("[^0-9A-Z]", "")
                .replaceFirst("^H(?=\\d)", "");
    }

    // ───────────── 칸 자리 찾기 ─────────────

    private static List<Cell> cells(ReadResult r, OcrResult first, BufferedImage original) {
        List<OcrResult.Word> words = first.words();
        if (words.isEmpty() || first.size().isEmpty() || first.size().get(0) == 0) {
            return List.of();
        }
        double k = (double) original.getWidth() / first.size().get(0);
        // 읽은 사진과 가로세로 비율이 다르면 위치가 맞지 않으므로 다시 읽지 않는다. 휴대폰 원본은 UprightPhoto가 먼저 세운다
        if (Math.abs(original.getHeight() - first.size().get(1) * k) > original.getHeight() * 0.02) {
            return List.of();
        }
        double pageAngle = median(words.stream().filter(w -> w.length() > 2 * w.height()).map(OcrResult.Word::angle).toList());
        Set<OcrResult.Word> taken = new HashSet<>();
        List<Found> found = new ArrayList<>();
        for (Kind kind : List.of(Kind.PART_NO, Kind.NAME)) {
            for (int i = 0; i < r.lines().size(); i++) {
                ReadResult.Line line = r.lines().get(i);
                String text = kind == Kind.PART_NO ? line.rawPartNo() : line.rawName();
                List<OcrResult.Word> own = find(text, words, taken);
                taken.addAll(own);
                // 등록된 품번·이름이어도 다시 읽는다. 25653을 25656으로 읽으면 둘 다 등록된 품번이라 다른 부품에 연결되고,
                // "셉쿨러 ; 콘셉"은 뒤가 빠져도 "셉쿨러"라는 등록된 이름이 된다
                if (!own.isEmpty()) {
                    found.add(new Found(kind, i, own));
                }
            }
        }
        for (Kind kind : List.of(Kind.VENDOR, Kind.DATE)) {
            List<OcrResult.Word> own = find(kind == Kind.VENDOR ? r.vendor() : r.rawDate(), words, taken);
            if (!own.isEmpty()) {
                found.add(new Found(kind, 0, own));
            }
        }
        Double column = nameColumn(found, pageAngle);
        double height = median(found.stream().filter(f -> f.kind() == Kind.NAME)
                .map(f -> median(f.words().stream().map(w -> turned(w, pageAngle).height()).toList())).toList());
        return found.stream().map(f -> {
            if (f.kind() != Kind.NAME) {
                return cell(f, words, taken, pageAngle, k, null, null, height);
            }
            OcrResult.Word sameRow = found.stream().filter(p -> p.kind() == Kind.PART_NO && p.row() == f.row())
                    .map(p -> p.words().get(0)).findFirst().orElse(null);
            return cell(f, words, taken, pageAngle, k, column, sameRow, height);
        }).toList();
    }

    /**
     * 품명 칸이 시작하는 세로줄. 인쇄된 명세서는 품명이 모두 같은 자리에서 시작한다(2026-12-29).
     * AI가 "에어드라이 ASM -> K110114"에서 K110114만 찾아도 앞부분까지 자르고, 칸 앞의 볼펜 체크(V로 읽힘)는 빼기 위해서다.
     *
     * @return 셋 이상이면서 열에 여섯 넘게 같은 자리에서 시작할 때만. 줄이 맞지 않는 손글씨는 null(찾은 글자 둘레만 자름)
     */
    private static Double nameColumn(List<Found> found, double pageAngle) {
        List<Box> starts = found.stream().filter(f -> f.kind() == Kind.NAME)
                .map(f -> turned(f.words().get(0), pageAngle)).toList();
        if (starts.size() < 3) {
            return null;
        }
        double left = median(starts.stream().map(Box::x1).toList());
        double near = median(starts.stream().map(Box::height).toList()) * SAME_START;
        long same = starts.stream().filter(b -> Math.abs(b.x1() - left) <= near).count();
        return same >= 3 && same >= starts.size() * 0.6 ? left : null;
    }

    private record Found(Kind kind, int row, List<OcrResult.Word> words) {
    }

    /** 칸 글자와 가장 비슷한 이어진 낱말들. 여섯 글자 중 하나보다 많이 다르면 찾지 못한 것으로 본다 */
    private static List<OcrResult.Word> find(String text, List<OcrResult.Word> words, Set<OcrResult.Word> taken) {
        String target = letters(text);
        if (target.isEmpty()) {
            return List.of();
        }
        List<OcrResult.Word> best = List.of();
        double bestScore = 1 - 0.4;
        for (int a = 0; a < words.size(); a++) {
            StringBuilder joined = new StringBuilder();
            for (int b = a; b < Math.min(words.size(), a + 26) && !taken.contains(words.get(b)); b++) {
                joined.append(letters(words.get(b).text()));
                if (joined.length() > target.length() + 5) {
                    break;
                }
                double score = OcrTextGuard.similarity(target, joined.toString()) - (b - a) * 0.001;
                if (score > bestScore) {
                    bestScore = score;
                    best = List.copyOf(words.subList(a, b + 1));
                }
            }
        }
        return best;
    }

    private static String letters(String s) {
        return s == null ? "" : s.toUpperCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]", "");
    }

    private static Cell cell(Found f, List<OcrResult.Word> words, Set<OcrResult.Word> taken, double pageAngle, double k,
                             Double column, OcrResult.Word sameRow, double nameHeight) {
        OcrResult.Word a = f.words().get(0);
        OcrResult.Word b = f.words().get(f.words().size() - 1);
        List<Double> near = words.stream().filter(w -> w.length() > 2 * w.height()
                && Math.abs(w.centerY() - a.centerY()) < a.height() * 6).map(OcrResult.Word::angle).toList();
        double angle = near.size() > 4 ? median(near) : pageAngle;
        double local = Math.atan2(b.centerY() - a.centerY(), b.centerX() - a.centerX());
        if (b.centerX() - a.centerX() > a.height() * 5 && Math.abs(local - angle) < 0.06) {
            angle = local;
        }
        double turn = angle;
        List<Box> own = f.words().stream().map(w -> turned(w, turn)).toList();
        double y1 = own.stream().mapToDouble(Box::y1).min().orElse(0), y2 = own.stream().mapToDouble(Box::y2).max().orElse(0);
        double x1 = own.stream().mapToDouble(Box::x1).min().orElse(0), x2 = own.stream().mapToDouble(Box::x2).max().orElse(0);
        double tall = median(own.stream().map(Box::height).toList());
        boolean twoRows = sameRow != null && tall > nameHeight * TWO_ROWS;
        if (twoRows) {
            // 구글이 위아래 두 줄을 한 상자로 묶었다. 그대로 자르면 두 품명이 섞이므로 같은 줄 품번의 높이에 맞춘다
            Box partNo = turned(sameRow, turn);
            y1 = partNo.y1();
            y2 = partNo.y2();
        }
        double h = twoRows ? y2 - y1 : tall, mid = (y1 + y2) / 2;
        double pad = h * 0.2;
        if (f.kind() == Kind.NAME) {
            List<Box> row = words.stream().filter(w -> !f.words().contains(w) && !taken.contains(w)).map(w -> turned(w, turn))
                    .filter(q -> q.y1() < mid && q.y2() > mid && q.height() < h * 2).toList();
            double next = Double.MAX_VALUE;
            for (Box n : row.stream().sorted(Comparator.comparingDouble(Box::x1)).toList()) {
                if (n.x1() < x2 - h * 0.3) {
                    continue;
                }
                if (n.x1() - x2 >= h) {
                    next = n.x1();
                    break;
                }
                x2 = Math.max(x2, n.x2());
            }
            if (column != null) {
                x1 -= turned(a, pageAngle).x1() - column; // 품명 세로줄에 맞춘다
            }
            for (Box n : column != null ? List.<Box>of() : row.stream().sorted(Comparator.comparingDouble(Box::x2).reversed()).toList()) {
                if (n.x2() > x1 + h * 0.3) {
                    continue;
                }
                if (x1 - n.x2() >= h || NOT_NAME.matcher(n.word().text().toUpperCase(Locale.ROOT)).matches()) {
                    break;
                }
                x1 = Math.min(x1, n.x1());
            }
            pad = Math.min(h * 2.5, (next - x2) * 0.7);
        }
        return new Cell(f.kind(), f.row(), (x1 - h * 0.2) * k, (y1 - h * 0.12) * k, (x2 + pad) * k, (y2 + h * 0.12) * k, angle);
    }

    private static Box turned(OcrResult.Word w, double angle) {
        double cos = Math.cos(-angle), sin = Math.sin(-angle);
        double x1 = Double.MAX_VALUE, y1 = Double.MAX_VALUE, x2 = -Double.MAX_VALUE, y2 = -Double.MAX_VALUE;
        for (int i = 0; i < 8; i += 2) {
            double x = w.corners().get(i) * cos - w.corners().get(i + 1) * sin;
            double y = w.corners().get(i) * sin + w.corners().get(i + 1) * cos;
            x1 = Math.min(x1, x);
            x2 = Math.max(x2, x);
            y1 = Math.min(y1, y);
            y2 = Math.max(y2, y);
        }
        return new Box(w, x1, y1, x2, y2);
    }

    private static double median(List<Double> values) {
        return values.isEmpty() ? 0 : values.stream().sorted().toList().get(values.size() / 2);
    }

    // ───────────── 칸을 잘라 한 장에 모으기 ─────────────

    private static Sheet sheet(Map<Cell, BufferedImage> flat, List<Cell> cells, Look look) {
        int h = look.height(), gap = (int) (h * 0.8);
        List<BufferedImage> cut = cells.stream().map(c -> sized(flat.get(c), look)).toList();
        int width = cut.stream().mapToInt(BufferedImage::getWidth).max().orElse(1) + 2 * gap;
        BufferedImage page = new BufferedImage(width, gap + cells.size() * (h + gap), BufferedImage.TYPE_INT_RGB);
        Graphics2D g = page.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, page.getWidth(), page.getHeight());
        List<Slot> slots = new ArrayList<>();
        for (int i = 0, y = gap; i < cut.size(); i++, y += h + gap) {
            g.drawImage(cut.get(i), gap, y, null);
            slots.add(new Slot(cells.get(i), y - gap / 2.0, y + h + gap / 2.0));
        }
        g.dispose();
        byte[] jpeg;
        try {
            // PNG로 보내면 한 장에 4~13MB라 느리다. 읽힌 글자는 거의 같고 크기는 1/5이다(2026-12-29, 20장 비교)
            jpeg = PhotoQuality.jpeg(page, 0.9f);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return new Sheet(jpeg, page, slots, PhotoQuality.scale(page.getWidth(), page.getHeight()));
    }

    /** 원본에서 기울기를 펴서 자른 칸 하나(품번은 왼쪽 표 선을 뺀 것) */
    private static BufferedImage flat(BufferedImage photo, Cell c) {
        int w = Math.max(1, (int) Math.ceil(c.x2() - c.x1())), h = Math.max(1, (int) Math.ceil(c.y2() - c.y1()));
        BufferedImage flat = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = flat.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, w, h);
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.translate(-c.x1(), -c.y1());
        g.rotate(-c.angle());
        g.drawImage(photo, 0, 0, null);
        g.dispose();
        int left = c.kind() == Kind.PART_NO ? tableLine(flat) : 0;
        return left == 0 ? flat : flat.getSubimage(left, 0, w - left, h);
    }

    /** 정한 글자 높이로 키우거나 줄인 칸 */
    private static BufferedImage sized(BufferedImage flat, Look look) {
        int width = Math.max(1, (int) (flat.getWidth() * (double) look.height() / flat.getHeight()));
        BufferedImage out = new BufferedImage(width, look.height(), BufferedImage.TYPE_INT_RGB);
        Graphics2D g = out.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.drawImage(flat, 0, 0, width, look.height(), null);
        g.dispose();
        return look.gray() ? stretch(out) : out;
    }

    /** 품번 왼쪽 1/3에 세로 표 선이 있으면 그 오른쪽부터. 선을 1로 읽어 품번 앞에 붙이지 않게 한다 */
    private static int tableLine(BufferedImage im) {
        int w = im.getWidth() / 3, h = im.getHeight(), best = 0;
        double sum = 0;
        int n = 0;
        for (int y = 0; y < h; y += 2) {
            for (int x = 0; x < w; x += 2, n++) {
                sum += LetterShape.gray(im, x, y);
            }
        }
        double dark = n == 0 ? 0 : sum / n * 0.78;
        for (int x = 2; x < w - 2; x++) {
            for (int step = -5; step <= 5; step++) {
                int hit = 0, all = 0;
                for (int y = 0; y < h; y++) {
                    int cx = (int) Math.round(x + step * 0.03 * (y - h / 2.0));
                    if (cx < 1 || cx >= im.getWidth() - 1) {
                        continue;
                    }
                    all++;
                    if (Math.min(LetterShape.gray(im, cx, y),
                            Math.min(LetterShape.gray(im, cx - 1, y), LetterShape.gray(im, cx + 1, y))) < dark) {
                        hit++;
                    }
                }
                if (all > 0 && hit >= all * 0.93) {
                    best = Math.max(best, x + 4);
                }
            }
        }
        return best;
    }

    /** 흑백으로 바꾸고 가장 어두운 1%를 검게, 밝은 30%를 희게 편다 */
    private static BufferedImage stretch(BufferedImage im) {
        int w = im.getWidth(), h = im.getHeight(), n = w * h;
        int[] count = new int[256];
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                count[LetterShape.gray(im, x, y)]++;
            }
        }
        int low = 0, high = 255;
        for (int s = count[0]; s < n * 0.01 && low < 255; s += count[low]) {
            low++;
        }
        for (int s = count[255]; s < n * 0.3 && high > 0; s += count[high]) {
            high--;
        }
        high = Math.max(high, low + 20);
        BufferedImage out = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int v = Math.max(0, Math.min(255, (LetterShape.gray(im, x, y) - low) * 255 / (high - low)));
                out.setRGB(x, y, v * 0x010101);
            }
        }
        return out;
    }
}
