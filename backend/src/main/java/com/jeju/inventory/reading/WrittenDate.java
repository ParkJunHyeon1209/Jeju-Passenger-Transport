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

    /** 2026.12.10 · 26-12-10 · 2026,12.10 · 2026년 12월 10일 · 2026 年 12月 2日(한자로 인쇄된 명세서) */
    private static final String FULL = "(20\\d{2}|\\d{2})\\s*(?:" + SEP + "|[년年])\\s*(\\d{1,2})\\s*(?:" + SEP
            + "|[월月])\\s*(\\d{1,2})(?:\\s*[일日])?";
    /** 20261210 · 202612.10: 구분 기호가 빠져도 숫자 8개가 다 있으면 답이 하나뿐이다 */
    private static final String COMPACT = "(20\\d{2})[\\s.,/\\-·]*(\\d{2})[\\s.,/\\-·]*(\\d{2})";
    /** 12/3 · 11월 30일 */
    private static final String NO_YEAR = "(\\d{1,2})\\s*(?:" + SEP + "|[월月])\\s*(\\d{1,2})(?:\\s*[일日])?";

    /**
     * 앞뒤로 숫자가 이어지면 일자가 아니다(서류 번호 2026-1207-20, 전화번호). 다만 영수증은 OCR이 일자와 시각을
     * 붙여 읽기도 해서(2026-12-0213:55) 바로 뒤가 시각이면 일자로 본다.
     */
    private static final String END = "(?:(?=\\d{2}:\\d{2})|(?!" + SEP + "?\\d))";
    /**
     * 그날 몇 번째 명세서인지 일자 뒤에 붙인 번호(2026/12/05-1). 네 자리 연도부터 일까지 다 적힌 일자 뒤의
     * 한두 자리만 인정해, 서류 번호(2026-1207-20)나 전화번호는 지금처럼 일자로 보지 않는다.
     */
    private static final String SLIP_NO = "(?<=20\\d{2}\\D{1,4}\\d{1,2}\\D{1,4}\\d{1,2})(?=-\\d{1,2}(?!" + SEP + "?\\d))";
    /**
     * 표 선을 1로 읽어 일자 앞에 붙은 것(126-10-19 08시). 세 자리 연도는 없고 뒤에 시각이 있어 답이 하나뿐이다(2026-12-29).
     * 시각이 없으면 다른 번호일 수 있어 보지 않는다
     */
    private static final String LINE_ONE = "(?<=(?<!\\d)1)(?=\\d{2}-\\d{1,2}-\\d{1,2}\\s+\\d{1,2}\\s*시)";
    private static final Pattern DATE = Pattern.compile("(?:(?<!\\d)|" + LINE_ONE + ")(?<!\\d" + SEP + ")(?:" + FULL + "(?:" + END + "|"
            + SLIP_NO + ")|(?:" + COMPACT + "|" + NO_YEAR + ")" + END + ")");
    /** 일자 뒤에 적힌 시각: 13:55 · 08시 47분 05초 */
    private static final Pattern TIME = Pattern.compile(
            "\\d{1,2}(?::\\d{2}(?::\\d{2})?|\\s*시(?:\\s*\\d{1,2}\\s*분)?(?:\\s*\\d{1,2}\\s*초)?)");
    private static final Pattern SLIP_NO_ONLY = Pattern.compile("\\s*-\\s*\\d{1,2}\\s*");

    /** 일자 칸의 글자 하나를 읽는다. 앞뒤에는 숫자가 아닌 글자("(목)" 등)나 시각·명세서 번호(-1)만 있어야 한다. 모양이 다르면 null. */
    public static WrittenDate parse(String text) {
        if (text == null) {
            return null;
        }
        Matcher m = DATE.matcher(text);
        if (!m.find() || hasDigit(text.substring(0, m.start())) && !text.substring(0, m.start()).strip().equals("1")) {
            return null;
        }
        String after = text.substring(m.end());
        boolean slipNo = m.group(1) != null && m.group(1).length() == 4 && SLIP_NO_ONLY.matcher(after).matches();
        if (!slipNo && hasDigit(TIME.matcher(after).replaceFirst(""))) {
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
     * 연도가 적혀 있으면 그대로 쓴다. 없으면 등록일의 연도를 붙이고, 등록일보다 미래가 되면 전년도로 본다(PRD 9장 라).
     * 오래된 날짜도 비우지 않는다: 잘못 읽은 것인지(11/30 → 1/30)는 서버가 알 수 없어, 일자 확인 경고를 보고 관리팀이 정한다.
     */
    public LocalDate resolve(LocalDate registeredDate) {
        if (year != null) {
            return dateOf(year);
        }
        LocalDate date = dateOf(registeredDate.getYear());
        if (date == null || date.isAfter(registeredDate)) {
            date = dateOf(registeredDate.getYear() - 1);
        }
        return date;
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
