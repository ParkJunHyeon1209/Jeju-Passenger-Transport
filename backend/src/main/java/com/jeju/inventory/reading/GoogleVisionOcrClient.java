package com.jeju.inventory.reading;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;
import javax.imageio.ImageIO;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

/**
 * 구글 Vision(문서 글자 읽기) 호출. 출고 정비일지는 손글씨가 많아 PaddleOCR이 약해서(실제 사진 9장 25/56칸)
 * 구글로 읽기로 했다(2026-12-18 결정, 같은 사진 36/56칸). 2026-12-21부터 입고도 구글로 읽고 PaddleOCR은 쓰지 않는다.
 *
 * <p>구글 답(페이지 → 블록 → 문단 → 낱말 → 글자)을 예전 OCR 서버와 같은 모양(글자 줄·자신감·위치)으로 바꿔 돌려주므로
 * 그 뒤의 판정·AI 칸 나누기·OCR 글자 맞추기는 그대로다. 줄 나누는 규칙은 시험 도구 scripts/ocr/google_vision_read.py와 같다.
 *
 * <p>주소는 설정 ocr.google_url, 열쇠는 환경변수 GOOGLE_VISION_API_KEY(backend/data/ai.env). 열쇠는 주소가 아니라
 * 요청 머리글로 보내고 DB·로그 어디에도 남기지 않는다.
 */
@Component
@RequiredArgsConstructor
public class GoogleVisionOcrClient {

    /** 이 끊김 뒤에서 줄을 나눈다. SPACE·SURE_SPACE는 같은 줄의 띄어쓰기 */
    private static final Set<String> LINE_BREAKS = Set.of("EOL_SURE_SPACE", "LINE_BREAK", "HYPHEN");
    private static final Set<String> SPACES = Set.of("SPACE", "SURE_SPACE");

    private final SettingService settings;
    private final AppProperties props;
    private final ObjectMapper objectMapper;

    /** 열쇠를 읽는 곳. 시험은 가짜 열쇠로 바꿔 끼운다(시험 설정은 내 PC의 ai.env 열쇠를 읽지 않는다) */
    private Supplier<String> keySource;

    public boolean hasKey() {
        return !Texts.isBlank(key());
    }

    /** 시험용: 열쇠를 읽는 곳을 바꾼다. null이면 다시 환경변수에서 읽는다 */
    public void useKeySource(Supplier<String> source) {
        this.keySource = source;
    }

    private String key() {
        if (keySource != null) {
            return keySource.get();
        }
        return props.googleVision() == null ? null : props.googleVision().apiKey();
    }

    public OcrResult read(byte[] image) {
        return read(image, true);
    }

    /** 칸만 잘라 모은 사진을 읽는다. 표가 아니라 칸이라 1을 표 선으로 보고 빼지 않는다(CellReading) */
    public OcrResult readCells(byte[] image) {
        return read(image, false);
    }

