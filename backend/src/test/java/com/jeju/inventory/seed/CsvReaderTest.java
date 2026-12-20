package com.jeju.inventory.seed;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** DB v4 실제 품명에 쉼표가 있어 큰따옴표로 감싼 값을 한 칸으로 읽어야 한다. */
class CsvReaderTest {

    @Test
    void 큰따옴표_안의_쉼표는_나누지_않는다() {
        assertThat(CsvReader.split("A0201,\"540 벨트-후왕 8K000,소\",벨트,,새한상사,INITIAL"))
                .containsExactly("A0201", "540 벨트-후왕 8K000,소", "벨트", "", "새한상사", "INITIAL");
    }

    @Test
    void 값_안의_큰따옴표는_두_번_적은_것을_하나로_읽는다() {
        assertThat(CsvReader.split("1,모다,모터,\"\"\"모다\"\"가 들어간 다른 말도 바뀜\""))
                .containsExactly("1", "모다", "모터", "\"모다\"가 들어간 다른 말도 바뀜");
    }

    @Test
    void 따옴표_없는_줄은_예전처럼_쉼표로만_나눈다() {
        assertThat(CsvReader.split("BRK-D1-001,D1;D5,,")).containsExactly("BRK-D1-001", "D1;D5", "", "");
    }
}
