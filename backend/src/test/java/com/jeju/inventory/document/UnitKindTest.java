package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** 서류에 적힌 단위 글자로 SET·낱개(DB v4.2)·통·쓴 양(DB v4.3)을 정한다. 모르는 단위는 null이어야 "단위 확인 필요"가 된다 */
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
    void 통으로_보는_단위_통과_드럼은_같다() {
        for (String u : new String[] {"통", "말통", "드럼", "드럼통", " 통 ", "DRUM"}) {
            assertThat(UnitKind.fromWritten(u)).as(u).isEqualTo(UnitKind.CONTAINER);
        }
    }

    @Test
    void 쓴_양으로_보는_단위() {
        for (String u : new String[] {"L", "l", "ℓ", "리터", "ml", "KG", "kg", "㎏", "g"}) {
            assertThat(UnitKind.fromWritten(u)).as(u).isEqualTo(UnitKind.AMOUNT);
        }
    }

    @Test
    void 정해_두지_않은_단위나_빈칸은_모름() {
        for (String u : new String[] {null, "", " ", "M", "10L", "셋셋"}) {
            assertThat(UnitKind.fromWritten(u)).as(String.valueOf(u)).isNull();
        }
    }
}
