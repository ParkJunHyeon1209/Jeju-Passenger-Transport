package com.jeju.inventory.resolve;

/**
 * 한글을 자음·모음으로 나눠 두 글이 얼마나 비슷한지 잰다. 글자째로 비교하면 "챙바"와 "챔바"가 절반만 같지만,
 * 자모로 나누면 받침 하나만 다른 것이 보인다(ㅊㅐㅇㅂㅏ / ㅊㅐㅁㅂㅏ).
 */
public final class Jamo {

    private static final int FIRST = 0xAC00;
    private static final int LAST = 0xD7A3;
    /** 초성·중성·종성을 서로 다른 글자로 보게 떼어 놓는 자리(개인 사용 영역) */
    private static final int INITIAL = 0xE000;
    private static final int VOWEL = 0xE100;
    private static final int FINAL = 0xE200;

    private Jamo() {
    }

    public static String split(String text) {
        StringBuilder sb = new StringBuilder();
        for (char c : text.toCharArray()) {
            if (c < FIRST || c > LAST) {
                sb.append(c);
                continue;
            }
            int n = c - FIRST;
            sb.append((char) (INITIAL + n / 588)).append((char) (VOWEL + n % 588 / 28));
            if (n % 28 != 0) {
                sb.append((char) (FINAL + n % 28));
            }
        }
        return sb.toString();
    }

    /** 1이면 같은 글, 0이면 전혀 다른 글. 고쳐야 하는 자모 수 ÷ 긴 쪽의 자모 수를 1에서 뺀 값 */
    public static double similarity(String jamoA, String jamoB) {
        int longer = Math.max(jamoA.length(), jamoB.length());
        return longer == 0 ? 1 : 1 - (double) distance(jamoA, jamoB) / longer;
    }

    private static int distance(String a, String b) {
        int[] before = new int[b.length() + 1];
        for (int j = 0; j <= b.length(); j++) {
            before[j] = j;
        }
        for (int i = 1; i <= a.length(); i++) {
            int[] now = new int[b.length() + 1];
            now[0] = i;
            for (int j = 1; j <= b.length(); j++) {
                int change = before[j - 1] + (a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1);
                now[j] = Math.min(change, Math.min(before[j], now[j - 1]) + 1);
            }
            before = now;
        }
        return before[b.length()];
    }
}
