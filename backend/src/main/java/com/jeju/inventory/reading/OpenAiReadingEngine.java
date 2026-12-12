package com.jeju.inventory.reading;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.document.Direction;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * OpenAI 호환 AI 서버 판독기(PRD 9장 라). 엔드포인트 {ai.base_url}/chat/completions.
 * 주소·모델·토큰·프롬프트는 설정값, API 키는 환경변수 APP_AI_API_KEY 로 받는다(키는 Git·DB에 두지 않는다).
 */
@Component
@RequiredArgsConstructor
public class OpenAiReadingEngine implements ReadingEngine {

    private final SettingService settings;
    private final AppProperties props;
    private final ReadingResultParser parser;
    private final ObjectMapper objectMapper;

    @Override
    public ReadMode mode() {
        return ReadMode.AI;
    }

    @Override
    public ReadResult read(Direction direction, byte[] image, String contentType) {
        String dataUrl = "data:" + contentType + ";base64," + Base64.getEncoder().encodeToString(image);
        Map<String, Object> message = Map.of("role", "user", "content", List.of(
                Map.of("type", "text", "text", settings.get(SettingKey.AI_READ_PROMPT)),
                Map.of("type", "image_url", "image_url", Map.of("url", dataUrl))));
        String content = call(message, settings.getInt(SettingKey.AI_READ_MAX_TOKENS));
        return parser.parseRead(content);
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
