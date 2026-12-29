package com.jeju.inventory.reading;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.util.List;
import java.util.Map;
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

        OcrResult r = GoogleVisionOcrClient.toResult(answer, 0.5, null);

        assertThat(r.lines()).extracting(OcrResult.Line::text).containsExactly("2026", "패드 앞", "2개");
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
        assertThat(GoogleVisionOcrClient.toResult(answer, 0, null).lines()).extracting(OcrResult.Line::text)
                .containsExactly("12-", "04");
    }

    @Test
    void 글자를_하나도_못_읽으면_줄이_없고_평균_자신감은_0이다() throws Exception {
        OcrResult r = GoogleVisionOcrClient.toResult(json.readTree("{}"), 0.3, null);
        assertThat(r.lines()).isEqualTo(List.of());
        assertThat(r.avgScore()).isZero();
        assertThat(r.size()).containsExactly(0, 0);
    }

    /** 출고 사진은 2400px로 읽지만 뒤쪽 규칙과 AI 사진은 1600px 기준이다(2026-12-29) */
    @Test
    void 크게_읽은_사진의_위치는_긴_변_1600_기준으로_맞춘다() throws Exception {
        OcrResult r = GoogleVisionOcrClient.toResult(json.readTree("""
                {"fullTextAnnotation":{"pages":[{"width":1800,"height":2400,"blocks":[{"paragraphs":[{"words":[
                {"confidence":0.9,"boundingBox":{"vertices":[{"x":300,"y":600},{"x":450,"y":660}]},
                "symbols":[{"text":"D"},{"text":"E"},{"text":"F"}]}]}]}]}]}}"""), 0, null);
        assertThat(r.size()).containsExactly(1200, 1600);
        assertThat(r.lines().get(0).box()).containsExactly(200, 400, 300, 440);
    }

    @Test
    void 표의_세로선을_읽은_1은_빼고_적힌_1은_남긴다() throws Exception {
        // 정비일지 10/16(staging D261228-099): 수량 칸 왼쪽 선 + "1개"가 "11개"로 읽혔다
        BufferedImage photo = table();
        JsonNode answer = json.readTree(quantityCell("""
                {"text":"1","boundingBox":{"vertices":[{"x":95,"y":150},{"x":106,"y":190}]}},
                {"text":"1","boundingBox":{"vertices":[{"x":118,"y":150},{"x":132,"y":190}]}},
                {"text":"개"}"""));
        OcrResult r = GoogleVisionOcrClient.toResult(answer, 0, PhotoQuality.gray(photo));
        assertThat(r.lines()).extracting(OcrResult.Line::text).containsExactly("1개");
        assertThat(r.tableLines()).containsExactly(Map.of("위치", List.of(95, 150, 106, 190), "처리", "표 선이라 뺌"));

        // 선과 적힌 1이 한 글자 자리에 함께 있으면 어느 쪽을 읽었는지 몰라 그대로 두고 기록만 한다
        r = GoogleVisionOcrClient.toResult(json.readTree(quantityCell("""
                {"text":"1","boundingBox":{"vertices":[{"x":95,"y":150},{"x":132,"y":190}]}},
                {"text":"개"}""")), 0, PhotoQuality.gray(photo));
        assertThat(r.lines()).extracting(OcrResult.Line::text).containsExactly("1개");
        assertThat(r.tableLines().get(0)).containsEntry("처리", "다른 획도 있어 그대로 둠");
        assertThat(r.lines().get(0).lineInNumber()).isFalse();

        // 그런 1 뒤에 숫자가 이어지면 선까지 숫자로 읽었을 수 있다. 실제 10/16 서류가 이 모양이었다(2026-12-29 staging)
        r = GoogleVisionOcrClient.toResult(json.readTree(quantityCell("""
                {"text":"1","boundingBox":{"vertices":[{"x":95,"y":150},{"x":132,"y":190}]}},
                {"text":"1","boundingBox":{"vertices":[{"x":140,"y":150},{"x":150,"y":190}]}},
                {"text":"개"}""")), 0, PhotoQuality.gray(photo));
        assertThat(r.lines()).extracting(OcrResult.Line::text).containsExactly("11개");
        assertThat(r.lines().get(0).lineInNumber()).isTrue();

        // 사진 크기가 구글이 답한 크기와 다르면 위치를 믿을 수 없어 보지 않는다
        r = GoogleVisionOcrClient.toResult(answer, 0, new double[10][10]);
        assertThat(r.lines()).extracting(OcrResult.Line::text).containsExactly("11개");
        assertThat(r.tableLines()).isEmpty();
    }

    private static String quantityCell(String symbols) {
        return "{\"fullTextAnnotation\":{\"pages\":[{\"width\":300,\"height\":400,\"blocks\":[{\"paragraphs\":[{\"words\":["
                + "{\"confidence\":0.9,\"boundingBox\":{\"vertices\":[{\"x\":95,\"y\":150},{\"x\":180,\"y\":190}]},\"symbols\":["
                + symbols + "]}]}]}]}]}}";
    }

    /** 칸 높이 60의 표. x=100에 위아래로 이어진 조금 기운 선, 그 오른쪽 칸 안에 손글씨 1 */
    private static BufferedImage table() {
        BufferedImage img = new BufferedImage(300, 400, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(new Color(200, 200, 195));
        g.fillRect(0, 0, 300, 400);
        g.setColor(new Color(60, 60, 60));
        g.setStroke(new BasicStroke(2));
        g.drawLine(98, 20, 102, 380);
        for (int y = 20; y <= 380; y += 60) {
            g.drawLine(10, y, 290, y);
        }
        g.drawLine(130, 152, 120, 188);
        g.dispose();
        return img;
    }
}
