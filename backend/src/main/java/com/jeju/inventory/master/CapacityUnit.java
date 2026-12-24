package com.jeju.inventory.master;

import com.jeju.inventory.common.LabeledCode;
import java.util.Locale;
import java.util.Set;

/** 용기 하나에 담긴 양을 적는 단위. 입고 서류에 적힌 단위와 같을 때만 통·드럼 수로 바꾼다 */
public enum CapacityUnit implements LabeledCode {
    L("L", Set.of("l", "ℓ", "리터")),
    KG("KG", Set.of("kg", "㎏", "킬로", "키로"));

    private final String label;
    private final Set<String> words;

    CapacityUnit(String label, Set<String> words) {
        this.label = label;
        this.words = words;
    }

    @Override
    public String label() {
        return label;
    }

    /** 서류에 적힌 단위 글자로 정한다. ml·g처럼 한 번 더 환산해야 하는 단위와 모르는 글자는 null(관리팀이 확인) */
    public static CapacityUnit fromWritten(String rawUnit) {
        if (rawUnit == null) {
            return null;
        }
        String u = rawUnit.replaceAll("\\s+", "").toLowerCase(Locale.ROOT);
        for (CapacityUnit unit : values()) {
            if (unit.words.contains(u)) {
                return unit;
            }
        }
        return null;
    }
}
