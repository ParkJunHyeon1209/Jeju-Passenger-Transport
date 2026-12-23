package com.jeju.inventory.document;

import com.jeju.inventory.common.LabeledCode;
import java.util.Locale;
import java.util.Set;

/**
 * 품목 줄을 SET로 볼지 낱개로 볼지(DB v4.2, 2026-12-22 팀 협의). 재고는 항상 낱개로 세고,
 * SET로 적힌 줄은 부품의 SET당 개수를 곱해 넣는다. BOX·롤 같은 묶음도 SET로 본다.
 */
public enum UnitKind implements LabeledCode {
    SET("SET"),
    EA("낱개");

    /**
     * SET로 보는 단위 글자(공백·대소문자 무시). 묶음 단위는 모두 SET로 본다.
     * "셋"은 실제 입출고 내역에 쓰인 말이라 넣었다(커민스 메달-대(셋), DB v4.2 별칭 A0292)
     */
    private static final Set<String> SET_WORDS = Set.of("set", "세트", "셋트", "셋", "box", "박스", "롤", "roll", "조");
    /** 낱개로 보는 단위 글자 */
    private static final Set<String> EA_WORDS = Set.of("ea", "개", "낱개", "pcs", "pc");

    private final String label;

    UnitKind(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }

    /**
     * 서류에 적힌 단위 글자로 정한다. L·통·KG처럼 SET도 낱개도 아닌 단위나 빈칸은 null(모름)이다.
     * 모르는 줄이 SET로 관리하는 부품이면 "단위 확인 필요"가 되어 관리팀이 고른다.
     */
    public static UnitKind fromWritten(String rawUnit) {
        if (rawUnit == null) {
            return null;
        }
        String u = rawUnit.replaceAll("\\s+", "").toLowerCase(Locale.ROOT);
        if (SET_WORDS.contains(u)) {
            return SET;
        }
        if (EA_WORDS.contains(u)) {
            return EA;
        }
        return null;
    }
}
