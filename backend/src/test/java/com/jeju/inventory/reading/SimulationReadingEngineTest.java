package com.jeju.inventory.reading;

import static org.assertj.core.api.Assertions.assertThat;

import com.jeju.inventory.master.Synonym;
import java.util.List;
import org.junit.jupiter.api.Test;

/** 시뮬레이션 추천: 줄임말을 위에서부터 바꾼 뒤 글자가 많이 겹치는 부품종류 3개까지(DB v3 줄임말 탭). */
class SimulationReadingEngineTest {

    static final List<Synonym> SYNONYMS = List.of(
            new Synonym("BPAD", "브레이크패드", 1, null),
            new Synonym("필타", "필터", 5, null),
            new Synonym("FR", "전", 11, null),
            new Synonym("앞", "전", 12, null));

    static final List<String> KINDS = List.of("브레이크 패드(전륜)", "브레이크 패드(후륜)", "에어필터", "오일필터",
            "엔진오일", "와이퍼 블레이드");

    @Test
    void 줄임말을_적용한_뒤_겹치는_글자가_많은_순서로_추천() {
        assertThat(SimulationReadingEngine.applySynonyms("B패드 앞", SYNONYMS)).isEqualTo("B패드전");
        assertThat(SimulationReadingEngine.recommendBy("B패드 앞", KINDS, SYNONYMS))
                .containsExactly("브레이크 패드(전륜)", "브레이크 패드(후륜)");
    }

    @Test
    void 줄임말은_위에서부터_차례로_바꾼다() {
        assertThat(SimulationReadingEngine.applySynonyms("bpad fr", SYNONYMS)).isEqualTo("브레이크패드전");
    }

    @Test
    void 겹치는_글자가_적으면_추천하지_않는다() {
        assertThat(SimulationReadingEngine.recommendBy("운반비", KINDS, SYNONYMS)).isEmpty();
        assertThat(SimulationReadingEngine.recommendBy("  ", KINDS, SYNONYMS)).isEmpty();
    }
}
