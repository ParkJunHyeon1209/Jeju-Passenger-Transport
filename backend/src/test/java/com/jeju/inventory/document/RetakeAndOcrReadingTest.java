package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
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
 * 사진 상태 판정 → OCR → AI(칸 나누기) → OCR 글자로 맞추기, 그리고 "다시 찍어 주세요"(V4 retake_reason).
 * OCR 서버와 AI 서버는 이 시험 안에서 띄운 가짜 서버가 대신한다(네트워크·무료 한도를 쓰지 않음).
 * 완료 조건 한 줄 = 확인 한 줄: DB에 남은 값과 정비원 API 응답을 함께 본다.
 */
class RetakeAndOcrReadingTest extends ApiTest {

    private static final List<SettingKey> TOUCHED = List.of(SettingKey.READING_MODE, SettingKey.AI_BASE_URL,
            SettingKey.OCR_BASE_URL, SettingKey.OCR_MIN_CONFIDENCE);

    @Autowired
    private DocumentRegistrationService registration;
    @Autowired
    private DocumentReadApplier applier;

    private HttpServer fake;
    private final AtomicReference<String> ocrAnswer = new AtomicReference<>();
    private final AtomicReference<String> aiContent = new AtomicReference<>();
    private final AtomicReference<String> aiRequest = new AtomicReference<>();
    private final AtomicReference<String> ocrMinPercent = new AtomicReference<>();
    private final AtomicInteger ocrCalls = new AtomicInteger();
    private final AtomicInteger aiCalls = new AtomicInteger();

    @BeforeEach
    void startFakeServers() throws Exception {
        fake = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        fake.createContext("/ocr", ex -> {
            ocrCalls.incrementAndGet();
            ocrMinPercent.set(ex.getRequestHeaders().getFirst("X-Min-Confidence-Percent"));
            ex.getRequestBody().readAllBytes();
            reply(ex, ocrAnswer.get());
        });
        fake.createContext("/v1/chat/completions", ex -> {
            aiCalls.incrementAndGet();
            aiRequest.set(new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            reply(ex, json.writeValueAsString(Map.of("choices",
                    List.of(Map.of("message", Map.of("content", aiContent.get()))))));
        });
        fake.start();
        String base = "http://127.0.0.1:" + fake.getAddress().getPort();
        setting(SettingKey.READING_MODE, "AI");
        setting(SettingKey.AI_BASE_URL, base + "/v1");
        setting(SettingKey.OCR_BASE_URL, base);
        ocrAnswer.set(ocr(0.97, "한라부품상사", "후미등", "92401-E130", "1", "61,200"));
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
        assertThat(ocrCalls.get()).isZero();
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
        ocrAnswer.set(ocr(0.62, "한라부품상사", "후미등"));
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "IN", jpeg(page(1600, 1100)));
        assertThat(read(mech, "/api/documents/mine/" + id).get("retakeReason").asText())
                .isEqualTo(SettingKey.RETAKE_UNREADABLE.defaultValue());
        assertThat(ocrCalls.get()).isEqualTo(1);
        assertThat(aiCalls.get()).isZero();
        JsonNode log = aiRaw(id);
        assertThat(log.get("판정").asText()).isEqualTo("글자 못 읽음");
        assertThat(log.at("/OCR/평균자신감").asDouble()).isEqualTo(0.62);
    }

    /** OCR 서버는 이 기준보다 낮을 때 사진을 돌려 다시 읽는다. 다시 찍기 판정과 다른 값이면 돌려 보지도 않고 다시 찍게 된다 */
    @Test
    void OCR_서버에_지금_설정된_자신감_기준을_함께_보낸다() throws Exception {
        MockHttpSession mech = mechanic();
        registerPhoto(mech, "IN", jpeg(page(1600, 1100)));
        assertThat(ocrMinPercent.get()).isEqualTo("86");

        setting(SettingKey.OCR_MIN_CONFIDENCE, "90");
        registerPhoto(mech, "IN", jpeg(page(1600, 1100)));
        assertThat(ocrMinPercent.get()).isEqualTo("90");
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
    void 끝_4자리만_적힌_출고_서류는_경고_없이_차량과_표준코드가_정해진다() throws Exception {
        long id = registerWorklog("3114번 차");
        assertThat(count("""
                SELECT COUNT(*) FROM documents d JOIN vehicles v ON v.id = d.vehicle_id
                WHERE d.id = %d AND v.plate_no = '79아3114' AND d.raw_plate = '3114번 차'""".formatted(id))).isEqualTo(1);
        JsonNode doc = read(admin(), "/api/documents/" + id);
        assertThat(doc.get("checks").toString()).doesNotContain("PLATE_LAST_DIGITS");
        assertThat(doc.at("/items/0/part/code").asText()).isEqualTo("ELC-IC-001"); // 79아3114는 디젤이라 디젤용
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
    void 출고_서류에_차량이_두_대면_AI에_보내지_않고_나눠_찍게_한다() throws Exception {
        ocrAnswer.set(ocr(0.97, "정비일지", "3164", "와이퍼 날", "2EA", "3124", "LED 헤드램프", "1개"));
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT", jpeg(page(1600, 1100)));
        JsonNode doc = read(mech, "/api/documents/mine/" + id);
        assertThat(doc.get("retakeReason").asText()).isEqualTo(SettingKey.RETAKE_SEVERAL_VEHICLES.defaultValue());
        assertThat(aiCalls.get()).isZero();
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
    void OCR_서버가_꺼져_있으면_판독_실패로_남는다_다시_찍기가_아니다() throws Exception {
        setting(SettingKey.OCR_BASE_URL, "http://127.0.0.1:1");
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "IN", jpeg(page(1600, 1100)));
        JsonNode doc = read(mech, "/api/documents/mine/" + id);
        assertThat(doc.get("readStatus").asText()).isEqualTo("FAILED");
        assertThat(doc.get("readError").asText()).startsWith("판독 실패");
        assertThat(doc.get("retakeReason").isNull()).isTrue();
        assertThat(aiCalls.get()).isZero();
    }

    @Test
    void OCR_주소가_비어_있으면_예전처럼_AI가_사진만_보고_읽는다() throws Exception {
        setting(SettingKey.OCR_BASE_URL, "");
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "IN", jpeg(page(1600, 1100)));
        assertThat(ocrCalls.get()).isZero();
        assertThat(aiRequest.get()).doesNotContain("OCR 글자 줄");
        assertThat(read(mech, "/api/documents/mine/" + id).get("readStatus").asText()).isEqualTo("DONE");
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
        ocrAnswer.set(ocr(0.97, "정비일지", ocrDate, "79아3114", "와이퍼 고무", "2EA"));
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
        ocrAnswer.set(ocr(0.97, "정비일지", plate, "와이퍼 고무", "2EA"));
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

    private String ocr(double avg, String... texts) throws Exception {
        List<Map<String, Object>> lines = new java.util.ArrayList<>();
        int y = 100;
        for (String t : texts) {
            lines.add(Map.of("text", t, "score", avg, "box", List.of(100, y, 300, y + 30)));
            y += 50;
        }
        return json.writeValueAsString(Map.of("seconds", 1.2, "size", List.of(1600, 1100), "avgScore", avg,
                "lines", lines));
    }

    private static void reply(com.sun.net.httpserver.HttpExchange ex, String body) throws java.io.IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().add("Content-Type", "application/json; charset=utf-8");
        ex.sendResponseHeaders(200, bytes.length);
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
