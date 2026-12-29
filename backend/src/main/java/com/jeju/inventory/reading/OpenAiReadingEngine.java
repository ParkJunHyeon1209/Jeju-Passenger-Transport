package com.jeju.inventory.reading;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.document.Direction;
import com.jeju.inventory.document.HeaderMatcher;
import com.jeju.inventory.master.Vehicle;
import com.jeju.inventory.resolve.CodeResolver;
import com.jeju.inventory.resolve.MasterSnapshotLoader;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.imageio.ImageIO;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * OpenAI 호환 AI 서버 판독기(PRD 9장 라). 엔드포인트 {ai.base_url}/chat/completions.
 * 주소·모델·토큰·프롬프트는 설정값, API 키는 환경변수 APP_AI_API_KEY 로 받는다(키는 Git·DB에 두지 않는다).
 *
 * <p>판독 순서(2026-12-16): ① 사진 상태 판정(흐림·어두움·작은 사진, 계산) → ② 구글 Vision으로 글자 읽기
 * (입고·출고 모두, 2026-12-21. 그 전에는 입고를 PaddleOCR OCR 서버로 읽었다) →
 * ③ AI(VLM)가 사진과 OCR 글자를 보고 칸만 나눔 → OCR 글자와 맞춰 봄(OcrTextGuard). ①·② 자신감에 걸리면 읽지 않고 다시 찍게 한다.
 * 출고 서류에 차량이 두 대 이상 적혀 있으면 품목마다 차량번호를 받아 차량마다 서류로 나누고(2026-12-21),
 * AI가 품목에 번호를 한 종류 이하로만 적었을 때만 ③ 뒤에 다시 찍게 한다. ④ 단가 칸 없이 금액만 적힌 줄은 금액÷수량(반올림)으로 단가를 채운다
 * (UnitPriceFromAmount, 2026-12-18). 구글이 실패하면(한도·인터넷·열쇠 문제) 판독 실패로 남겨 관리팀이 다시 판독한다.
 * 출고는 등록되지 않은 품명이나 빈 수량이 남았을 때만 ⑤ 다른 크기로 한 번 더 읽어 그 칸만 채운다(SecondReading, 2026-12-29).
 * 입고는 ③ 뒤에 품번·품명 칸에 섞인 옆 칸 글자(순번·차종)와 밀린 품번을 바로잡는다(PartNoColumn, 2026-12-29).
 * 구글 열쇠(GOOGLE_VISION_API_KEY)가 없으면 ②를 건너뛰고 예전처럼 AI가 사진을 직접 읽는다.
 * 판독 로그(ai_raw)에는 잰 숫자와 그때 기준, OCR 글자, AI 응답, 되돌린 칸을 함께 남긴다.
 */
@Component
@RequiredArgsConstructor
public class OpenAiReadingEngine implements ReadingEngine {

    private final SettingService settings;
    private final AppProperties props;
    private final ReadingResultParser parser;
    private final ObjectMapper objectMapper;
    private final GoogleVisionOcrClient googleOcr;
    private final HeaderMatcher headerMatcher;
    private final MasterSnapshotLoader snapshotLoader;

    /** 판독 로그(ai_raw)의 "엔진"에 그대로 남는 이름이라 관리자가 알아보는 말로 둔다 */
    static final String GOOGLE = "구글 Vision";

    @Override
    public ReadMode mode() {
        return ReadMode.AI;
    }

    @Override
    public ReadResult read(Direction direction, byte[] image, String contentType) {
        return read(direction, image, contentType, null);
    }

