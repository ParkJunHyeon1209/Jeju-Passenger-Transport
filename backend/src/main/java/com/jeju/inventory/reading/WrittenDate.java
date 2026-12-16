package com.jeju.inventory.reading;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 서류에 적힌 일자 글자("12/3", "26.12.10")를 날짜로 바꾼다. DB를 쓰지 않는 순수 규칙이라 단위 시험한다.
 * AI는 적힌 글자만 옮기고 연도는 여기서만 붙인다(AI가 연도를 지어내지 않게, 2026-12-16 결정).
 * 숫자를 고쳐 맞추지 않는다. 점이 쉼표로 읽히거나 빠진 것처럼 답이 하나뿐인 경우만 읽고, 나머지는 빈칸으로 둔다.
 *
 * @param year 적힌 연도(두 자리면 20을 붙인 값). 적혀 있지 않으면 null
 * @param text 적힌 글자 그대로
 */
public record WrittenDate(Integer year, int month, int day, String text) {

    private static final String SEP = "[.,/\\-·]";

    /** 2026.12.10 · 26-12-10 · 2026,12.10 · 2026년 12월 10일 */
    private static final String FULL = "(20\\d{2}|\\d{2})\\s*(?:" + SEP + "|년)\\s*(\\d{1,2})\\s*(?:" + SEP
            + "|월)\\s*(\\d{1,2})(?:\\s*일)?";
    /** 20261210 · 202612.10: 구분 기호가 빠져도 숫자 8개가 다 있으면 답이 하나뿐이다 */
    private static final String COMPACT = "(20\\d{2})[\\s.,/\\-·]*(\\d{2})[\\s.,/\\-·]*(\\d{2})";
    /** 12/3 · 11월 30일 */
    private static final String NO_YEAR = "(\\d{1,2})\\s*(?:" + SEP + "|월)\\s*(\\d{1,2})(?:\\s*일)?";

    /**
     * 앞뒤로 숫자가 이어지면 일자가 아니다(서류 번호 2026-1207-20, 전화번호). 다만 영수증은 OCR이 일자와 시각을
     * 붙여 읽기도 해서(2026-12-0213:55) 바로 뒤가 시각이면 일자로 본다.
     */
    private static final Pattern DATE = Pattern.compile("(?<!\\d)(?<!\\d" + SEP + ")(?:" + FULL + "|" + COMPACT + "|"
            + NO_YEAR + ")(?:(?=\\d{2}:\\d{2})|(?!" + SEP + "?\\d))");
    private static final Pattern TIME = Pattern.compile("\\d{1,2}:\\d{2}(?::\\d{2})?");

    /** 일자 칸의 글자 하나를 읽는다. 앞뒤에는 숫자가 아닌 글자("(목)" 등)나 시각만 있어야 한다. 모양이 다르면 null. */
    public static WrittenDate parse(String text) {
        if (text == null) {
            return null;
        }
        Matcher m = DATE.matcher(text);
        if (!m.find() || hasDigit(text.substring(0, m.start())) || hasDigit(TIME.matcher(text.substring(m.end())).replaceFirst(""))) {
            return null;
        }
        return of(m, text.trim());
    }

    /** 긴 글자(OCR 줄을 이은 것) 안에 있는 일자 모양을 모두 찾는다. */
    static List<WrittenDate> findAll(String text) {
        List<WrittenDate> found = new ArrayList<>();
        Matcher m = DATE.matcher(text);
        while (m.find()) {
            found.add(of(m, m.group().trim()));
        }
        return found;
    }

    private static WrittenDate of(Matcher m, String text) {
        if (m.group(1) != null) {
            int y = Integer.parseInt(m.group(1));
            return new WrittenDate(y < 100 ? 2000 + y : y, number(m, 2), number(m, 3), text);
        }
        if (m.group(4) != null) {
            return new WrittenDate(number(m, 4), number(m, 5), number(m, 6), text);
        }
        return new WrittenDate(null, number(m, 7), number(m, 8), text);
    }

    /**
     * 저장할 서류 일자. 없는 날짜(17월 30일)는 null.
     * 연도가 적혀 있으면 그대로 쓴다. 없으면 등록일에서 가장 가까운 지난 날짜로 보되, 그 날짜가 등록일보다
     * recentDays일 넘게 오래됐으면 null이다: 지난 서류는 올리지 않으므로 잘못 읽은 것으로 본다(11/30 → 1/30).
     */
    public LocalDate resolve(LocalDate registeredDate, int recentDays) {
        if (year != null) {
            return dateOf(year);
        }
        LocalDate date = dateOf(registeredDate.getYear());
        if (date == null || date.isAfter(registeredDate)) {
            date = dateOf(registeredDate.getYear() - 1);
        }
        return date == null || date.isBefore(registeredDate.minusDays(recentDays)) ? null : date;
    }

    private LocalDate dateOf(int y) {
        try {
            return LocalDate.of(y, month, day);
        } catch (DateTimeException e) {
            return null;
        }
    }

    /** 같은 날짜를 가리킬 수 있는지. 한쪽에 연도가 없으면 월·일만 본다. */
    boolean matches(WrittenDate other) {
        return month == other.month && day == other.day
                && (year == null || other.year == null || year.equals(other.year));
    }

    private static int number(Matcher m, int group) {
        return Integer.parseInt(m.group(group));
    }

    private static boolean hasDigit(String s) {
        return s.chars().anyMatch(Character::isDigit);
    }
}
