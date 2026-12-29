package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.reading.GoogleVisionOcrClient;
import com.jeju.inventory.reading.PhotoQuality;
import com.jeju.inventory.reading.ReadResult;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.support.ApiTest;
import com.sun.net.httpserver.HttpServer;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;

/**
 * 사진 상태 판정 → OCR(구글 Vision) → AI(칸 나누기) → OCR 글자로 맞추기, 그리고 "다시 찍어 주세요"(V4 retake_reason).
 * 구글과 AI 서버는 이 시험 안에서 띄운 가짜 서버가 대신한다(네트워크·무료 한도를 쓰지 않음).
 * 완료 조건 한 줄 = 확인 한 줄: DB에 남은 값과 정비원 API 응답을 함께 본다.
 */
class RetakeAndOcrReadingTest extends ApiTest {

    private static final List<SettingKey> TOUCHED = List.of(SettingKey.READING_MODE, SettingKey.AI_BASE_URL,
            SettingKey.OCR_MIN_CONFIDENCE, SettingKey.OCR_GOOGLE_URL);
    private static final String GOOGLE_KEY = "test-google-key";
    /** 칸 나누기 지시문에 더한 문장(2026-12-18). V6이 개발 DB에 넣는 문장과 글자 하나까지 같아야 한다 */
    private static final String QUANTITY_SPLIT = "한 줄에 품명과 수량이 붙어 있으면(예: 사이드 미러 1, 브레이크 패드앞 2개, "
            + "기어오일 6L) 줄 끝의 숫자는 수량 칸에, 그 앞의 글자만 원문품명에 씁니다. 수량 뒤의 단위(개·EA·L)는 원문품명에 넣지 않습니다. ";
    /** 작업 내용·고장 증상 줄을 품목에서 빼는 문장(2026-12-18). V7이 개발 DB에 넣는 문장과 같아야 한다 */
    private static final String SKIP_WORK_LINES = "정비일지·메모에서 작업 내용이나 고장 증상(예: 감속기 오일 교환, 사이드 미러 파손, "
            + "출입문 작동 불량)처럼 쓴 부품과 수량이 아닌 줄은 품목에 넣지 않습니다. ";
    /** 영수증 금액을 단가 칸이 아닌 금액 칸에 쓰게 하는 문장(2026-12-18). V8이 개발 DB에 넣는 문장과 같아야 한다 */
    private static final String LINE_AMOUNT = "줄마다 금액(수량×단가) 칸이 있으면 그 숫자를 금액에 씁니다. "
            + "단가 칸 없이 금액만 적힌 서류(영수증 등)는 금액에만 쓰고 단가는 null로 둡니다. 직접 나누어 계산하지 않습니다. ";

    @Autowired
    private DocumentRegistrationService registration;
    @Autowired
    private DocumentReadApplier applier;
    @Autowired
    private GoogleVisionOcrClient googleOcr;
    private final AtomicReference<String> googleAnswer = new AtomicReference<>();
    private final AtomicReference<String> secondAnswer = new AtomicReference<>();
    private final AtomicReference<String> googleKeySent = new AtomicReference<>();
    private final AtomicInteger googleStatus = new AtomicInteger(200);
    private final AtomicInteger googleCalls = new AtomicInteger();

    private HttpServer fake;
    private final AtomicReference<String> aiContent = new AtomicReference<>();
    private final AtomicReference<String> aiRequest = new AtomicReference<>();
    private final AtomicInteger aiCalls = new AtomicInteger();