    @Override
    public ReadResult read(Direction direction, byte[] image, String contentType, byte[] original) {
        Map<String, Object> log = new LinkedHashMap<>();
        PhotoQuality.Problem problem = checkPhoto(image, log);
        if (problem != null) {
            return ReadResult.retake(settings.get(retakeKey(problem)), toJson(log));
        }

        String prompt = settings.get(SettingKey.AI_READ_PROMPT);
        OcrResult ocrResult = null;
        if (googleOcr.hasKey()) {
            // 구글이 실패하면(한도·인터넷·열쇠 문제) 예외 그대로 판독 실패가 되고 이유가 read_error에 남는다(2026-12-21 결정).
            // 다른 OCR로 넘기거나 AI가 사진만 보고 글자를 만들게 하지 않는다
            ocrResult = googleOcr.read(image);
        } else {
            log.put("구글_건너뜀", "열쇠(GOOGLE_VISION_API_KEY)가 없음");
        }
        if (ocrResult != null) {
            // 입고·출고 같은 기준 하나(2026-12-21). 그때 쓴 OCR과 기준을 함께 남겨 기준이 바뀌어도 왜 막았는지 보이게 한다
            int minPercent = settings.getInt(SettingKey.OCR_MIN_CONFIDENCE);
            log.put("OCR", Map.of("엔진", GOOGLE, "초", ocrResult.seconds(), "평균자신감", ocrResult.avgScore(),
                    "기준_자신감", minPercent / 100.0, "줄", ocrResult.lines()));
            if (!ocrResult.tableLines().isEmpty()) {
                log.put("표_선을_1로_읽은_자리", ocrResult.tableLines());
            }
            if (ocrResult.lines().isEmpty() || ocrResult.avgScore() * 100 < minPercent) {
                log.put("판정", "글자 못 읽음");
                return ReadResult.retake(settings.get(SettingKey.RETAKE_UNREADABLE), toJson(log));
            }
            prompt = settings.get(SettingKey.AI_OCR_READ_PROMPT) + "\n\nOCR 글자 줄:\n" + ocrText(ocrResult);
        }

        byte[] aiImage = PhotoQuality.shrinkJpeg(image);
        String dataUrl = "data:" + (aiImage == image ? contentType : "image/jpeg") + ";base64,"
                + Base64.getEncoder().encodeToString(aiImage);
        Map<String, Object> message = Map.of("role", "user", "content", List.of(
                Map.of("type", "text", "text", prompt),
                Map.of("type", "image_url", "image_url", Map.of("url", dataUrl))));
        String content = call(message, settings.getInt(SettingKey.AI_READ_MAX_TOKENS));
        log.put("AI응답", content);
        ReadResult result = parser.parseRead(content);
        if (ocrResult != null) {
            OcrTextGuard.Guarded guarded = OcrTextGuard.apply(result, ocrResult.lines(),
                    direction == Direction.OUT);
            if (!guarded.changes().isEmpty()) {
                log.put("OCR로_맞춘_칸", guarded.changes());
            }
            result = guarded.result();
            String severalReason = severalVehiclesUnsplit(direction, ocrResult, result, log);
            if (severalReason != null) {
                return ReadResult.retake(severalReason, toJson(log));
            }
            if (direction == Direction.OUT) {
                QuantityFromName.Split split = QuantityFromName.apply(result, ocrResult.lines());
                if (!split.changes().isEmpty()) {
                    log.put("품명에서_나눈_칸", split.changes());
                }
                result = split.result();
            } else {
                CodeResolver resolver = new CodeResolver(snapshotLoader.load());
                PartNoColumn.Applied column = PartNoColumn.apply(result, ocrResult.lines(), resolver::isRegisteredPartNo);
                if (!column.changes().isEmpty()) {
                    log.put("옆_칸_글자를_정리한_칸", column.changes());
                }
                result = readCells(original == null ? image : original, ocrResult, column.result(), resolver, log);
            }
        }
        // OCR 검사를 거친 금액으로 계산해야 AI가 쓴 숫자를 그대로 나누지 않는다(2026-12-18)
        UnitPriceFromAmount.Filled filled = UnitPriceFromAmount.apply(result);
        if (!filled.changes().isEmpty()) {
            log.put("금액으로_계산한_단가", filled.changes());
        }
        result = filled.result();
        if (ocrResult != null && direction == Direction.OUT) {
            result = readAgain(image, ocrResult, result, log);
        }
        return new ReadResult(result.docType(), result.vendor(), result.plate(), result.rawDate(), result.outcome(),
                result.failReason(), result.lines(), toJson(log), null);
    }

    /**
     * 입고 서류의 칸만 원본에서 잘라 다시 읽는다. 처음 결과만으로도 서류는 만들 수 있으므로,
     * 다시 읽기가 실패해도 판독 실패로 만들지 않고 이유만 로그에 남긴다.
     */
    private ReadResult readCells(byte[] original, OcrResult first, ReadResult result, CodeResolver resolver,
                                 Map<String, Object> log) {
        try {
            BufferedImage photo = ImageIO.read(new ByteArrayInputStream(original));
            if (photo == null) {
                return result;
            }
            CellReading.Applied applied = CellReading.apply(result, first, photo, googleOcr::readCells,
                    resolver::isRegisteredPartNo);
            if (!applied.log().isEmpty()) {
                log.put("칸만_다시_읽기", applied.log());
            }
            return applied.result();
        } catch (Exception e) {
            log.put("칸만_다시_읽기", Map.of("실패", String.valueOf(e.getMessage()), "처리", "처음에 읽은 글자만 씀"));
            return result;
        }
    }