    private OcrResult read(byte[] image, boolean table) {
        String baseUrl = settings.get(SettingKey.OCR_GOOGLE_URL).trim();
        Map<String, Object> body = Map.of("requests", List.of(Map.of(
                "image", Map.of("content", Base64.getEncoder().encodeToString(image)),
                // 문서·손글씨용 읽기. TEXT_DETECTION(간판·짧은 글자용)보다 줄·문단 구조가 자세하다
                "features", List.of(Map.of("type", "DOCUMENT_TEXT_DETECTION")),
                // 한국어 서류라고 알려 준다. 숫자·영문 품번은 그대로 읽는다
                "imageContext", Map.of("languageHints", List.of("ko")))));
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build());
        factory.setReadTimeout(Duration.ofSeconds(settings.getInt(SettingKey.OCR_TIMEOUT_SECONDS)));
        long started = System.nanoTime();
        String answer;
        try {
            answer = RestClient.builder().requestFactory(factory)
                    .baseUrl(baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl).build()
                    .post().uri("/images:annotate")
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("X-goog-api-key", key())
                    .body(body)
                    .retrieve()
                    .body(String.class);
        } catch (RestClientResponseException e) {
            // 구글이 알려 준 이유(열쇠 제한·API 꺼짐·한도 초과 등)를 판독 로그에서 볼 수 있게 남긴다. 열쇠 값은 들어 있지 않다
            throw new IllegalStateException("구글 OCR 오류 " + e.getStatusCode().value() + ": "
                    + errorMessage(e.getResponseBodyAsString()), e);
        }
        double seconds = Math.round((System.nanoTime() - started) / 1e7) / 100.0;
        try {
            JsonNode first = objectMapper.readTree(answer).path("responses").path(0);
            if (first.has("error")) {
                throw new IllegalStateException("구글 OCR 오류: " + first.path("error").path("message").asText());
            }
            return toResult(first, seconds, table ? grayOf(image) : null);
        } catch (IllegalStateException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException("구글 OCR 응답을 읽지 못했습니다.", e);
        }
    }

    /** 사진 밝기. 자바가 열지 못하는 형식(WEBP 등)이면 null이고 표 선은 보지 않는다 */
    private static double[][] grayOf(byte[] image) {
        try {
            BufferedImage photo = ImageIO.read(new ByteArrayInputStream(image));
            return photo == null ? null : PhotoQuality.gray(PhotoQuality.shrink(photo));
        } catch (Exception e) {
            return null;
        }
    }

    private String errorMessage(String body) {
        try {
            return objectMapper.readTree(body).path("error").path("message").asText(body);
        } catch (Exception e) {
            return body;
        }
    }

    /**
     * 구글 답 하나를 예전 OCR 서버와 같은 결과로 바꾼다.
     * 줄 = 줄바꿈 끊김(LINE_BREAK·EOL_SURE_SPACE·HYPHEN)이 나오거나 문단이 끝날 때까지의 낱말들.
     * 줄 자신감 = 그 줄 낱말 자신감의 평균(예전 OCR 서버는 줄마다 자신감 하나라 같은 기준으로 보려고). 위치 = 낱말 위치를 모두 감싸는 상자.
     * 평균 자신감은 예전 OCR 서버와 같게 글자 없는 줄을 뺀 줄 자신감의 평균이다.
     * 표의 세로선을 읽은 1은 글자가 아니라서 뺀다(TableLine). 뺀 자리는 tableLines에 남긴다.
     *
     * @param gray 읽은 사진의 밝기. null이거나 구글이 답한 크기와 다르면 위치가 맞지 않으므로 표 선을 보지 않는다
     */
    static OcrResult toResult(JsonNode response, double seconds, double[][] gray) {
        List<OcrResult.Line> lines = new ArrayList<>();
        List<Map<String, Object>> tableLines = new ArrayList<>();
        List<OcrResult.Word> words = new ArrayList<>();
        JsonNode pages = response.path("fullTextAnnotation").path("pages");
        for (JsonNode page : pages) {
            double scale = scale(page);
            boolean samePhoto = gray != null && gray.length == Math.round(page.path("height").asInt(0) * scale)
                    && gray[0].length == Math.round(page.path("width").asInt(0) * scale);
            for (JsonNode block : page.path("blocks")) {
                for (JsonNode para : block.path("paragraphs")) {
                    LineBuilder line = new LineBuilder();
                    for (JsonNode word : para.path("words")) {
                        boolean endLine = false;
                        boolean written = false;
                        boolean afterUnsure = false;
                        words.add(word(word, scale));
                        for (JsonNode sym : word.path("symbols")) {
                            String brk = sym.path("property").path("detectedBreak").path("type").asText("");
                            TableLine.Verdict verdict = samePhoto ? tableLine(sym, gray, scale, tableLines)
                                    : TableLine.Verdict.NO;
                            String text = sym.path("text").asText("");
                            line.lineInNumber |= afterUnsure && !text.isEmpty() && Character.isDigit(text.charAt(0));
                            afterUnsure = verdict == TableLine.Verdict.UNSURE;
                            if (verdict != TableLine.Verdict.YES) {
                                line.text.append(text);
                                written = true;
                            }
                            if (SPACES.contains(brk)) {
                                line.text.append(' ');
                            } else if ("HYPHEN".equals(brk)) {
                                line.text.append('-');
                            }
                            endLine |= LINE_BREAKS.contains(brk);
                        }
                        if (written) {
                            line.addWord(word.path("confidence").asDouble(0),
                                    box(word.path("boundingBox").path("vertices"), scale));
                        }
                        if (endLine) {
                            line.closeInto(lines);
                        }
                    }
                    line.closeInto(lines);
                }
            }
        }
        // 예전 OCR 서버와 같은 순서(위에서 아래, 왼쪽에서 오른쪽)
        lines.sort(Comparator.<OcrResult.Line>comparingLong(l -> Math.round(l.box().get(1) / 15.0))
                .thenComparingInt(l -> l.box().get(0)));
        double avg = lines.stream().mapToDouble(OcrResult.Line::score).average().orElse(0);
        JsonNode first = pages.path(0);
        return new OcrResult(seconds, List.of((int) Math.round(first.path("width").asInt(0) * scale(first)),
                (int) Math.round(first.path("height").asInt(0) * scale(first))),
                Math.round(avg * 1000) / 1000.0, lines, tableLines, words);
    }

    private static OcrResult.Word word(JsonNode word, double scale) {
        StringBuilder text = new StringBuilder();
        List<OcrResult.Symbol> symbols = new ArrayList<>();
        for (JsonNode sym : word.path("symbols")) {
            String s = sym.path("text").asText("");
            int[] b = box(sym.path("boundingBox").path("vertices"), scale);
            symbols.add(new OcrResult.Symbol(s, b[0], b[1], b[2], b[3]));
            text.append(s);
        }
        List<Double> corners = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            JsonNode v = word.path("boundingBox").path("vertices").path(i);
            corners.add(v.path("x").asDouble(0) * scale);
            corners.add(v.path("y").asDouble(0) * scale);
        }
        return new OcrResult.Word(text.toString(), corners, symbols);
    }

    /** 표의 세로선을 읽은 1인지. 표 선에 걸친 1은 빼지 않았어도 위치를 남겨 왜 그대로인지 보이게 한다 */
    private static TableLine.Verdict tableLine(JsonNode sym, double[][] gray, double scale,
                                               List<Map<String, Object>> tableLines) {
        if (!"1".equals(sym.path("text").asText(""))) {
            return TableLine.Verdict.NO;
        }
        int[] box = box(sym.path("boundingBox").path("vertices"), scale);
        TableLine.Verdict verdict = TableLine.judge(gray, box);
        if (verdict != TableLine.Verdict.NO) {
            tableLines.add(Map.of("위치", List.of(box[0], box[1], box[2], box[3]), "처리",
                    verdict == TableLine.Verdict.YES ? "표 선이라 뺌" : "다른 획도 있어 그대로 둠"));
        }
        return verdict;
    }

    /**
     * 위치를 긴 변 1600px 기준으로 맞추는 비율. 출고 사진은 구글에 2400px로 보내지만(2026-12-29), 표 선·같은 줄을 보는 규칙과
     * AI가 받는 사진은 1600px 기준이라 여기서 한 번만 맞춘다
     */
    private static double scale(JsonNode page) {
        return PhotoQuality.scale(page.path("width").asInt(0), page.path("height").asInt(0));
    }

    /** 구글은 0인 좌표를 빼고 보낸다(예: {"y": 10}이면 x=0). [x1, y1, x2, y2] */
    private static int[] box(JsonNode vertices, double scale) {
        int x1 = Integer.MAX_VALUE, y1 = Integer.MAX_VALUE, x2 = 0, y2 = 0;
        for (JsonNode v : vertices) {
            int x = (int) Math.round(v.path("x").asInt(0) * scale), y = (int) Math.round(v.path("y").asInt(0) * scale);
            x1 = Math.min(x1, x);
            y1 = Math.min(y1, y);
            x2 = Math.max(x2, x);
            y2 = Math.max(y2, y);
        }
        return x1 == Integer.MAX_VALUE ? new int[]{0, 0, 0, 0} : new int[]{x1, y1, x2, y2};
    }

    /** 한 줄을 모으는 중인 낱말들 */
    private static final class LineBuilder {
        private final StringBuilder text = new StringBuilder();
        private final List<Double> scores = new ArrayList<>();
        private final List<int[]> boxes = new ArrayList<>();
        private boolean lineInNumber;

        void addWord(double score, int[] box) {
            scores.add(score);
            boxes.add(box);
        }

        /** 글자가 있으면 줄 하나로 넣고 비운다. 글자 없는 줄(빈칸만)은 버린다 */
        void closeInto(List<OcrResult.Line> lines) {
            String t = text.toString().strip();
            if (!t.isEmpty()) {
                double score = scores.stream().mapToDouble(Double::doubleValue).average().orElse(0);
                lines.add(new OcrResult.Line(t, Math.round(score * 1000) / 1000.0, List.of(
                        boxes.stream().mapToInt(b -> b[0]).min().orElse(0),
                        boxes.stream().mapToInt(b -> b[1]).min().orElse(0),
                        boxes.stream().mapToInt(b -> b[2]).max().orElse(0),
                        boxes.stream().mapToInt(b -> b[3]).max().orElse(0)), lineInNumber));
            }
            text.setLength(0);
            scores.clear();
            boxes.clear();
            lineInNumber = false;
        }
    }
}
