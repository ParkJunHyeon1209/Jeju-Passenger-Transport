package com.jeju.inventory.reading;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * OCR 서버(scripts/ocr/ocr_server.py, PaddleOCR) 호출. 사진을 보내면 글자 줄(글자·자신감·위치)을 받는다.
 * 주소는 설정 ocr.base_url. 비어 있으면 OCR을 쓰지 않는다(판독 엔진이 AI에 사진만 보냄).
 */
@Component
@RequiredArgsConstructor
public class OcrClient {

    private final SettingService settings;
    private final ObjectMapper objectMapper;

    /**
     * OCR 결과.
     *
     * @param avgScore 줄마다 자신감(0~1)의 평균. 낮으면 사진을 알아보기 어렵다는 뜻
     */
    public record OcrResult(double seconds, List<Integer> size, double avgScore, List<Line> lines) {
    }

    /** 글자 줄 하나. box는 사진 안 위치 [x1, y1, x2, y2] */
    public record Line(String text, double score, List<Integer> box) {
    }

    public boolean enabled() {
        return !Texts.isBlank(settings.get(SettingKey.OCR_BASE_URL));
    }

    public OcrResult read(byte[] image) {
        String baseUrl = settings.get(SettingKey.OCR_BASE_URL).trim();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build());
        factory.setReadTimeout(Duration.ofSeconds(settings.getInt(SettingKey.OCR_TIMEOUT_SECONDS)));
        String body = RestClient.builder().requestFactory(factory)
                .baseUrl(baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl).build()
                .post().uri("/ocr")
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                // 이 기준보다 자신감이 낮으면 OCR 서버가 사진을 돌려 다시 읽는다. 다시 찍기 판정과 같은 설정값을 쓰게 함께 보낸다
                .header("X-Min-Confidence-Percent", settings.get(SettingKey.OCR_MIN_CONFIDENCE))
                .body(image)
                .retrieve()
                .body(String.class);
        try {
            return objectMapper.readValue(body, OcrResult.class);
        } catch (Exception e) {
            throw new IllegalStateException("OCR 응답을 읽지 못했습니다.", e);
        }
    }
}