    /**
     * 못 읽은 칸이 남은 출고 사진을 다른 크기로 한 번 더 읽는다. 첫 번째 결과만으로도 서류는 만들 수 있으므로,
     * 두 번째 읽기가 실패해도 판독 실패로 만들지 않고 이유만 로그에 남긴다.
     */
    private ReadResult readAgain(byte[] image, OcrResult first, ReadResult result, Map<String, Object> log) {
        CodeResolver resolver = new CodeResolver(snapshotLoader.load());
        byte[] other = SecondReading.needed(result, resolver::isRegisteredName) ? PhotoQuality.otherSize(image) : null;
        if (other == null) {
            return result;
        }
        try {
            OcrResult second = googleOcr.read(other);
            SecondReading.Applied applied = SecondReading.apply(result, first, second, resolver::isRegisteredName);
            log.put("두_번째_읽기", Map.of("초", second.seconds(), "줄", second.lines(), "가져온_칸", applied.changes()));
            return applied.result();
        } catch (RuntimeException e) {
            log.put("두_번째_읽기", Map.of("실패", String.valueOf(e.getMessage()), "처리", "첫 번째에 읽은 글자만 씀"));
            return result;
        }
    }

    /**
     * 출고 서류에 등록 차량이 두 대 이상 적혀 있는데 AI가 품목에 번호를 한 종류 이하로만 적었으면 다시 찍게 한다(그 문장을 돌려줌).
     * 품목마다 차량번호를 받아 차량마다 서류를 나누게 되어(2026-12-21) 두 대라는 것만으로는 막지 않는다.
     * 다만 AI가 번호를 빠뜨리면 여러 차량의 부품이 한 차량 서류에 몰리므로, 그때만 예전처럼 나눠 찍게 하는 안전장치다.
     * 차량 수는 AI 말이 아니라 OCR 글자에서 센다(HeaderMatcher.vehiclesIn: 등록된 차량과 맞는 번호만).
     */
    private String severalVehiclesUnsplit(Direction direction, OcrResult ocrResult, ReadResult result,
                                          Map<String, Object> log) {
        if (direction != Direction.OUT) {
            return null;
        }
        List<String> plates = headerMatcher.vehiclesIn(ocrResult.lines().stream().map(OcrResult.Line::text).toList())
                .stream().map(Vehicle::getPlateNo).toList();
        if (plates.size() < 2) {
            return null;
        }
        // 번호가 적힌 줄의 종류. 알아볼 수 없어 비운 번호(null)도 한 종류로 센다
        Set<String> written = new LinkedHashSet<>();
        for (ReadResult.Line line : result.lines()) {
            if (line.newVehicle()) {
                written.add(line.rawPlate() == null ? "(알아볼 수 없는 번호)" : Texts.normalize(line.rawPlate()));
            }
        }
        if (written.size() > 1) {
            return null;
        }
        log.put("판정", "차량 두 대 이상");
        log.put("찾은_차량", plates);
        log.put("품목의_차량번호", List.copyOf(written));
        return settings.get(SettingKey.RETAKE_SEVERAL_VEHICLES);
    }

