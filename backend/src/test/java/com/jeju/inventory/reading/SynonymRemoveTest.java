package com.jeju.inventory.reading;

import static org.assertj.core.api.Assertions.assertThat;

import com.jeju.inventory.master.Synonym;
import java.util.List;
import org.junit.jupiter.api.Test;

/** 바꿀 말이 빈 규칙은 그 글자를 지운다(DB v4 34번). 정비일지 "후L/R라이닝"이 "후라이닝"과 한 묶음이 되게. */
class SynonymRemoveTest {

    private final List<Synonym> rules = List.of(new Synonym("L/R", "", 34, "좌우 표기 지움"));

    @Test
    void L_R만_지우고_한쪽_표기는_그대로_둔다() {
        assertThat(SimulationReadingEngine.applySynonyms("후L/R라이닝 교환", rules)).isEqualTo("후라이닝교환");
        assertThat(SimulationReadingEngine.applySynonyms("헤드램프 RH", rules)).isEqualTo("헤드램프RH");
        assertThat(SimulationReadingEngine.applySynonyms("후L쇼바", rules)).isEqualTo("후L쇼바");
    }
}