    @BeforeEach
    void startFakeServers() throws Exception {
        fake = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        fake.createContext("/v1/chat/completions", ex -> {
            aiCalls.incrementAndGet();
            aiRequest.set(new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            reply(ex, json.writeValueAsString(Map.of("choices",
                    List.of(Map.of("message", Map.of("content", aiContent.get()))))));
        });
        fake.createContext("/v1/images:annotate", ex -> {
            googleCalls.incrementAndGet();
            googleKeySent.set(ex.getRequestHeaders().getFirst("X-goog-api-key"));
            ex.getRequestBody().readAllBytes();
            // secondAnswer가 있으면 두 번째 부름(다른 크기로 한 번 더 읽기)에만 그 답을 준다. "실패"면 오류를 준다
            String second = googleCalls.get() == 2 ? secondAnswer.get() : null;
            reply(ex, "실패".equals(second) ? 500 : googleStatus.get(), second == null ? googleAnswer.get()
                    : "실패".equals(second) ? "{\"error\":{\"message\":\"잠시 멈춤\"}}" : second);
        });
        fake.start();
        String base = "http://127.0.0.1:" + fake.getAddress().getPort();
        setting(SettingKey.READING_MODE, "AI");
        setting(SettingKey.AI_BASE_URL, base + "/v1");
        setting(SettingKey.OCR_GOOGLE_URL, base + "/v1");
        // 입고·출고 모두 구글로 읽는다(2026-12-21). 열쇠가 없을 때는 그 시험에서 null로 바꾼다
        googleOcr.useKeySource(() -> GOOGLE_KEY);
        googleAnswer.set(google(0.97, "한라부품상사", "후미등", "92401-E130", "1", "61,200"));
        aiContent.set("""
                ```json
                {"문서종류":"거래명세서","거래처":"한라부품상사","차량번호":"","일자":"2026-12-02","판독상태":"성공",
                 "품목":[{"원문품명":"후미등","품번":"92401-E130","수량":1,"단가":61200}]}
                ```""");
    }

    @AfterEach
    void stopFakeServers() {
        fake.stop(0);
        TOUCHED.forEach(k -> setting(k, k.defaultValue()));
        googleOcr.useKeySource(null);
    }

    // ───── 단가 칸 없이 금액만 적힌 영수증(2026-12-18) ─────

    @Test
    void 금액만_적힌_영수증은_금액을_수량으로_나눈_값이_단가로_저장되고_근거가_판독_로그에_남는다() throws Exception {
        googleAnswer.set(google(0.97, "영수증", "신제주부품", "2026-12-18 09:42", "품명", "수량", "금액",
                "캐빈필터", "2", "19,800", "브레이크 오일 1L", "3", "27,000", "합계(부가세 포함)", "46,800"));
        aiContent.set("""
                {"문서종류":"영수증","거래처":"신제주부품","일자":"2026-12-18","판독상태":"성공",
                 "품목":[{"원문품명":"캐빈필터","수량":2,"단가":null,"금액":19800},
                         {"원문품명":"브레이크 오일 1L","수량":3,"단가":null,"금액":27000}]}""");
        long id = registerPhoto(mechanic(), "IN", jpeg(page(1600, 1100)));

        assertThat(count("""
                SELECT COUNT(*) FROM document_items WHERE document_id = %d
                  AND ((line_no = 1 AND quantity = 2 AND unit_price = 9900)
                    OR (line_no = 2 AND quantity = 3 AND unit_price = 9000))""".formatted(id))).isEqualTo(2);
        assertThat(aiRaw(id).at("/금액으로_계산한_단가/0/계산").asText()).isEqualTo("19800 ÷ 2 = 9900");
        assertThat(aiRaw(id).at("/금액으로_계산한_단가/1/계산").asText()).isEqualTo("27000 ÷ 3 = 9000");
    }

    @Test
    void 단가가_적힌_거래명세서는_그대로_단가가_저장되고_계산_기록이_없다() throws Exception {
        long id = registerPhoto(mechanic(), "IN", jpeg(page(1600, 1100))); // 기본: 후미등 1개 단가 61,200
        assertThat(count("SELECT COUNT(*) FROM document_items WHERE document_id = %d AND unit_price = 61200"
                .formatted(id))).isEqualTo(1);
        assertThat(aiRaw(id).has("금액으로_계산한_단가")).isFalse();
    }

    // ───── 입고·출고 모두 구글 Vision으로 읽기(출고 2026-12-18, 입고 2026-12-21) ─────

    @Test
    void 입고와_출고_서류를_모두_구글로_읽고_같은_기준_75를_쓴다() throws Exception {
        googleAnswer.set(google(0.98, "2026.12.18", "79아3105", "브레이크 패드앞 2개"));
        MockHttpSession mech = mechanic();

        long out = registerPhoto(mech, "OUT", jpeg(page(1600, 1100)));
        assertThat(googleCalls.get()).isEqualTo(1);
        assertThat(googleKeySent.get()).isEqualTo(GOOGLE_KEY); // 열쇠는 주소가 아니라 머리글로
        assertThat(aiRequest.get()).contains("OCR 글자 줄").contains("브레이크 패드앞 2개");
        JsonNode log = aiRaw(out);
        assertThat(log.at("/OCR/엔진").asText()).isEqualTo("구글 Vision");
        assertThat(log.at("/OCR/기준_자신감").asDouble()).isEqualTo(0.75);
        assertThat(log.at("/OCR/줄")).hasSize(3);
        assertThat(log.toString()).doesNotContain(GOOGLE_KEY); // 열쇠는 판독 로그에 남지 않는다
        assertThat(read(mech, "/api/documents/mine/" + out).get("readStatus").asText()).isEqualTo("DONE");

        // 입고도 구글과 같은 기준으로 읽는다(예전에는 PaddleOCR과 기준 86)
        googleAnswer.set(google(0.97, "한라부품상사", "후미등", "92401-E130", "1", "61,200"));
        long in = registerPhoto(mech, "IN", jpeg(page(1600, 1100)));
        // 입고는 품번·품명 칸만 다섯 가지로 잘라 다시 읽는다(CellReading): 출고 1번 + 입고 1번 + 10번
        assertThat(googleCalls.get()).isEqualTo(12);
        assertThat(aiRaw(in).at("/칸만_다시_읽기/다시_읽은_칸").asInt()).isPositive();
        assertThat(aiRaw(in).at("/OCR/엔진").asText()).isEqualTo("구글 Vision");
        assertThat(aiRaw(in).at("/OCR/기준_자신감").asDouble()).isEqualTo(0.75);
        assertThat(read(mech, "/api/documents/mine/" + in).get("readStatus").asText()).isEqualTo("DONE");
    }

    @Test
    void 구글로_읽은_서류는_입고_출고_모두_기준_75로_다시_찍기를_정한다() throws Exception {
        MockHttpSession mech = mechanic();

        // 예전 PaddleOCR 기준 86보다 낮아도 75 이상이면 읽는다(실제 사진 9장 중 가장 낮은 81이 막히지 않게)
        googleAnswer.set(google(0.81, "2026.12.18", "브레이크 패드앞 2개"));
        long ok = registerPhoto(mech, "OUT", jpeg(page(1600, 1100)));
        assertThat(read(mech, "/api/documents/mine/" + ok).get("readStatus").asText()).isEqualTo("DONE");

        googleAnswer.set(google(0.70, "2026.12.18", "브레이크 패드앞 2개"));
        int aiBefore = aiCalls.get();
        for (String direction : List.of("OUT", "IN")) {
            long low = registerPhoto(mech, direction, jpeg(page(1600, 1100)));
            assertThat(read(mech, "/api/documents/mine/" + low).get("retakeReason").asText()).as(direction)
                    .isEqualTo(SettingKey.RETAKE_UNREADABLE.defaultValue());
            assertThat(aiRaw(low).get("판정").asText()).as(direction).isEqualTo("글자 못 읽음");
        }
        assertThat(aiCalls.get()).isEqualTo(aiBefore);

        // 관리자가 기준을 바꾸면 그 값으로 판정하고, 그때 기준이 로그에 남는다
        setting(SettingKey.OCR_MIN_CONFIDENCE, "65");
        long relaxed = registerPhoto(mech, "IN", jpeg(page(1600, 1100)));
        assertThat(read(mech, "/api/documents/mine/" + relaxed).get("readStatus").asText()).isEqualTo("DONE");
        assertThat(aiRaw(relaxed).at("/OCR/기준_자신감").asDouble()).isEqualTo(0.65);
    }

    @Test
    void 구글이_실패하면_다른_OCR로_넘기지_않고_판독_실패로_남으며_이유가_보인다() throws Exception {
        googleStatus.set(429);
        googleAnswer.set("{\"error\":{\"code\":429,\"message\":\"Quota exceeded\"}}");
        MockHttpSession mech = mechanic();
        for (String direction : List.of("IN", "OUT")) {
            long id = registerPhoto(mech, direction, jpeg(page(1600, 1100)));
            JsonNode doc = read(mech, "/api/documents/mine/" + id);
            assertThat(doc.get("readStatus").asText()).as(direction).isEqualTo("FAILED");
            assertThat(doc.get("readError").asText()).as(direction).startsWith("판독 실패").contains("429")
                    .contains("Quota exceeded");
            assertThat(doc.get("retakeReason").isNull()).as(direction).isTrue(); // 사진 탓이 아니라 다시 찍기가 아니다
        }
        assertThat(aiCalls.get()).isZero(); // OCR 글자 없이 AI가 사진만 보고 글자를 만들지 않는다
    }

    /** 다시 읽기가 실패하면 앞서 읽은 줄이 지워지는데 무엇이 있었는지 이력에 없었다(기능 시험 문제-5) */
    @Test
    void 다시_읽기가_실패해도_지운_줄이_수정이력에_남는다() throws Exception {
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "IN", jpeg(page(1600, 1100))); // 후미등 1개 단가 61,200
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        googleStatus.set(429);
        MockHttpSession admin = admin();
        reread(admin, id);

        JsonNode doc = read(admin, "/api/documents/" + id);
        assertThat(doc.get("readStatus").asText()).isEqualTo("FAILED");
        assertThat(doc.get("items").toString()).doesNotContain("후미등");
        assertRemovedLineLogged(id);

        // 실패한 채로 다시 읽어 성공해도 원래 줄의 이력은 한 번뿐이다
        googleStatus.set(200);
        reread(admin, id);
        assertThat(read(admin, "/api/documents/" + id).get("readStatus").asText()).isEqualTo("DONE");
        assertRemovedLineLogged(id);
    }