    /**
     * ① 사진 상태 판정. 잰 숫자와 그때 기준을 로그에 남기고, 걸리면 그 이유를 돌려준다.
     * 자바가 열지 못하는 형식(WEBP 등)은 판정을 건너뛰고 읽기로 넘어간다(정비원 화면은 JPEG로 올린다).
     */
    private PhotoQuality.Problem checkPhoto(byte[] image, Map<String, Object> log) {
        BufferedImage photo;
        try {
            photo = ImageIO.read(new ByteArrayInputStream(image));
        } catch (Exception e) {
            photo = null;
        }
        if (photo == null) {
            log.put("사진상태", "사진을 열지 못해 판정 건너뜀");
            return null;
        }
        PhotoQuality.Measure m = PhotoQuality.measure(photo);
        PhotoQuality.Thresholds t = new PhotoQuality.Thresholds(settings.getInt(SettingKey.PHOTO_BLUR_MIN),
                settings.getInt(SettingKey.PHOTO_DARK_MIN), settings.getInt(SettingKey.PHOTO_MIN_LONG_SIDE));
        PhotoQuality.Problem problem = PhotoQuality.judge(m, t);
        Map<String, Object> state = new LinkedHashMap<>();
        state.put("선명도", Math.round(m.sharpness() * 10) / 10.0);
        state.put("밝기", Math.round(m.brightness() * 10) / 10.0);
        state.put("긴변", m.longSide());
        state.put("기준", Map.of("흐림_선명도", t.blurMin(), "어두움_밝기", t.darkMin(), "작은사진_긴변", t.minLongSide()));
        log.put("사진상태", state);
        if (problem != null) {
            log.put("판정", problem.name());
        }
        return problem;
    }

    private static SettingKey retakeKey(PhotoQuality.Problem problem) {
        return switch (problem) {
            case SMALL -> SettingKey.RETAKE_SMALL;
            case DARK -> SettingKey.RETAKE_DARK;
            case BLURRY -> SettingKey.RETAKE_BLURRY;
        };
    }

    /** AI에 넘기는 OCR 글자: 한 줄에 "글자 [x1, y1, x2, y2]". 위치로 같은 줄·같은 열을 알아보게 한다 */
    private static String ocrText(OcrResult r) {
        StringBuilder sb = new StringBuilder();
        for (OcrResult.Line l : r.lines()) {
            if (l.text() != null && !l.text().isBlank()) {
                sb.append(l.text()).append(' ').append(l.box()).append('\n');
            }
        }
        return sb.toString();
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception e) {
            return String.valueOf(value);
        }
    }

    @Override
    public Recommendation recommend(String rawName, List<String> kindNames) {
        String text = settings.get(SettingKey.AI_RECOMMEND_PROMPT)
                + "\n부품종류 목록: " + String.join(", ", kindNames)
                + "\n원문품명: " + rawName;
        String content = call(Map.of("role", "user", "content", text),
                settings.getInt(SettingKey.AI_RECOMMEND_MAX_TOKENS));
        return new Recommendation(parser.parseRecommend(content), content);
    }

    private String call(Map<String, Object> message, int maxTokens) {
        String baseUrl = settings.get(SettingKey.AI_BASE_URL);
        if (Texts.isBlank(baseUrl)) {
            throw new IllegalStateException("AI 주소(ai.base_url)가 설정되지 않았습니다.");
        }
        Map<String, Object> body = Map.of(
                "model", settings.get(SettingKey.AI_MODEL),
                "messages", List.of(message),
                "max_tokens", maxTokens,
                "temperature", 0,
                // 생각 과정 출력을 끈다(/no_think와 같은 뜻). 응답을 JSON 하나로 받기 위함
                "chat_template_kwargs", Map.of("enable_thinking", false));
        Duration timeout = Duration.ofSeconds(settings.getInt(SettingKey.AI_TIMEOUT_SECONDS));
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build());
        factory.setReadTimeout(timeout);
        RestClient client = RestClient.builder().requestFactory(factory).baseUrl(stripSlash(baseUrl)).build();
        String apiKey = props.ai() == null ? null : props.ai().apiKey();
        String response = client.post().uri("/chat/completions")
                .contentType(MediaType.APPLICATION_JSON)
                .headers(h -> {
                    if (!Texts.isBlank(apiKey)) {
                        h.setBearerAuth(apiKey);
                    }
                    // ngrok 무료 주소의 안내 페이지를 건너뛴다
                    h.set("ngrok-skip-browser-warning", "true");
                })
                .body(body)
                .retrieve()
                .body(String.class);
        try {
            JsonNode root = objectMapper.readTree(response);
            String content = root.path("choices").path(0).path("message").path("content").asText(null);
            if (content == null) {
                throw new IllegalStateException("AI 응답에 내용이 없습니다.");
            }
            return content;
        } catch (IllegalStateException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException("AI 응답을 읽지 못했습니다.", e);
        }
    }

    private static String stripSlash(String url) {
        String u = url.trim();
        return u.endsWith("/") ? u.substring(0, u.length() - 1) : u;
    }
}
