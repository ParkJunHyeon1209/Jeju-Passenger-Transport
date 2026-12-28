package com.jeju.inventory.document;

import com.jeju.inventory.common.LabeledCode;
import java.util.Locale;
import java.util.Set;

/**
 * 품목 줄의 단위. 재고는 낱개로 세고, SET로 적힌 줄은 부품의 SET당 개수를 곱해 넣는다(DB v4.2, 2026-12-22 팀 협의).
 * BOX·롤 같은 묶음도 SET로 본다. 용량 환산 부품(오일류)은 L·KG로 세고, 통·드럼은 용기당 용량을 곱한다(DB v4.3, 2026-12-24 결정).
 */
public enum UnitKind implements LabeledCode {
    SET("SET"),
    EA("낱개"),
    /** 담긴 용기 하나. 통과 드럼은 같은 뜻으로 본다 */
    CONTAINER("통"),
    L("L"),
    KG("KG");

    /**
     * SET로 보는 단위 글자(공백·대소문자 무시). 묶음 단위는 모두 SET로 본다.
     * "셋"은 실제 입출고 내역에 쓰인 말이라 넣었다(커민스 메달-대(셋), DB v4.2 별칭 A0292)
     */
    private static final Set<String> SET_WORDS = Set.of("set", "세트", "셋트", "셋", "box", "박스", "롤", "roll", "조");
    /** 낱개로 보는 단위 글자 */
    private static final Set<String> EA_WORDS = Set.of("ea", "개", "낱개", "pcs", "pc");
    private static final Set<String> CONTAINER_WORDS = Set.of("통", "말통", "드럼", "드럼통", "drum");
    /** ml·g은 넣지 않는다. 숫자를 그대로 L·KG로 보면 1,000배가 되므로 관리팀이 확인한다 */
    // ㄴ은 손으로 쓴 L을 OCR이 한글로 읽은 것이다("24L" → "24 ㄴ", 2026-12-28 staging). 단위 칸에 ㄴ만 적을 일은 없다
    private static final Set<String> LITER_WORDS = Set.of("l", "ℓ", "리터", "ㄴ");
    private static final Set<String> KG_WORDS = Set.of("kg", "㎏", "킬로", "키로");

    private final String label;

    UnitKind(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }

    /**
     * 서류에 적힌 단위 글자로 정한다. 여기에 없는 단위나 빈칸은 null(모름)이다.
     * 단위에 따라 재고가 달라지는 부품인데 모르면 "단위 확인 필요"가 되어 관리팀이 고른다.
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
        if (CONTAINER_WORDS.contains(u)) {
            return CONTAINER;
        }
        if (LITER_WORDS.contains(u)) {
            return L;
        }
        if (KG_WORDS.contains(u)) {
            return KG;
        }
        return null;
    }
}
