package com.jeju.inventory.reading;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.document.Direction;
import com.jeju.inventory.master.Synonym;
import com.jeju.inventory.master.SynonymRepository;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Component;

/**
 * 시뮬레이션 판독기(R-10). AI 서버 없이 화면·흐름을 시험하려고 둔다.
 * 판독은 설정에 적힌 시뮬레이션 판독결과(입고·출고)를 그대로 돌려주고,
 * 추천은 줄임말을 적용한 뒤 글자가 많이 겹치는 부품종류를 고른다(AI 추천을 흉내 낸 단순 규칙).
 */
@Component
@RequiredArgsConstructor
public class SimulationReadingEngine implements ReadingEngine {

    /** 원문 글자 중 이 비율 이상이 부품종류 이름에 있으면 추천한다. */
    static final double MIN_SCORE = 0.5;

    private final SettingService settings;
    private final ReadingResultParser parser;
    private final SynonymRepository synonymRepository;
    private final ObjectMapper objectMapper;

    @Override
    public ReadMode mode() {
        return ReadMode.SIMULATION;
    }

    @Override
    public ReadResult read(Direction direction, byte[] image, String contentType) {
        String json = settings.get(direction == Direction.IN
                ? SettingKey.SIMULATION_RESULT_IN : SettingKey.SIMULATION_RESULT_OUT);
        return parser.parseRead(json);
    }

    @Override
    public Recommendation recommend(String rawName, List<String> kindNames) {
        List<Synonym> synonyms = synonymRepository.findAll(Sort.by("sortOrder"));
        List<String> picked = recommendBy(rawName, kindNames, synonyms);
        try {
            return new Recommendation(picked, objectMapper.writeValueAsString(Map.of("추천", picked)));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    public static List<String> recommendBy(String rawName, List<String> kindNames, List<Synonym> synonyms) {
        String text = applySynonyms(rawName, synonyms);
        if (text.isEmpty()) {
            return List.of();
        }
        record Scored(String name, double score) {
        }
        List<Scored> scored = new ArrayList<>();
        for (String kind : kindNames) {
            double score = overlap(text, Texts.normalize(kind));
            if (score >= MIN_SCORE) {
                scored.add(new Scored(kind, score));
            }
        }
        return scored.stream()
                .sorted(Comparator.comparingDouble(Scored::score).reversed().thenComparing(Scored::name))
                .limit(3).map(Scored::name).toList();
    }

    /** 줄임말 적용: 공백·대소문자를 무시하고 위에서부터 차례로 바꾼다(DB v3 줄임말 탭 규칙). */
    public static String applySynonyms(String rawName, List<Synonym> synonyms) {
        String text = Texts.normalize(rawName);
        for (Synonym s : synonyms) {
            String from = Texts.normalize(s.getFromText());
            if (!from.isEmpty()) {
                text = text.replace(from, Texts.normalize(s.getToText()));
            }
        }
        return text;
    }

    /** 원문 글자 중 부품종류 이름에도 있는 글자의 비율(같은 글자는 한 번씩만 센다). */
    static double overlap(String text, String kind) {
        StringBuilder rest = new StringBuilder(kind);
        int common = 0;
        for (int i = 0; i < text.length(); i++) {
            int at = rest.indexOf(String.valueOf(text.charAt(i)));
            if (at >= 0) {
                common++;
                rest.deleteCharAt(at);
            }
        }
        return (double) common / text.length();
    }
}