    @Test
    void 다시_읽기가_다시_찍기로_판정돼도_지운_줄이_수정이력에_남는다() throws Exception {
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "IN", jpeg(page(1600, 1100)));
        googleAnswer.set(google(0.70, "한라부품상사", "후미등"));
        call(post("/api/documents/mine/" + id + "/reread"), mech, Map.of(), 200);
        readingJobRunner.runPendingNow();
        assertThat(read(mech, "/api/documents/mine/" + id).get("retakeReason").isNull()).isFalse();
        assertRemovedLineLogged(id);
    }

    @Test
    void 처음_읽기가_실패하면_지운_줄_이력은_없다() throws Exception {
        googleStatus.set(429);
        long id = registerPhoto(mechanic(), "IN", jpeg(page(1600, 1100)));
        assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'ITEM_DELETE'"
                .formatted(id))).isZero();
    }

    private void reread(MockHttpSession admin, long id) throws Exception {
        long version = read(admin, "/api/documents/" + id).get("version").asLong();
        call(post("/api/documents/" + id + "/reread"), admin, Map.of("version", version), 200);
        readingJobRunner.runPendingNow();
    }

    private void assertRemovedLineLogged(long id) {
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'ITEM_DELETE'
                  AND detail->>'원문품명' = '후미등' AND (detail->>'수량')::numeric = 1
                  AND (detail->>'단가')::numeric = 61200 AND detail->>'작업' = '다시 읽기'
                  AND user_id IS NOT NULL""".formatted(id))).isEqualTo(1);
    }

    @Test
    void 구글에_연결되지_않아도_판독_실패로_남는다_다시_찍기가_아니다() throws Exception {
        setting(SettingKey.OCR_GOOGLE_URL, "http://127.0.0.1:1");
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "IN", jpeg(page(1600, 1100)));
        JsonNode doc = read(mech, "/api/documents/mine/" + id);
        assertThat(doc.get("readStatus").asText()).isEqualTo("FAILED");
        assertThat(doc.get("readError").asText()).startsWith("판독 실패");
        assertThat(doc.get("retakeReason").isNull()).isTrue();
        assertThat(aiCalls.get()).isZero();
    }

    @Test
    void 구글_열쇠가_없으면_구글을_부르지_않고_예전처럼_AI가_사진만_보고_읽는다() throws Exception {
        googleOcr.useKeySource(() -> "");
        MockHttpSession mech = mechanic();
        for (String direction : List.of("IN", "OUT")) {
            long id = registerPhoto(mech, direction, jpeg(page(1600, 1100)));
            assertThat(aiRaw(id).get("구글_건너뜀").asText()).as(direction).contains("GOOGLE_VISION_API_KEY");
            assertThat(aiRaw(id).has("OCR")).as(direction).isFalse();
            assertThat(aiRequest.get()).as(direction).doesNotContain("OCR 글자 줄");
            assertThat(read(mech, "/api/documents/mine/" + id).get("readStatus").asText()).as(direction)
                    .isEqualTo("DONE");
        }
        assertThat(googleCalls.get()).isZero();
    }

    @Test
    void 구글이_품명과_수량을_한_줄로_줘도_수량_칸으로_나뉜다() throws Exception {
        googleOcr.useKeySource(() -> GOOGLE_KEY);
        googleAnswer.set(google(0.95, "2026-12-08", "3106", "리덕션 기어오일 6L", "사이드 미러 1"));
        // 지시문대로 AI가 줄 끝 숫자를 수량 칸으로 나눴다고 하자
        aiContent.set(json.writeValueAsString(Map.of("문서종류", "정비일지", "차량번호", "3106", "일자", "2026-12-08",
                "판독상태", "성공", "품목", List.of(Map.of("원문품명", "리덕션 기어오일", "수량", 6),
                        Map.of("원문품명", "사이드 미러", "수량", 1)))));
        long id = registerPhoto(mechanic(), "OUT", jpeg(page(1600, 1100)));

        assertThat(aiRequest.get()).contains(QUANTITY_SPLIT).contains("사이드 미러 1");
        // 줄 안의 글자를 나눈 것이라 OCR 글자 맞추기가 품명·수량을 지우지 않는다
        assertThat(count("""
                SELECT COUNT(*) FROM document_items WHERE document_id = %d
                  AND ((line_no = 1 AND raw_name = '리덕션 기어오일' AND quantity = 6)
                    OR (line_no = 2 AND raw_name = '사이드 미러' AND quantity = 1))""".formatted(id))).isEqualTo(2);
        assertThat(aiRaw(id).has("OCR로_맞춘_칸")).isFalse();
    }

    @Test
    void 개발_DB에_저장된_예전_칸_나누기_지시문에도_V6_V7이_코드와_같은_문장을_넣는다() throws Exception {
        String now = SettingKey.AI_OCR_READ_PROMPT.defaultValue();
        assertThat(now).contains(QUANTITY_SPLIT).contains(SKIP_WORK_LINES);
        String v6 = migration("V6__ocr_prompt_quantity_split.sql");
        String v7 = migration("V7__ocr_prompt_skip_work_lines.sql");
        try {
            // 두 문장이 생기기 전 저장된 지시문 → V6, V7 차례로 실행하면 코드 기본값과 글자 하나까지 같다
            setting(SettingKey.AI_OCR_READ_PROMPT, now.replace(QUANTITY_SPLIT, "").replace(SKIP_WORK_LINES, ""));
            jdbc.sql(v6).update();
            jdbc.sql(v7).update();
            assertThat(storedPrompt()).isEqualTo(now);
            jdbc.sql(v6).update();
            jdbc.sql(v7).update();
            assertThat(storedPrompt()).isEqualTo(now); // 두 번 들어가지 않는다

            // V6만 실행된 개발 DB(2026-12-18 사용자 PC)에도 V7 문장만 더해진다
            setting(SettingKey.AI_OCR_READ_PROMPT, now.replace(SKIP_WORK_LINES, ""));
            jdbc.sql(v7).update();
            assertThat(storedPrompt()).isEqualTo(now);

            // 관리자가 고쳐 기준 문장이 없는 지시문은 그대로 둔다
            setting(SettingKey.AI_OCR_READ_PROMPT, "관리자가 직접 쓴 지시문");
            jdbc.sql(v6).update();
            jdbc.sql(v7).update();
            assertThat(storedPrompt()).isEqualTo("관리자가 직접 쓴 지시문");
        } finally {
            setting(SettingKey.AI_OCR_READ_PROMPT, now);
        }
    }

    @Test
    void 작업_내용_줄은_품목에_넣지_말라고_AI에_알리고_입고의_공임_줄은_그대로_남기라고_한다() throws Exception {
        googleOcr.useKeySource(() -> GOOGLE_KEY);
        googleAnswer.set(google(0.95, "2026-12-08", "3106", "감속기 오일 교환", "사이드 미러 1"));
        // 지시문대로 AI가 작업 내용 줄을 빼고 부품 줄만 돌려줬다고 하자
        aiContent.set(json.writeValueAsString(Map.of("문서종류", "정비일지", "차량번호", "3106", "일자", "2026-12-08",
                "판독상태", "성공", "품목", List.of(Map.of("원문품명", "사이드 미러", "수량", 1)))));
        long id = registerPhoto(mechanic(), "OUT", jpeg(page(1600, 1100)));

        assertThat(aiRequest.get()).contains(SKIP_WORK_LINES).contains("운반비·공임 같은 줄도 빼지 않습니다");
        assertThat(count("SELECT COUNT(*) FROM document_items WHERE document_id = %d".formatted(id))).isEqualTo(1);
        // 빠진 줄도 OCR 글자는 판독 로그에 남아 관리팀이 사진과 함께 볼 수 있다
        assertThat(aiRaw(id).at("/OCR/줄").toString()).contains("감속기 오일 교환");
    }

    @Test
    void 개발_DB에_저장된_예전_판독_지시문에도_V8이_코드와_같은_금액_문장을_넣는다() throws Exception {
        String v8 = migration("V8__read_prompt_line_amount.sql");
        // OCR을 쓸 때(칸 나누기)와 OCR 없이 AI가 사진만 읽을 때 지시문 둘 다
        for (SettingKey key : List.of(SettingKey.AI_OCR_READ_PROMPT, SettingKey.AI_READ_PROMPT)) {
            String now = key.defaultValue();
            assertThat(now).as(key.key()).contains(LINE_AMOUNT).contains(",\"금액\":0}]}");
            String before = now.replace(LINE_AMOUNT, "").replace("수량·단가·금액은", "수량과 단가는")
                    .replace(",\"금액\":0}]}", "}]}");
            try {
                setting(key, before);
                jdbc.sql(v8).update();
                assertThat(stored(key)).as(key.key()).isEqualTo(now);
                jdbc.sql(v8).update();
                assertThat(stored(key)).as(key.key()).isEqualTo(now); // 두 번 들어가지 않는다

                // 관리자가 고쳐 기준 문장이 없는 지시문은 그대로 둔다
                setting(key, "관리자가 직접 쓴 지시문");
                jdbc.sql(v8).update();
                assertThat(stored(key)).isEqualTo("관리자가 직접 쓴 지시문");
            } finally {
                setting(key, now);
            }
        }
    }

    private String stored(SettingKey key) {
        return jdbc.sql("SELECT value FROM settings WHERE key = :key").param("key", key.key())
                .query(String.class).single();
    }

    private String migration(String file) throws java.io.IOException {
        return new String(getClass().getResourceAsStream("/db/migration/" + file).readAllBytes(), StandardCharsets.UTF_8);
    }

    private String storedPrompt() {
        return jdbc.sql("SELECT value FROM settings WHERE key = 'ai.ocr_read_prompt'").query(String.class).single();
    }

    @Test
    void 개발_DB에_남은_PaddleOCR_기준_86은_V9가_구글_기준으로_바꾸고_안_쓰는_설정_줄은_지운다() throws Exception {
        String v9 = migration("V9__ocr_google_only.sql");
        List<String> gone = List.of("ocr.base_url", "ocr.outbound_engine", "ocr.outbound_min_confidence_percent");
        try {
            // 2026-12-20까지 쓰던 개발 DB: PaddleOCR 기준 86, 출고 구글 기준 75, OCR 서버 주소가 저장돼 있다
            putSetting("ocr.base_url", "http://127.0.0.1:8866");
            putSetting("ocr.outbound_engine", "GOOGLE");
            putSetting("ocr.outbound_min_confidence_percent", "75");
            setting(SettingKey.OCR_MIN_CONFIDENCE, "86");
            jdbc.sql(v9).update();
            assertThat(stored(SettingKey.OCR_MIN_CONFIDENCE)).isEqualTo("75");
            assertThat(count("SELECT COUNT(*) FROM settings WHERE key IN ('%s')".formatted(String.join("','", gone))))
                    .isZero();
            jdbc.sql(v9).update();
            assertThat(stored(SettingKey.OCR_MIN_CONFIDENCE)).isEqualTo("75"); // 두 번 실행해도 같다

            // 관리자가 출고 구글 기준을 고쳐 두었으면 그 값을 이어 쓴다
            putSetting("ocr.outbound_min_confidence_percent", "70");
            setting(SettingKey.OCR_MIN_CONFIDENCE, "86");
            jdbc.sql(v9).update();
            assertThat(stored(SettingKey.OCR_MIN_CONFIDENCE)).isEqualTo("70");

            // 그대로여야 하는 것: 관리자가 86이 아닌 값으로 고친 기준
            setting(SettingKey.OCR_MIN_CONFIDENCE, "90");
            jdbc.sql(v9).update();
            assertThat(stored(SettingKey.OCR_MIN_CONFIDENCE)).isEqualTo("90");
        } finally {
            setting(SettingKey.OCR_MIN_CONFIDENCE, SettingKey.OCR_MIN_CONFIDENCE.defaultValue());
            jdbc.sql("DELETE FROM settings WHERE key IN (:keys)").param("keys", gone).update();
        }
    }

    private void putSetting(String key, String value) {
        jdbc.sql("""
                INSERT INTO settings (key, value) VALUES (:k, :v)
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value""").param("k", key).param("v", value).update();
    }

    @Test
    void 흐린_사진은_OCR_AI에_보내지_않고_다시_찍게_하며_확인_마감_자동넘김을_막는다() throws Exception {
        clock.advanceTo(LocalTime.of(13, 30)); // 시간 때문이 아니라 다시 찍기 때문에 막히는지 보려고
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT", jpeg(blurry()));

        JsonNode doc = read(mech, "/api/documents/mine/" + id);
        assertThat(doc.get("readStatus").asText()).isEqualTo("FAILED");
        assertThat(doc.get("retakeReason").asText()).isEqualTo(SettingKey.RETAKE_BLURRY.defaultValue());
        assertThat(doc.get("readError").isNull()).isTrue(); // 판독 실패(재판독)와 구분
        assertThat(doc.get("mechanicDeadlineAt").isNull()).isTrue(); // 확인 기한이 없어 자동으로 넘어가지 않는다
        assertThat(googleCalls.get()).isZero();
        assertThat(aiCalls.get()).isZero();
        // 판독 로그에 잰 숫자와 그때 기준을 남긴다(나중에 기준이 바뀌어도 왜 막았는지 보이게)
        JsonNode log = aiRaw(id);
        assertThat(log.get("판정").asText()).isEqualTo("BLURRY");
        assertThat(log.at("/사진상태/선명도").asDouble()).isLessThan(5);
        assertThat(log.at("/사진상태/기준/흐림_선명도").asInt()).isEqualTo(5);
        assertThat(count("SELECT COUNT(*) FROM documents WHERE id = %d AND retake_reason IS NOT NULL".formatted(id)))
                .isEqualTo(1);

        assertThat(call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 409).get("code").asText())
                .isEqualTo("RETAKE_REQUIRED");
        // 같은 사진을 다시 읽어도 결과가 같으므로 재판독도 받지 않는다
        assertThat(call(post("/api/documents/mine/" + id + "/reread"), mech, Map.of(), 409).get("code").asText())
                .isEqualTo("RETAKE_REQUIRED");
        JsonNode list = read(mech, "/api/documents/mine/rejected");
        assertThat(list).hasSize(1);
        assertThat(list.get(0).get("id").asLong()).isEqualTo(id);
        JsonNode shift = read(mech, "/api/shift/mine").get(0);
        assertThat(shift.get("openRetakeCount").asInt()).isEqualTo(1);
        assertThat(shift.get("openRejectedCount").asInt()).isZero();
        assertThat(shift.get("canRegisteredAll").asBoolean()).isFalse();
        assertThat(call(post("/api/shift/mine"), mech, Map.of("shiftDate", shift.get("shiftDate").asText(),
                "result", "REGISTERED_ALL"), 409).get("code").asText()).isEqualTo("RETAKE_EXISTS");

        clock.advance(Duration.ofMinutes(10));
        registration.autoForwardOverdue();
        assertThat(count("SELECT COUNT(*) FROM documents WHERE id = %d AND status = 'MECHANIC_PENDING'"
                .formatted(id))).isEqualTo(1);
    }

    @Test
    void 어두운_사진과_작은_사진은_각각의_문장으로_다시_찍게_한다() throws Exception {
        MockHttpSession mech = mechanic();
        long dark = registerPhoto(mech, "IN", jpeg(dark()));
        long small = registerPhoto(mech, "IN", jpeg(page(600, 420)));
        assertThat(read(mech, "/api/documents/mine/" + dark).get("retakeReason").asText())
                .isEqualTo(SettingKey.RETAKE_DARK.defaultValue());
        assertThat(read(mech, "/api/documents/mine/" + small).get("retakeReason").asText())
                .isEqualTo(SettingKey.RETAKE_SMALL.defaultValue());
        assertThat(aiRaw(dark).get("판정").asText()).isEqualTo("DARK");
        assertThat(aiRaw(small).get("판정").asText()).isEqualTo("SMALL");
    }

    @Test
    void 다시_찍으면_원래_문서는_취소로_닫히고_새_문서가_이어진다() throws Exception {
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT", jpeg(blurry()));

        var request = multipart("/api/documents/mine/" + id + "/reshoot")
                .file(new MockMultipartFile("photo", "doc.jpg", "image/jpeg", jpeg(page(1600, 1100))));
        JsonNode fresh = json.readTree(mvc.perform(request.session(mech).with(csrf())).andReturn().getResponse()
                .getContentAsString(StandardCharsets.UTF_8));
        readingJobRunner.runPendingNow();
        assertThat(fresh.at("/reshootOf/id").asLong()).isEqualTo(id);
        assertThat(read(mech, "/api/documents/mine/" + id).get("status").asText()).isEqualTo("MECHANIC_CANCELLED");
        assertThat(read(mech, "/api/documents/mine/" + fresh.get("id").asLong()).get("readStatus").asText())
                .isEqualTo("DONE");
        assertThat(read(mech, "/api/documents/mine/rejected")).isEmpty();
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'DOC_RESHOOT'
                  AND before_value = 'MECHANIC_PENDING' AND after_value = 'MECHANIC_CANCELLED'""".formatted(id)))
                .isEqualTo(1);
        // 이미 처리한 문서는 다시 처리할 수 없다
        assertThat(call(post("/api/documents/mine/" + id + "/withdraw"), mech, Map.of(), 409).get("code").asText())
                .isEqualTo("NOT_REJECTED");
    }

    @Test
    void 등록_취소하면_닫히고_마감할_수_있다() throws Exception {
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT", jpeg(blurry()));
        // 남의 문서는 처리할 수 없다
        call(post("/api/documents/mine/" + id + "/withdraw"), mechanic(), Map.of(), 403);
        JsonNode doc = call(post("/api/documents/mine/" + id + "/withdraw"), mech, Map.of(), 200);
        assertThat(doc.get("status").asText()).isEqualTo("MECHANIC_CANCELLED");
        assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'DOC_WITHDRAW'"
                .formatted(id))).isEqualTo(1);
        JsonNode shift = read(mech, "/api/shift/mine").get(0);
        assertThat(shift.get("openRetakeCount").asInt()).isZero();
        assertThat(shift.get("outCount").asInt()).isZero();
    }

    @Test
    void OCR_자신감이_기준보다_낮으면_AI에_보내지_않고_다시_찍게_한다() throws Exception {
        googleAnswer.set(google(0.62, "한라부품상사", "후미등"));
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "IN", jpeg(page(1600, 1100)));
        assertThat(read(mech, "/api/documents/mine/" + id).get("retakeReason").asText())
                .isEqualTo(SettingKey.RETAKE_UNREADABLE.defaultValue());
        assertThat(googleCalls.get()).isEqualTo(1);
        assertThat(aiCalls.get()).isZero();
        JsonNode log = aiRaw(id);
        assertThat(log.get("판정").asText()).isEqualTo("글자 못 읽음");
        assertThat(log.at("/OCR/평균자신감").asDouble()).isEqualTo(0.62);
    }

    @Test
    void 좋은_사진은_OCR_글자를_AI에_함께_보내고_AI가_바꾼_글자는_OCR로_되돌린다() throws Exception {
        // AI가 품번 0을 영문 O로 바꾸고, OCR에 없는 단가를 지어냈다고 하자
        aiContent.set("""
                {"문서종류":"거래명세서","거래처":"한라부품상사","일자":"2026-12-02","판독상태":"성공",
                 "품목":[{"원문품명":"후미등","품번":"92401-E13O","수량":1,"단가":61300}]}""");
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "IN", jpeg(page(1600, 1100)));

        assertThat(aiRequest.get()).contains("OCR 글자 줄").contains("92401-E130").contains("image_url")
                .contains("OCR 글자가 틀려 보여도 고치지 않습니다");
        assertThat(count("""
                SELECT COUNT(*) FROM document_items WHERE document_id = %d AND line_no = 1 AND raw_name = '후미등'
                  AND raw_part_no = '92401-E130' AND quantity = 1 AND unit_price IS NULL""".formatted(id)))
                .isEqualTo(1);
        JsonNode doc = read(mech, "/api/documents/mine/" + id);
        assertThat(doc.get("readStatus").asText()).isEqualTo("DONE");
        assertThat(doc.get("retakeReason").isNull()).isTrue();
        JsonNode log = aiRaw(id);
        assertThat(log.toString()).contains("OCR로_되돌림").contains("OCR에 없는 숫자라 비움");
        assertThat(log.at("/사진상태/선명도").asDouble()).isGreaterThanOrEqualTo(5);
        assertThat(log.at("/OCR/줄")).hasSize(5);
    }

    @Test
    void 입고_품번_앞에_순번이_붙어_읽히면_떼고_부품에_연결하고_뗀_것을_판독_로그에_남긴다() throws Exception {
        googleAnswer.set(google(0.97, "거래명세서", "한라부품상사", "2026-12-02", "157100-80151 핸들펌프 1 314,000"));
        aiContent.set("""
                {"문서종류":"거래명세서","거래처":"한라부품상사","일자":"2026-12-02","판독상태":"성공",
                 "품목":[{"원문품명":"핸들펌프","품번":"157100-80151","수량":1,"단가":314000}]}""");
        long id = registerPhoto(mechanic(), "IN", jpeg(page(1600, 1100)));
        assertThat(count("""
                SELECT COUNT(*) FROM document_items WHERE document_id = %d AND raw_part_no = '57100-80151'
                  AND mapping_method = 'PART_NO_MATCH'""".formatted(id))).isEqualTo(1);
        assertThat(aiRaw(id).at("/옆_칸_글자를_정리한_칸/0/전").asText()).isEqualTo("157100-80151");
    }

    @Test
    void 입고_칸만_다시_읽기가_실패해도_처음_결과로_서류를_만들고_이유를_남긴다() throws Exception {
        googleAnswer.set(google(0.97, "거래명세서", "한라부품상사", "2026-12-02", "57100-80151", "핸들펌프"));
        secondAnswer.set("실패");
        aiContent.set("""
                {"문서종류":"거래명세서","거래처":"한라부품상사","일자":"2026-12-02","판독상태":"성공",
                 "품목":[{"원문품명":"핸들펌프","품번":"57100-80151","수량":1,"단가":314000}]}""");
        long id = registerPhoto(mechanic(), "IN", jpeg(page(1600, 1100)));
        assertThat(count("SELECT COUNT(*) FROM document_items WHERE document_id = %d AND raw_part_no = '57100-80151'"
                .formatted(id))).isEqualTo(1);
        assertThat(aiRaw(id).at("/칸만_다시_읽기/실패").asText()).contains("잠시 멈춤");
    }

    @Test
    void 못_읽은_품명이_있는_출고_사진만_다른_크기로_한_번_더_읽고_첫_번째_글자를_남긴다() throws Exception {
        secondAnswer.set(google(0.97, "정비일지", "3114", "와이퍼 고무 2EA"));
        long id = registerWiper("와이퍼 고으");
        assertThat(googleCalls.get()).isEqualTo(2);
        JsonNode item = read(admin(), "/api/documents/" + id).at("/items/0");
        assertThat(item.get("rawName").asText()).isEqualTo("와이퍼 고무");
        assertThat(item.get("readName").asText()).isEqualTo("와이퍼 고으");
        assertThat(item.at("/part/code").asText()).isEqualTo("ELC-D1-006");
        assertThat(item.get("checks").toString()).contains("NAME_CHECK");
        assertThat(aiRaw(id).at("/두_번째_읽기/가져온_칸/0/두_번째").asText()).isEqualTo("와이퍼 고무");
        assertThat(aiCalls.get()).isEqualTo(1); // AI는 한 번만 부른다
    }

    @Test
    void 모두_읽힌_출고_사진은_한_번만_읽는다() throws Exception {
        long id = registerWiper("와이퍼 고무");
        assertThat(googleCalls.get()).isEqualTo(1);
        assertThat(aiRaw(id).has("두_번째_읽기")).isFalse();
    }

    @Test
    void 두_번째_읽기가_실패해도_첫_번째_결과로_서류를_만들고_이유를_남긴다() throws Exception {
        secondAnswer.set("실패");
        long id = registerWiper("와셔 노줄통");
        assertThat(googleCalls.get()).isEqualTo(2);
        JsonNode doc = read(admin(), "/api/documents/" + id);
        assertThat(doc.at("/items/0/rawName").asText()).isEqualTo("와셔 노줄통");
        assertThat(doc.at("/items/0/quantity").asInt()).isEqualTo(2);
        assertThat(aiRaw(id).at("/두_번째_읽기/실패").asText()).contains("잠시 멈춤");
    }

    @Test
    void 점도를_잘못_읽은_엔진오일은_글자를_두고_추천하며_한글_니은으로_읽은_단위를_L로_센다() throws Exception {
        googleAnswer.set(google(0.97, "3114", "엔오 150-40 24ㄴ"));
        aiContent.set(json.writeValueAsString(Map.of("문서종류", "메모", "차량번호", "3114", "판독상태", "성공",
                "품목", List.of(Map.of("원문품명", "엔오 150-40", "수량", 24, "단위", "ㄴ")))));
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT", jpeg(page(1600, 1100)));
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        MockHttpSession admin = admin();
        JsonNode item = read(admin, "/api/documents/" + id).at("/items/0");
        assertThat(item.get("rawName").asText()).isEqualTo("엔오 150-40");
        assertThat(item.get("readName").isNull()).isTrue();
        assertThat(item.at("/recommendations/0/name").asText()).isEqualTo("엔진오일");
        // 추천을 승인하면 부품이 정해지면서 단위도 L로 센다
        call(post("/api/documents/" + id + "/items/" + item.get("id").asLong() + "/recommendation"), admin,
                Map.of("version", read(admin, "/api/documents/" + id).get("version").asLong(), "kindName", "엔진오일"), 200);
        item = read(admin, "/api/documents/" + id).at("/items/0");
        assertThat(item.at("/part/code").asText()).isEqualTo("OIL-IC-001");
        assertThat(item.get("rawName").asText()).isEqualTo("엔오 150-40");
        assertThat(item.get("unit").asText()).isEqualTo("L");
        assertThat(item.get("quantity").asInt()).isEqualTo(24);
        assertThat(item.get("checks").toString()).doesNotContain("UNIT_CHECK_REQUIRED");
    }

    /** 구글과 AI가 모두 같은 품명으로 읽은 와이퍼 한 줄 */
    private long registerWiper(String name) throws Exception {
        googleAnswer.set(google(0.97, "정비일지", "3114", name + " 2EA"));
        aiContent.set(json.writeValueAsString(Map.of("문서종류", "정비일지", "차량번호", "3114", "판독상태", "성공",
                "품목", List.of(Map.of("원문품명", name, "수량", 2)))));
        return registerPhoto(mechanic(), "OUT", jpeg(page(1600, 1100)));
    }

    @Test
    void 끝_4자리만_적힌_출고_서류는_경고_없이_차량과_표준코드가_정해진다() throws Exception {
        long id = registerWorklog("3114번 차");
        assertThat(count("""
                SELECT COUNT(*) FROM documents d JOIN vehicles v ON v.id = d.vehicle_id
                WHERE d.id = %d AND v.plate_no = '79아3114' AND d.raw_plate = '3114번 차'""".formatted(id))).isEqualTo(1);
        JsonNode doc = read(admin(), "/api/documents/" + id);
        assertThat(doc.get("checks").toString()).doesNotContain("PLATE_LAST_DIGITS");
        assertThat(doc.at("/items/0/part/code").asText()).isEqualTo("ELC-D1-006"); // 79아3114(D1)용 와이퍼(DB v4)
    }

    @Test
    void 첫_숫자_3을_7로_읽은_서류는_차량과_부품이_정해지고_관리자에게_확인_표시가_보인다() throws Exception {
        long id = registerWorklog("7114");
        JsonNode doc = read(admin(), "/api/documents/" + id);
        assertThat(doc.at("/vehicle/plateNo").asText()).isEqualTo("79아3114");
        assertThat(doc.get("rawPlate").asText()).isEqualTo("7114"); // 읽은 글자는 그대로 남는다
        assertThat(check(doc.get("checks"), "PLATE_LAST_DIGITS").get("blocking").asBoolean()).isFalse();
        assertThat(doc.at("/items/0/part/code").asText()).isEqualTo("ELC-D1-006");
    }

    @Test
    void 앞부분이_다르면_경고만_하고_못_읽은_번호는_차량_미확인_그대로다() throws Exception {
        JsonNode other = read(admin(), "/api/documents/" + registerWorklog("80바3114"));
        assertThat(other.at("/vehicle/plateNo").asText()).isEqualTo("79아3114");
        assertThat(check(other.get("checks"), "PLATE_LAST_DIGITS").get("blocking").asBoolean()).isFalse();

        JsonNode misread = read(admin(), "/api/documents/" + registerWorklog("34번차"));
        assertThat(misread.get("vehicle").isNull()).isTrue();
        assertThat(misread.get("rawPlate").asText()).isEqualTo("34번차");
        assertThat(misread.at("/items/0/checks").toString()).contains("VEHICLE_UNKNOWN");
        assertThat(misread.get("checks").toString()).doesNotContain("PLATE_LAST_DIGITS");
    }

    @Test
    void 출고_서류에_차량이_두_대인데_AI가_품목의_번호를_나누지_못하면_AI를_부른_뒤_나눠_찍게_한다() throws Exception {
        // 품목마다 차량번호를 받아 차량마다 서류를 나누게 되어(2026-12-21) AI를 부른 뒤 판단한다.
        // 기본 AI 답은 품목에 차량번호가 없어 한 차량에 몰리므로 예전처럼 나눠 찍게 한다(SplitByVehicleTest에 나누는 경우)
        googleAnswer.set(google(0.97, "정비일지", "3164", "와이퍼 날", "2EA", "3124", "LED 헤드램프", "1개"));
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT", jpeg(page(1600, 1100)));
        JsonNode doc = read(mech, "/api/documents/mine/" + id);
        assertThat(doc.get("retakeReason").asText()).isEqualTo(SettingKey.RETAKE_SEVERAL_VEHICLES.defaultValue());
        assertThat(aiCalls.get()).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM documents WHERE id = %d AND vehicle_id IS NULL".formatted(id)))
                .isEqualTo(1);
        JsonNode log = aiRaw(id);
        assertThat(log.get("판정").asText()).isEqualTo("차량 두 대 이상");
        assertThat(log.get("찾은_차량").toString()).contains("79아3164", "79아3124");
        assertThat(call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 409).get("code").asText())
                .isEqualTo("RETAKE_REQUIRED");

        // 그대로여야 하는 것: 입고 서류는 차량을 쓰지 않으므로 막지 않는다
        long in = registerPhoto(mech, "IN", jpeg(page(1600, 1100)));
        assertThat(read(mech, "/api/documents/mine/" + in).get("readStatus").asText()).isEqualTo("DONE");
    }

    @Test
    void 관리팀에_넘어간_문서를_다시_읽을_때_사진이_나쁘면_다시_찍기가_아니라_판독_실패() throws Exception {
        setting(SettingKey.READING_MODE, "SIMULATION");
        MockHttpSession mech = mechanic();
        long id = register(mech, "IN");
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        applier.startRead(id);
        applier.applyRead(id, ReadResult.retake("사진이 흐립니다", "{}"), null);
        assertThat(count("""
                SELECT COUNT(*) FROM documents WHERE id = %d AND status = 'REVIEW_PENDING' AND read_status = 'FAILED'
                  AND read_error = '사진이 흐립니다' AND retake_reason IS NULL""".formatted(id))).isEqualTo(1);
    }

    // ───── 준비물 ─────

    @Test
    void 연도가_없는_일자는_서버가_연도를_붙이고_경고만_하며_날짜를_고치면_경고가_사라진다() throws Exception {
        LocalDate written = today().minusDays(3);
        String raw = written.getMonthValue() + "/" + written.getDayOfMonth();
        long id = registerDated(raw, written.toString()); // 지시문을 어기고 AI가 연도를 붙였다고 하자
        assertThat(count("SELECT COUNT(*) FROM documents WHERE id = %d AND raw_doc_date = '%s' AND doc_date = '%s'"
                .formatted(id, raw, written))).isEqualTo(1);
        MockHttpSession admin = admin();
        JsonNode doc = read(admin, "/api/documents/" + id);
        assertThat(doc.get("docDate").asText()).isEqualTo(written.toString());
        assertThat(doc.get("rawDocDate").asText()).isEqualTo(raw);
        assertThat(check(doc.get("checks"), "YEAR_FILLED").get("label").asText()).isEqualTo("연도 보완");
        assertThat(check(doc.get("checks"), "YEAR_FILLED").get("blocking").asBoolean()).isFalse();

        clock.advance(Duration.ofMinutes(4)); // 정비원 확인 기한이 지나 검토 대기로
        registration.autoForwardOverdue();
        doc = read(admin, "/api/documents/" + id);
        Map<String, Object> header = new HashMap<>();
        header.put("version", doc.get("version").asLong());
        header.put("docDate", written.minusDays(1).toString());
        header.put("vendorId", null);
        doc = call(put("/api/documents/" + id + "/header"), admin, header, 200);
        assertThat(doc.get("checks").toString()).doesNotContain("YEAR_FILLED");
        assertThat(doc.get("rawDocDate").asText()).isEqualTo(raw); // 적힌 글자는 증빙이라 그대로
    }

    @Test
    void 연도가_없는_일자가_30일보다_오래돼도_날짜는_남고_경고만_나온다() throws Exception {
        LocalDate old = today().minusDays(100);
        String raw = old.getMonthValue() + "/" + old.getDayOfMonth();
        JsonNode doc = read(admin(), "/api/documents/" + registerDated(raw, raw));
        assertThat(doc.get("docDate").asText()).isEqualTo(old.toString());
        assertThat(doc.get("rawDocDate").asText()).isEqualTo(raw);
        assertThat(check(doc.get("checks"), "YEAR_FILLED").get("blocking").asBoolean()).isFalse();
        assertThat(check(doc.get("checks"), "DATE_CHECK").get("blocking").asBoolean()).isFalse();
    }

    @Test
    void 없는_날짜는_빈칸이지만_적힌_글자는_남고_검토로_넘어간다() throws Exception {
        String raw = "17월30일";
        JsonNode doc = read(admin(), "/api/documents/" + registerDated(raw, raw));
        assertThat(doc.get("docDate").isNull()).isTrue();
        assertThat(doc.get("rawDocDate").asText()).isEqualTo(raw);
        assertThat(doc.get("readStatus").asText()).isEqualTo("DONE");
        assertThat(doc.get("checks").toString()).doesNotContain("YEAR_FILLED", "DATE_CHECK");
    }

    @Test
    void 연도가_적힌_일자는_그대로이고_오래됐으면_전처럼_일자_확인만_나온다() throws Exception {
        LocalDate old = today().minusDays(100);
        JsonNode doc = read(admin(), "/api/documents/" + registerDated(old.toString(), old.toString()));
        assertThat(doc.get("docDate").asText()).isEqualTo(old.toString());
        assertThat(check(doc.get("checks"), "DATE_CHECK").get("blocking").asBoolean()).isFalse();
        assertThat(doc.get("checks").toString()).doesNotContain("YEAR_FILLED");
    }

    @Test
    void AI에_일자를_적힌_그대로_옮기라고_한다() throws Exception {
        registerDated("12/3", "12/3");
        assertThat(aiRequest.get()).contains("일자는 서류에 적힌 글자 그대로").doesNotContain("YYYY-MM-DD");
        assertThat(SettingKey.AI_READ_PROMPT.defaultValue()).contains("일자는 서류에 적힌 글자 그대로")
                .doesNotContain("YYYY-MM-DD");
    }

    private LocalDate today() {
        return LocalDate.ofInstant(clock.instant(), clock.getZone());
    }

    /** 일자만 바꿔 가며 쓰는 정비일지. ocrDate는 OCR이 읽은 글자, aiDate는 AI가 일자 칸에 넣은 글자 */
    private long registerDated(String ocrDate, String aiDate) throws Exception {
        googleAnswer.set(google(0.97, "정비일지", ocrDate, "79아3114", "와이퍼 고무", "2EA"));
        aiContent.set(json.writeValueAsString(Map.of("문서종류", "정비일지", "차량번호", "79아3114", "일자", aiDate,
                "판독상태", "성공", "품목", List.of(Map.of("원문품명", "와이퍼 고무", "수량", 2)))));
        return registerPhoto(mechanic(), "OUT", jpeg(page(1600, 1100)));
    }

    private long registerPhoto(MockHttpSession session, String direction, byte[] jpeg) throws Exception {
        var request = multipart("/api/documents/mine")
                .file(new MockMultipartFile("photo", "doc.jpg", "image/jpeg", jpeg)).param("direction", direction);
        String text = mvc.perform(request.session(session).with(csrf())).andReturn().getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
        long id = json.readTree(text).get("id").asLong();
        readingJobRunner.runPendingNow();
        return id;
    }

    /** 차량번호만 바꿔 가며 쓰는 정비일지. AI는 OCR 글자를 그대로 칸에 넣었다고 하자 */
    private long registerWorklog(String plate) throws Exception {
        googleAnswer.set(google(0.97, "정비일지", plate, "와이퍼 고무", "2EA"));
        aiContent.set(json.writeValueAsString(Map.of("문서종류", "정비일지", "차량번호", plate, "일자", "2026-12-06",
                "판독상태", "성공", "품목", List.of(Map.of("원문품명", "와이퍼 고무", "수량", 2)))));
        return registerPhoto(mechanic(), "OUT", jpeg(page(1600, 1100)));
    }

    private static JsonNode check(JsonNode checks, String code) {
        for (JsonNode c : checks) {
            if (code.equals(c.get("code").asText())) {
                return c;
            }
        }
        throw new AssertionError(code + " 없음: " + checks);
    }

    private JsonNode aiRaw(long documentId) throws Exception {
        String raw = jdbc.sql("SELECT ai_raw::text FROM reading_jobs WHERE document_id = :id AND kind = 'READ' "
                + "ORDER BY id DESC LIMIT 1").param("id", documentId).query(String.class).single();
        return json.readTree(raw);
    }

    private void setting(SettingKey key, String value) {
        jdbc.sql("UPDATE settings SET value = :v WHERE key = :k").param("v", value).param("k", key.key()).update();
    }


    /** 구글 Vision 답 흉내: 글자 줄마다 문단 하나, 낱말은 띄어쓰기로 나누고 줄 끝은 줄바꿈. 모든 낱말 자신감은 conf */
    private String google(double conf, String... texts) throws Exception {
        List<Map<String, Object>> paragraphs = new java.util.ArrayList<>();
        int y = 100;
        for (String t : texts) {
            List<Map<String, Object>> words = new java.util.ArrayList<>();
            String[] parts = t.split(" ");
            for (int i = 0; i < parts.length; i++) {
                List<Map<String, Object>> symbols = new java.util.ArrayList<>();
                for (int c = 0; c < parts[i].length(); c++) {
                    Map<String, Object> s = new HashMap<>(Map.of("text", String.valueOf(parts[i].charAt(c))));
                    if (c == parts[i].length() - 1) {
                        s.put("property", Map.of("detectedBreak",
                                Map.of("type", i == parts.length - 1 ? "LINE_BREAK" : "SPACE")));
                    }
                    symbols.add(s);
                }
                int x = 100 + i * 200;
                words.add(Map.of("confidence", conf, "symbols", symbols, "boundingBox", Map.of("vertices", List.of(
                        Map.of("x", x, "y", y), Map.of("x", x + 180, "y", y), Map.of("x", x + 180, "y", y + 30),
                        Map.of("x", x, "y", y + 30)))));
            }
            paragraphs.add(Map.of("words", words));
            y += 50;
        }
        Map<String, Object> page = Map.of("width", 1600, "height", 1100,
                "blocks", List.of(Map.of("paragraphs", paragraphs)));
        return json.writeValueAsString(Map.of("responses",
                List.of(Map.of("fullTextAnnotation", Map.of("pages", List.of(page))))));
    }

    private static void reply(com.sun.net.httpserver.HttpExchange ex, String body) throws java.io.IOException {
        reply(ex, 200, body);
    }

    private static void reply(com.sun.net.httpserver.HttpExchange ex, int status, String body)
            throws java.io.IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().add("Content-Type", "application/json; charset=utf-8");
        ex.sendResponseHeaders(status, bytes.length);
        ex.getResponseBody().write(bytes);
        ex.close();
    }

    /** 흰 종이에 글자가 빽빽한 서류 흉내(선명도·밝기 모두 기준을 넘는다) */
    private static BufferedImage page(int w, int h) {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, w, h);
        g.setColor(Color.BLACK);
        g.setFont(new Font(Font.MONOSPACED, Font.BOLD, Math.max(12, w / 60)));
        for (int y = 30; y < h; y += Math.max(16, w / 50)) {
            g.drawString("92401-E130 61,200 HUMIDEUNG 12/2 ATF 9,000 36,000 3,600 59870-E10 31,900", 10, y);
        }
        g.dispose();
        return img;
    }

    /** 초점이 하나도 안 맞은 사진 흉내: 글자 경계가 없는 밝은 회색 */
    private static BufferedImage blurry() {
        BufferedImage img = new BufferedImage(1600, 1100, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(new Color(170, 170, 170));
        g.fillRect(0, 0, 1600, 1100);
        g.dispose();
        return img;
    }

    /** 어두운 곳에서 찍은 사진 흉내: 글자는 또렷하지만 전체가 거의 검다 */
    private static BufferedImage dark() {
        BufferedImage img = page(1600, 1100);
        for (int y = 0; y < img.getHeight(); y++) {
            for (int x = 0; x < img.getWidth(); x++) {
                int v = (img.getRGB(x, y) & 0xFF) / 10;
                img.setRGB(x, y, (v << 16) | (v << 8) | v);
            }
        }
        return img;
    }

    private static byte[] jpeg(BufferedImage img) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "jpg", out);
        return out.toByteArray();
    }

    @Test
    void 준비물_확인_시험_사진이_의도한_판정을_받는다() {
        PhotoQuality.Thresholds rule = new PhotoQuality.Thresholds(5, 35, 800);
        assertThat(PhotoQuality.judge(PhotoQuality.measure(page(1600, 1100)), rule)).isNull();
        assertThat(PhotoQuality.judge(PhotoQuality.measure(blurry()), rule)).isEqualTo(PhotoQuality.Problem.BLURRY);
        assertThat(PhotoQuality.judge(PhotoQuality.measure(dark()), rule)).isEqualTo(PhotoQuality.Problem.DARK);
        assertThat(PhotoQuality.judge(PhotoQuality.measure(page(600, 420)), rule))
                .isEqualTo(PhotoQuality.Problem.SMALL);
    }
}
