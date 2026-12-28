package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** 서류에 적힌 단위 글자로 SET·낱개를 정한다(DB v4.2). 모르는 단위는 null이어야 "단위 확인 필요"가 된다 */
class UnitKindTest {

    @Test
    void SET로_보는_단위_셋_포함() {
        for (String u : new String[] {"SET", "set", "Set", "세트", "셋트", "셋", " 셋 ", "BOX", "박스", "롤", "조"}) {
            assertThat(UnitKind.fromWritten(u)).as(u).isEqualTo(UnitKind.SET);
        }
    }

    @Test
    void 낱개로_보는_단위() {
        for (String u : new String[] {"EA", "ea", "개", "낱개", "PCS", "pc"}) {
            assertThat(UnitKind.fromWritten(u)).as(u).isEqualTo(UnitKind.EA);
        }
    }

    @Test
    void 모르는_단위나_빈칸은_모름() {
        for (String u : new String[] {null, "", " ", "ml", "G", "셋셋", "말"}) {
            assertThat(UnitKind.fromWritten(u)).as(String.valueOf(u)).isNull();
        }
    }

    @Test
    void 통과_L과_KG() {
        for (String u : new String[] {"통", "드럼", "말통"}) {
            assertThat(UnitKind.fromWritten(u)).as(u).isEqualTo(UnitKind.CONTAINER);
        }
        for (String u : new String[] {"L", "l", "ℓ", "리터", "ㄴ"}) {
            assertThat(UnitKind.fromWritten(u)).as(u).isEqualTo(UnitKind.L);
        }
        for (String u : new String[] {"KG", "kg", "㎏"}) {
            assertThat(UnitKind.fromWritten(u)).as(u).isEqualTo(UnitKind.KG);
        }
    }
}
