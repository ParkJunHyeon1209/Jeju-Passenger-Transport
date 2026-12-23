package com.jeju.inventory.reading;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jeju.inventory.common.Texts;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * 판독·추천 응답 JSON 해석(PRD 9장 라). 키는 판독 프롬프트에 적힌 한국어 이름이다.
 * AI가 JSON 앞뒤에 말을 붙여도 첫 '{'부터 마지막 '}'까지만 읽는다.
 */
@Component
@RequiredArgsConstructor
public class ReadingResultParser {

    private final ObjectMapper objectMapper;

    public ReadResult parseRead(String text) {
        JsonNode root = toJson(text);
        List<ReadResult.Line> lines = new ArrayList<>();
        JsonNode items = root.path("품목");
        if (items.isArray()) {
            for (JsonNode item : items) {
                String name = textOf(item, "원문품명");
                if (name == null) {
                    continue;
                }
                String written = textOf(item, "차량번호");
                lines.add(new ReadResult.Line(name, textOf(item, "품번"), numberOf(item, "수량"),
                        numberOf(item, "단가"), numberOf(item, "금액"), plateOf(written), written != null,
                        textOf(item, "단위")));
            }
        }
        return new ReadResult(textOf(root, "문서종류"), textOf(root, "거래처"), textOf(root, "차량번호"),
                textOf(root, "일자"), outcomeOf(textOf(root, "판독상태")), textOf(root, "실패사유"),
                lines, text, null);
    }

    public List<String> parseRecommend(String text) {
        JsonNode root = toJson(text);
        List<String> names = new ArrayList<>();
        JsonNode list = root.path("추천");
        if (list.isArray()) {
            list.forEach(n -> {
                if (n.isTextual() && !n.asText().isBlank()) {
                    names.add(n.asText().trim());
                }
            });
        }
        return names;
    }

    JsonNode toJson(String text) {
        if (text == null) {
            throw new IllegalArgumentException("응답이 비어 있습니다.");
        }
        int start = text.indexOf('{');
        int end = text.lastIndexOf('}');
        if (start < 0 || end <= start) {
            throw new IllegalArgumentException("응답에서 JSON을 찾지 못했습니다.");
        }
        try {
            return objectMapper.readTree(text.substring(start, end + 1));
        } catch (Exception e) {
            throw new IllegalArgumentException("응답 JSON 형식이 올바르지 않습니다.", e);
        }
    }

    private static String textOf(JsonNode node, String field) {
        JsonNode v = node.get(field);
        if (v == null || v.isNull()) {
            return null;
        }
        return Texts.trimToNull(v.asText());
    }

    /**
     * 품목 줄의 차량번호. 정비원은 "3225: 후왕벨트", "3013.그리스"처럼 번호 뒤에 ":" "."을 붙여 적어서,
     * 끝의 ":" "."만 떼고 비교·저장한다(같은 차량이 "3225"와 "3225:"로 두 서류가 되지 않게). 다른 글자는 고치지 않는다(30% 그대로)
     */
    public static String plateOf(String written) {
        return written == null ? null : Texts.trimToNull(written.replaceAll("[:.\\s]+$", ""));
    }

    /** 숫자 또는 "48,000" 같은 글자 숫자를 받는다. 읽을 수 없으면 null(수량 누락·단가 누락으로 표시됨). */
    private static BigDecimal numberOf(JsonNode node, String field) {
        JsonNode v = node.get(field);
        if (v == null || v.isNull()) {
            return null;
        }
        if (v.isNumber()) {
            return v.decimalValue();
        }
        String s = v.asText().replace(",", "").trim();
        if (s.isEmpty()) {
            return null;
        }
        try {
            return new BigDecimal(s);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static ReadResult.Outcome outcomeOf(String s) {
        if (s == null) {
            return ReadResult.Outcome.SUCCESS;
        }
        if (s.contains("실패")) {
            return ReadResult.Outcome.FAILED;
        }
        if (s.contains("일부")) {
            return ReadResult.Outcome.PARTIAL;
        }
        return ReadResult.Outcome.SUCCESS;
    }
}
