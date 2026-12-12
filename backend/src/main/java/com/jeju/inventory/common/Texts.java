package com.jeju.inventory.common;

import java.util.Locale;

public final class Texts {

    private Texts() {
    }

    /**
     * 표기 비교용 정규화: 공백을 모두 지우고 영문을 대문자로 맞춘다(PRD 7장 라 1).
     * 별칭·품번·차량번호·거래처 이름 비교는 모두 이 값으로 한다.
     */
    public static String normalize(String text) {
        if (text == null) {
            return "";
        }
        return text.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
    }

    public static boolean isBlank(String text) {
        return text == null || text.isBlank();
    }

    public static String trimToNull(String text) {
        if (text == null) {
            return null;
        }
        String trimmed = text.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
