package com.jeju.inventory.reading;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jeju.inventory.document.Direction;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.support.TestDatabaseConfig;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;

/**
 * 실제 구글 Vision + 실제 AI(Cloudflare 등)로 사진 한 장을 판독 엔진에 통과시켜 보는 확인 도구.
 * 평소 시험에서는 돌지 않고, 사진을 줄 때만 돈다. 시험용 DB(내장)에만 설정을 쓰므로 개발 DB는 그대로다.
 * API 키는 backend/data/ai.env(APP_AI_API_KEY)에서 읽는다. 주소에 들어가는 계정 ID는 공개 저장소라 명령에서 넘긴다.
 * 구글 열쇠는 같은 파일의 GOOGLE_VISION_API_KEY 줄에서 읽고(2026-12-21, OCR 서버 대신), 결과 파일에는 남기지 않는다.
 * 입고·출고는 -Dreal.direction=IN|OUT(기본 IN).
 * <pre>
 * ./mvnw -o test -Dtest=RealOcrReadCheckTest -Dreal.photo="사진.jpg" \
 *   -Dreal.ai="https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT_ID/ai/v1" -Dreal.model=@cf/qwen/qwen3.8-27b
 * </pre>
 */
@EnabledIfSystemProperty(named = "real.photo", matches = ".+")
@SpringBootTest
@ActiveProfiles("test")
@Import(TestDatabaseConfig.class)
class RealOcrReadCheckTest {

    @Autowired
    private OpenAiReadingEngine engine;
    @Autowired
    private GoogleVisionOcrClient googleOcr;
    @Autowired
    private JdbcClient jdbc;
    @Autowired
    private ObjectMapper json;

    @AfterEach
    void restore() {
        for (SettingKey k : new SettingKey[]{SettingKey.AI_BASE_URL, SettingKey.AI_MODEL}) {
            set(k, k.defaultValue());
        }
        googleOcr.useKeySource(null);
    }

    @Test
    void 사진_한_장을_실제로_판독한다() throws Exception {
        googleOcr.useKeySource(() -> envFileValue("GOOGLE_VISION_API_KEY"));
        set(SettingKey.AI_BASE_URL, System.getProperty("real.ai"));
        set(SettingKey.AI_MODEL, System.getProperty("real.model"));
        Path photo = Path.of(System.getProperty("real.photo"));
        long start = System.nanoTime();
        Direction direction = Direction.valueOf(System.getProperty("real.direction", "IN").toUpperCase());
        ReadResult r = engine.read(direction, Files.readAllBytes(photo), "image/jpeg");
        double seconds = (System.nanoTime() - start) / 1e9;

        // 콘솔은 한글이 깨질 수 있어 결과를 UTF-8 파일로 남긴다: target/real-check/<사진 이름>.json
        var out = json.createObjectNode();
        out.put("사진", photo.getFileName().toString());
        out.put("초", Math.round(seconds * 10) / 10.0);
        out.set("판독결과", json.valueToTree(new java.util.LinkedHashMap<>(java.util.Map.of(
                "다시찍기", String.valueOf(r.retakeReason()), "판독상태", String.valueOf(r.outcome()),
                "사유", String.valueOf(r.failReason()), "문서종류", String.valueOf(r.docType()),
                "거래처", String.valueOf(r.vendor()), "차량번호", String.valueOf(r.plate()),
                "일자", String.valueOf(r.rawDate()), "품목", r.lines()))));
        out.set("판독로그", json.readTree(r.raw()));
        Path dir = Files.createDirectories(Path.of("target", "real-check"));
        String name = photo.getFileName().toString().replaceAll("\\.[^.]+$", "") + ".json";
        Files.writeString(dir.resolve(name), json.writerWithDefaultPrettyPrinter().writeValueAsString(out));
    }

    /** backend/data/ai.env의 "이름=값" 줄. 없으면 빈 값(그러면 엔진이 구글을 건너뛰고 판독 로그에 남긴다) */
    private static String envFileValue(String name) {
        try {
            for (String line : Files.readAllLines(Path.of("data", "ai.env"))) {
                String t = line.trim();
                if (t.startsWith(name + "=")) {
                    return t.substring(name.length() + 1).trim();
                }
            }
        } catch (java.io.IOException e) {
            return "";
        }
        return "";
    }

    private void set(SettingKey key, String value) {
        jdbc.sql("UPDATE settings SET value = :v WHERE key = :k").param("v", value).param("k", key.key()).update();
    }
}
