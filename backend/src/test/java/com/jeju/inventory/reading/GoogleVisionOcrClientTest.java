package com.jeju.inventory.reading;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * 구글 Vision 답을 OCR 서버와 같은 글자 줄로 바꾸는 규칙(2026-12-18). 시험 도구 scripts/ocr/google_vision_read.py와 같은 결과여야
 * 실제 사진 9장 비교(구글 36/56칸)가 판독 엔진에서도 그대로 나온다.
 */
class GoogleVisionOcrClientTest {

    private final ObjectMapper json = new ObjectMapper();

    @Test
    void 줄바꿈_끊김에서_줄을_나누고_띄어쓰기는_살리며_자신감은_낱말_평균이다() throws Exception {
        // 화이트보드 사진 한 장을 흉내: 둘째 문단은 줄바꿈 없이 문단이 끝난다
        JsonNode answer = json.readTree("""
                {"fullTextAnnotation":{"pages":[{"width":900,"height":1600,"blocks":[{"paragraphs":[
                  {"words":[
                    {"confidence":0.9,"boundingBox":{"vertices":[{"x":90,"y":790},{"x":300,"y":790},{"x":300,"y":940},{"x":90,"y":940}]},
                     "symbols":[{"text":"패"},{"text":"드","property":{"detectedBreak":{"type":"SPACE"}}}]},
                    {"confidence":0.8,"boundingBox":{"vertices":[{"x":310,"y":795},{"x":620,"y":795},{"x":620,"y":950},{"x":310,"y":950}]},
                     "symbols":[{"text":"앞","property":{"detectedBreak":{"type":"EOL_SURE_SPACE"}}}]},
                    {"confidence":0.7,"boundingBox":{"vertices":[{"x":680,"y":826},{"x":830,"y":826},{"x":830,"y":948},{"x":680,"y":948}]},
                     "symbols":[{"text":"2"},{"text":"개","property":{"detectedBreak":{"type":"LINE_BREAK"}}}]}]},
                  {"words":[
                    {"confidence":1.0,"boundingBox":{"vertices":[{"y":489},{"x":570,"y":489},{"x":570,"y":648},{"y":648}]},
                     "symbols":[{"text":"2"},{"text":"0"},{"text":"2"},{"text":"6"}]}]}
                ]}]}]}}""");

        OcrClient.OcrResult r = GoogleVisionOcrClient.toResult(answer, 0.5);

        assertThat(r.lines()).extracting(OcrClient.Line::text).containsExactly("2026", "패드 앞", "2개");
        assertThat(r.lines().get(1).score()).isEqualTo(0.85); // 패드(0.9)·앞(0.8)의 평균
        assertThat(r.lines().get(1).box()).containsExactly(90, 790, 620, 950); // 두 낱말을 감싸는 상자
        assertThat(r.lines().get(0).box()).containsExactly(0, 489, 570, 648); // 구글이 뺀 x는 0
        assertThat(r.avgScore()).isEqualTo(0.85); // (1.0 + 0.85 + 0.7) / 3
        assertThat(r.size()).containsExactly(900, 1600);
        assertThat(r.seconds()).isEqualTo(0.5);
    }

    @Test
    void 줄_끝_하이픈은_글자로_남기고_거기서_줄을_나눈다() throws Exception {
        JsonNode answer = json.readTree("""
                {"fullTextAnnotation":{"pages":[{"blocks":[{"paragraphs":[{"words":[
                  {"confidence":0.9,"boundingBox":{"vertices":[{"x":10,"y":10},{"x":50,"y":30}]},
                   "symbols":[{"text":"1"},{"text":"2","property":{"detectedBreak":{"type":"HYPHEN"}}}]},
                  {"confidence":0.9,"boundingBox":{"vertices":[{"x":10,"y":60},{"x":50,"y":80}]},
                   "symbols":[{"text":"0"},{"text":"4"}]}]}]}]}]}}""");
        assertThat(GoogleVisionOcrClient.toResult(answer, 0).lines()).extracting(OcrClient.Line::text)
                .containsExactly("12-", "04");
    }

    @Test
    void 글자를_하나도_못_읽으면_줄이_없고_평균_자신감은_0이다() throws Exception {
        OcrClient.OcrResult r = GoogleVisionOcrClient.toResult(json.readTree("{}"), 0.3);
        assertThat(r.lines()).isEqualTo(List.of());
        assertThat(r.avgScore()).isZero();
        assertThat(r.size()).containsExactly(0, 0);
    }
}
