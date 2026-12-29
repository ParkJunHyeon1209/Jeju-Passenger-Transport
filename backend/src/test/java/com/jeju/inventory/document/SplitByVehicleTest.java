package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.reading.GoogleVisionOcrClient;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.support.ApiTest;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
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
 * 사진 한 장에 차량이 여러 대면 차량마다 서류 한 건으로 나누기(2026-12-21).
 * 실제 메모 사진(12/13, 차량 6대)의 OCR 줄과 AI 응답을 가짜 OCR·AI 서버가 돌려준다(RetakeAndOcrReadingTest와 같은 방식,
 * 실제 API는 부르지 않음). 완료 조건 한 줄 = 확인 한 줄: DB에 남은 값과 정비원·관리팀 API 응답을 함께 본다.
 */
class SplitByVehicleTest extends ApiTest {

    private static final List<SettingKey> TOUCHED = List.of(SettingKey.READING_MODE, SettingKey.AI_BASE_URL,
            SettingKey.OCR_GOOGLE_URL);
    /** 품목마다 차량번호를 받는 문장. V10이 개발 DB에 넣는 문장과 글자 하나까지 같아야 한다 */
    private static final String VEHICLE_PER_ITEM = "정비일지·메모 한 장에 차량이 여러 대 적혀 있을 수 있습니다. "
            + "그 줄에 적힌 차량번호를 품목의 차량번호에 적힌 글자 그대로 쓰고, 원문품명에는 넣지 않습니다"
            + "(예: 3225: 후왕벨트 2개 → 차량번호 3225, 원문품명 후왕벨트). "
            + "번호가 이상하게 읽혔어도(예: 30%:) 고치지 말고 차량번호에 그대로 씁니다. "
            + "번호가 없는 줄은 빈 문자열로 두고 위 줄의 번호를 옮겨 적지 않습니다. 품목은 서류의 위에서 아래 순서로 씁니다. "
            + "한 줄에 부품이 두 개면 품목도 두 개로 나눕니다(예: 밧데리 교환. 그리스 → 밧데리, 그리스). ";

    /** 실제 메모 사진(12/13)을 구글 Vision이 읽은 줄 */
    private static final String[] MEMO_OCR = {"12/13", "전기 33360", "모터 103899", "3040 옆 싸이드 (시그널 등 1개) 교환",
            "30%: 에야드로이 assy 교환", "펩어 (쉐뜀)", "3225: 후왕벨트 2개", "3099: 파워워 6통", "전/M 쇼하 1개",
            "전활대고무 2개", "3061 밧테리 교환. 그리스", "3013.그리스"};
    private static final String MEMO_AI = """
            {"문서종류":"정비일지","거래처":"","차량번호":"3040","일자":"12/13","판독상태":"성공","품목":[
            {"차량번호":"3040","원문품명":"옆 싸이드 (시그널 등","수량":1},
            {"차량번호":"30%:","원문품명":"에야드로이 assy","수량":null},
            {"차량번호":"","원문품명":"펩어 (쉐뜀)","수량":null},
            {"차량번호":"3225:","원문품명":"후왕벨트","수량":2},
            {"차량번호":"3099:","원문품명":"파워워","수량":6},
            {"차량번호":"","원문품명":"전/M 쇼하","수량":1},
            {"차량번호":"","원문품명":"전활대고무","수량":2},
            {"차량번호":"3061","원문품명":"밧테리","수량":null},
            {"차량번호":"","원문품명":"그리스","수량":null},
            {"차량번호":"3013.","원문품명":"그리스","수량":null}]}""";
    /** 작업 2장의 표: 적힌 번호 | 차량 | 품목(수량). 품명은 읽은 글자 그대로 둔다 */
    private static final List<String> MEMO_EXPECTED = List.of(
            "3040 | 미확인 | 옆 싸이드 (시그널 등(1)",
            "30% | 미확인 | 에야드로이 assy(없음), 펩어 (쉐뜀)(없음)",
            "3225 | 미확인 | 후왕벨트(2)",
            "3099 | 미확인 | 파워워(6), 전/M 쇼하(1), 전활대고무(2)",
            "3061 | 미확인 | 밧테리(없음), 그리스(없음)",
            "3013 | 미확인 | 그리스(없음)");

    @Autowired
    private GoogleVisionOcrClient googleOcr;
    private HttpServer fake;
    private final AtomicReference<String> ocrAnswer = new AtomicReference<>();
    /** true면 추천 요청에 AI가 답하지 못한다 */
    private final AtomicBoolean recommendFails = new AtomicBoolean();
    private final AtomicReference<String> aiContent = new AtomicReference<>();
    private final AtomicInteger aiReadCalls = new AtomicInteger();

    @BeforeEach
    void startFakeServers() throws Exception {
        fake = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        // 입고·출고 모두 구글 Vision으로 읽는다(2026-12-21). 구글 응답 모양으로 흉내 낸다
        fake.createContext("/v1/images:annotate", ex -> {
            ex.getRequestBody().readAllBytes();
            reply(ex, ocrAnswer.get());
        });
        fake.createContext("/v1/chat/completions", ex -> {
            String request = new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            // 판독 요청에만 판독 답을 준다. 추천 요청(미등록 품명)에는 추천 없음으로 답한다
            boolean read = request.contains("OCR 글자 줄");
            if (read) {
                aiReadCalls.incrementAndGet();
            }
            if (!read && recommendFails.get()) {
                reply(ex, "오류");
                return;
            }
            reply(ex, json.writeValueAsString(Map.of("choices", List.of(Map.of("message",
                    Map.of("content", read ? aiContent.get() : "{\"추천\":[]}"))))));
        });
        fake.start();
        String base = "http://127.0.0.1:" + fake.getAddress().getPort();
        setting(SettingKey.READING_MODE, "AI");
        setting(SettingKey.AI_BASE_URL, base + "/v1");
        setting(SettingKey.OCR_GOOGLE_URL, base + "/v1");
        googleOcr.useKeySource(() -> "test-google-key");
        ocrAnswer.set(ocr(MEMO_OCR));
        aiContent.set(MEMO_AI);
        recommendFails.set(false);
    }

    @AfterEach
    void stopFakeServers() {
        fake.stop(0);
        TOUCHED.forEach(k -> setting(k, k.defaultValue()));
        googleOcr.useKeySource(null);
    }

    // ───── 1·2·4. 메모 사진 한 장 → 서류 6건, 품목 10줄 ─────

    @Test
    void 메모_사진_한_장이_차량마다_서류_6건_품목_10줄로_나뉜다() throws Exception {
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT");

        // 2장의 표와 똑같다(펩어는 30% 서류에, 쇼하·활대고무는 3099 서류에, 차량은 모두 미확인)
        assertThat(rowsOfPhoto(id)).containsExactlyElementsOf(MEMO_EXPECTED);
        // 사진·날짜·문서종류·등록자·등록 시각·근무조 날짜·정비원 확인 기한이 모두 같다
        assertThat(count("""
                SELECT COUNT(DISTINCT (photo_id, raw_doc_date, doc_type, registered_by, registered_at, shift_date,
                                       mechanic_deadline_at, status, read_status))
                FROM documents WHERE photo_id = %d""".formatted(photoOf(id)))).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM documents WHERE photo_id = %d AND status = 'MECHANIC_PENDING' "
                .formatted(photoOf(id)) + "AND read_status = 'DONE' AND raw_doc_date = '12/13'")).isEqualTo(6);
        // 새로 생긴 5건에는 어느 서류의 사진에서 나뉘었는지 이력이 남는다
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs a JOIN documents d ON d.id = a.document_id
                WHERE d.photo_id = %d AND a.action = 'DOC_SPLIT'
                  AND a.detail ->> '나뉜_사진의_서류' = (SELECT doc_no FROM documents WHERE id = %d)"""
                .formatted(photoOf(id), id))).isEqualTo(5);

        // 정비원 화면: 첫 서류를 열면 같은 사진의 다른 서류 5건이 품목과 함께 보인다
        JsonNode doc = read(mech, "/api/documents/mine/" + id);
        assertThat(doc.get("rawPlate").asText()).isEqualTo("3040");
        assertThat(doc.get("items")).hasSize(1);
        JsonNode same = doc.get("samePhotoDocs");
        assertThat(same).hasSize(5);
        assertThat(same.get(0).get("rawPlate").asText()).isEqualTo("30%");
        assertThat(same.get(0).get("vehicle").isNull()).isTrue();
        assertThat(same.get(0).get("status").asText()).isEqualTo("MECHANIC_PENDING");
        assertThat(names(same.get(0).get("items"))).containsExactly("에야드로이 assy", "펩어 (쉐뜀)");
        assertThat(names(same.get(2).get("items"))).containsExactly("파워워", "전/M 쇼하", "전활대고무");
        // 정비원 내 등록 목록에도 6건
        assertThat(read(mech, "/api/documents/mine")).hasSize(6);
    }

    @Test
    void 차량번호가_품명에서_빠져_그리스_두_줄이_부품종류_그리스에_연결된다() throws Exception {
        long id = registerPhoto(mechanic(), "OUT");
        assertThat(count("""
                SELECT COUNT(*) FROM document_items i JOIN documents d ON d.id = i.document_id
                WHERE d.photo_id = %d AND i.raw_name = '그리스'
                  AND i.part_kind_id = (SELECT id FROM part_kinds WHERE name = '그리스')""".formatted(photoOf(id))))
                .isEqualTo(2);
        // 안 적힌 수량은 1로 채우지 않고 비워 둔다
        assertThat(count("""
                SELECT COUNT(*) FROM document_items i JOIN documents d ON d.id = i.document_id
                WHERE d.photo_id = %d AND i.quantity IS NULL""".formatted(photoOf(id)))).isEqualTo(5);
        // 관리팀 화면에서도 그리스 서류는 부품종류가 보인다. 차량은 미확인이지만 그리스는 공통 부품이라
        // 차량 없이도 코드가 정해진다(공용소모품 출고, #76)
        JsonNode grease = read(admin(), "/api/documents/" + docIdOf(id, "3013"));
        assertThat(grease.at("/items/0/kind/name").asText()).isEqualTo("그리스");
        assertThat(grease.at("/items/0/mappingMethod").asText()).isEqualTo("REGISTERED_MATCH");
        assertThat(grease.at("/items/0/part/code").asText()).isNotEmpty();
    }

    // ───── 3. AI가 번호를 고쳐 써도 다른 차량에 섞이지 않는다 ─────

    @Test
    void AI가_30퍼센트를_3097로_고쳐_보내도_3099에_섞이지_않고_따로_차량_미확인이_된다() throws Exception {
        aiContent.set(MEMO_AI.replace("\"30%:\"", "\"3097\""));
        long id = registerPhoto(mechanic(), "OUT");

        assertThat(rowsOfPhoto(id)).containsExactly(
                "3040 | 미확인 | 옆 싸이드 (시그널 등(1)",
                "(없음) | 미확인 | 에야드로이 assy(없음), 펩어 (쉐뜀)(없음)",
                "3225 | 미확인 | 후왕벨트(2)",
                "3099 | 미확인 | 파워워(6), 전/M 쇼하(1), 전활대고무(2)",
                "3061 | 미확인 | 밧테리(없음), 그리스(없음)",
                "3013 | 미확인 | 그리스(없음)");
        // OCR에 없는 번호라 비웠다는 사실이 판독 로그에 남는다
        assertThat(aiRaw(id).get("OCR로_맞춘_칸").toString()).contains("3097").contains("OCR에 없는 번호라 차량 미확인");
    }

    // ───── 5. 등록된 차량이면 차량마다 연결 ─────

    @Test
    void 등록된_차량의_끝_4자리면_서류_3건이_각_차량에_연결된다() throws Exception {
        ocrAnswer.set(ocr("12/13", "3177: 와이퍼 고무 2개", "3181 밧테리 교환", "그리스", "3125 후왕벨트 1개", "전활대고무 2개"));
        aiContent.set(item("3177:", "3177", "와이퍼 고무", 2) + item("3181", null, "밧테리", null)
                + item("", null, "그리스", null) + item("3125", null, "후왕벨트", 1) + item("", null, "전활대고무", 2));
        long id = registerPhoto(mechanic(), "OUT");

        assertThat(rowsOfPhoto(id)).containsExactly(
                "3177 | 79아3177 | 와이퍼 고무(2)",
                "3181 | 79아3181 | 밧테리(없음), 그리스(없음)",
                "3125 | 79아3125 | 후왕벨트(1), 전활대고무(2)");
    }

    @Test
    void 끝_2자리만_적힌_번호는_서류는_나뉘지만_차량은_연결하지_않는다() throws Exception {
        // 2026-12-21 결정: 끝 2자리로 연결하면 잘못 붙을 위험이 커서 차량 미확인으로 두고 관리팀이 사진을 보고 고른다
        ocrAnswer.set(ocr("12/13", "77 와이퍼 고무 2개", "81 밧테리 교환", "그리스", "25 후왕벨트 1개", "전활대고무 2개"));
        aiContent.set(item("77", "77", "와이퍼 고무", 2) + item("81", null, "밧테리", null) + item("", null, "그리스", null)
                + item("25", null, "후왕벨트", 1) + item("", null, "전활대고무", 2));
        long id = registerPhoto(mechanic(), "OUT");

        assertThat(rowsOfPhoto(id)).containsExactly(
                "77 | 미확인 | 와이퍼 고무(2)",
                "81 | 미확인 | 밧테리(없음), 그리스(없음)",
                "25 | 미확인 | 후왕벨트(1), 전활대고무(2)");
    }

    // ───── 5-1. staging에서 실제 사진을 읽어 나온 문제(2026-12-28) ─────

    @Test
    void 차량번호가_날짜와_같은_줄에_있어도_차량_한_대_서류_1건으로_연결된다() throws Exception {
        // 화이트보드 "26.11.03 3186": 띄어쓰기를 지우고 비교해 3186을 033186의 일부로 보고 품목마다 "차량 미확인"이 됐다
        ocrAnswer.set(ocr("26.11.03 3186", "작업: 브레이크 정비", "- 라이닝 8", "- 챔바 1EA", "- 허브리데나 2개", "- 구리스 1통"));
        aiContent.set(header("3186") + line("3186", "라이닝", 8, "") + "," + line("3186", "챔바", 1, "EA") + ","
                + line("3186", "허브리데나", 2, "개") + "," + line("3186", "구리스", 1, "통") + "]}");
        long board = registerPhoto(mechanic(), "OUT");
        assertThat(rowsOfPhoto(board))
                .containsExactly("3186 | 79아3186 | 라이닝(8), 챔바(1), 허브리데나(2), 구리스(1)");

        // 종이 메모 "2026-10-08 3109"
        ocrAnswer.set(ocr("2026-10-08 3109", "작업 : 클러치 교환", "디스크 x1", "클러치 삼발이 x1", "스러스트 B/R x1", "밋션오일 x 8L"));
        aiContent.set(header("3109") + line("3109", "디스크", 1, "") + "," + line("3109", "클러치 삼발이", 1, "") + ","
                + line("3109", "스러스트 B/R", 1, "") + "," + line("3109", "밋션오일", 8, "L") + "]}");
        long memo = registerPhoto(mechanic(), "OUT");
        assertThat(rowsOfPhoto(memo))
                .containsExactly("3109 | 79아3109 | 디스크(1), 클러치 삼발이(1), 스러스트 B/R(1), 밋션오일(8)");
    }

    @Test
    void 품명에_붙은_수량과_교환은_나누고_안_적힌_수량은_비워_둔다() throws Exception {
        // 화이트보드 "3174: 톱니벨트B79 1개 교환": AI가 줄을 통째로 품명에 넣고 수량을 비웠다
        ocrAnswer.set(ocr("11/26", "3174: 톱니벨트B79 1개 교환", "정차벨 스위치 2개 \"", "3120: 데루등 1개 \"",
                "3104: 미니빽 ASSY 교환", "3165: 에어샵고무 2개 \"", "3175: 구리스"));
        aiContent.set(header("") + line("3174", "톱니벨트B79 1개 교환", null, "") + ","
                + line("", "정차벨 스위치 2개", null, "") + "," + line("3120", "데루등 1개", null, "") + ","
                + line("3104", "미니빽 ASSY 교환", null, "") + "," + line("3165", "에어샵고무", 2, "개") + ","
                + line("3175", "구리스", null, "") + "]}");
        long id = registerPhoto(mechanic(), "OUT");
        assertThat(rowsOfPhoto(id)).containsExactly(
                "3174 | 79아3174 | 톱니벨트B79(1), 정차벨 스위치(2)",
                "3120 | 79아3120 | 데루등(1)",
                "3104 | 79아3104 | 미니빽 ASSY(없음)",
                "3165 | 79아3165 | 에어샵고무(2)",
                "3175 | 79아3175 | 구리스(없음)");
        // 무엇을 나눴는지 판독 로그에 남는다
        assertThat(aiRaw(id).get("품명에서_나눈_칸").toString()).contains("톱니벨트B79 1개 교환");
    }

    @Test
    void 품명_칸에_품번만_적힌_줄은_그_품번의_부품에_연결된다() throws Exception {
        // 정비일지 12/9(staging D261228-105): 29630-84300을 맞게 읽고도 "추천 없음"이 됐다
        ocrAnswer.set(ocr("정비일지", "12/9", "3116", "29630-84300", "1EA", "3116", "DEF", "10리터"));
        aiContent.set(header("") + line("3116", "29630-84300", 1, "EA") + "," + line("3116", "DEF", 10, "리터") + "]}");
        long id = registerPhoto(mechanic(), "OUT");
        assertThat(rowsOfPhoto(id)).containsExactly("3116 | 79아3116 | 29630-84300(1), DEF(10)");
        JsonNode items = read(admin(), "/api/documents/" + id).get("items");
        assertThat(items.at("/0/part/code").asText()).isEqualTo("EXH-D2-006");
        assertThat(items.at("/0/mappingMethod").asText()).isEqualTo("PART_NO_MATCH");
        assertThat(items.at("/1/part/code").asText()).isEqualTo("EXH-IC-001");
    }

    /** 2026-12-29 staging에서 실제로 잘못 읽힌 품명. 글자는 그대로 두고 정답표의 부품종류가 추천에 있어야 한다 */
    @Test
    void 잘못_읽은_품명은_글자를_그대로_두고_비슷한_부품종류를_추천한다() throws Exception {
        ocrAnswer.set(ocr("정비일지", "3186", "챙바", "1EA", "3174", "톱니 벨트 B791개", "3101", "훨씬서", "1EA",
                "3116", "DPF 차입센서", "1EA", "하이드로카본 도징도를", "운반비", "1EA"));
        aiContent.set(header("") + line("3186", "챙바", 1, "EA") + "," + line("3174", "톱니 벨트 B791개", 0, "") + ","
                + line("3101", "훨씬서", 1, "EA") + "," + line("3116", "DPF 차입센서", 1, "EA") + ","
                + line("", "하이드로카본 도징도를", 7, "") + "," + line("", "운반비", 1, "EA") + "]}");
        long id = registerPhoto(mechanic(), "OUT");
        assertThat(rowsOfPhoto(id)).containsExactly("3186 | 79아3186 | 챙바(1)", "3174 | 79아3174 | 톱니 벨트 B79(1)",
                "3101 | 79아3101 | 훨씬서(1)",
                "3116 | 79아3116 | DPF 차입센서(1), 하이드로카본 도징도를(7), 운반비(1)");
        List<String> rows = new ArrayList<>();
        for (String plate : List.of("3186", "3174", "3101", "3116")) {
            read(admin(), "/api/documents/" + docIdOf(id, plate)).get("items").forEach(i -> rows.add(
                    i.get("readName").asText() + " " + i.at("/part/code").asText() + " " + recommended(i) + " " + checkCodes(i)));
        }
        // 톱니벨트 B79의 별칭은 거래처(새한상사) 고정이라, 맞게 읽어도 출고에서는 관리팀이 부품을 고른다(정답표도 같음)
        assertThat(rows).containsExactly("null  [브레이크 챔버] [UNREGISTERED_NAME true]",
                "톱니 벨트 B791개  [] [UNREGISTERED_NAME true, NAME_CHECK false]",
                "null  [ABS 센서] [UNREGISTERED_NAME true]", "null  [DPF 차압센서] [UNREGISTERED_NAME true]",
                "null  [HC 도징노즐] [UNREGISTERED_NAME true, QUANTITY_CHECK false]",
                "null  [] [UNREGISTERED_NAME true]");
        // 화면에는 모두 AI 추천으로 나오므로 품명이 비슷해서 올린 추천은 판독 기록에 남는다
        assertThat(jdbc.sql("SELECT ai_raw::text FROM reading_jobs WHERE document_id = :id AND kind = 'RECOMMEND'")
                .param("id", docIdOf(id, "3116")).query(String.class).single())
                .contains("비슷한_이름").contains("DPF 차압센서");
    }

    @Test
    void 추천을_승인하면_부품이_연결되고_다음부터는_같은_글자를_바로_연결한다() throws Exception {
        // PRD: 손글씨가 "라이딩"으로 읽혀도 추천을 승인하면 별칭으로 학습된다
        ocrAnswer.set(ocr("정비일지", "3116", "DPI 차입센서", "1EA"));
        aiContent.set(header("") + line("3116", "DPI 차입센서", 1, "EA") + "]}");
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT");
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        MockHttpSession admin = admin();
        JsonNode doc = read(admin, "/api/documents/" + id);
        assertThat(doc.get("canApprove").asBoolean()).isFalse();
        call(post("/api/documents/" + id + "/items/" + doc.at("/items/0/id").asLong() + "/recommendation"), admin,
                Map.of("version", doc.get("version").asLong(), "kindName", "DPF 차압센서"), 200);
        doc = read(admin, "/api/documents/" + id);
        assertThat(doc.at("/items/0/rawName").asText()).isEqualTo("DPI 차입센서");
        assertThat(doc.at("/items/0/part/code").asText()).isEqualTo("EXH-D2-011");
        assertThat(doc.get("canApprove").asBoolean()).isTrue();

        JsonNode next = read(admin, "/api/documents/" + registerPhoto(mech, "OUT")).at("/items/0");
        assertThat(next.at("/part/code").asText()).isEqualTo("EXH-D2-011");
        assertThat(next.get("rawName").asText()).isEqualTo("DPI 차입센서");
    }

    @Test
    void AI가_추천에_답하지_않아도_비슷한_부품종류는_추천한다() throws Exception {
        recommendFails.set(true);
        ocrAnswer.set(ocr("정비일지", "3116", "하이드로카본 도징도를", "1EA", "운반비", "1EA"));
        aiContent.set(header("") + line("3116", "하이드로카본 도징도를", 1, "EA") + "," + line("3116", "운반비", 1, "EA") + "]}");
        JsonNode items = read(admin(), "/api/documents/" + registerPhoto(mechanic(), "OUT")).get("items");
        assertThat(recommended(items.get(0))).containsExactly("HC 도징노즐");
        assertThat(items.at("/0/mappingMethod").asText()).isEqualTo("AI_RECOMMENDED");
        assertThat(items.at("/1/mappingMethod").asText()).isEqualTo("UNREGISTERED");
    }

    @Test
    void 확인_표시만_있는_서류는_승인할_수_있고_수량을_저장하면_수량_확인이_사라진다() throws Exception {
        ocrAnswer.set(ocr("정비일지", "3116", "하이드로카본 도징노즐"));
        aiContent.set(header("") + line("3116", "하이드로카본 도징노즐", 1, "") + "]}");
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT");
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        MockHttpSession admin = admin();
        JsonNode doc = read(admin, "/api/documents/" + id);
        assertThat(checkCodes(doc.at("/items/0"))).containsExactly("QUANTITY_CHECK false");
        assertThat(doc.get("canApprove").asBoolean()).isTrue();
        long item = doc.at("/items/0/id").asLong();
        call(put("/api/documents/" + id + "/items/" + item + "/values"), admin,
                Map.of("version", doc.get("version").asLong(), "quantity", 1), 200);
        assertThat(checkCodes(read(admin, "/api/documents/" + id).at("/items/0"))).isEmpty();
    }

    @Test
    void 입고는_OCR이_못_읽은_수량을_비우고_비슷한_부품종류도_추천하지_않는다() throws Exception {
        ocrAnswer.set(ocr("거래명세서", "챙바"));
        aiContent.set(header("").replace("정비일지", "거래명세서") + line("", "챙바", 1, "") + "]}");
        long id = registerPhoto(mechanic(), "IN");
        assertThat(rowsOfPhoto(id)).containsExactly("(없음) | 미확인 | 챙바(없음)");
        assertThat(recommended(read(admin(), "/api/documents/" + id).at("/items/0"))).isEmpty();
    }

    private static List<String> recommended(JsonNode item) {
        List<String> names = new ArrayList<>();
        item.get("recommendations").forEach(r -> names.add(r.get("name").asText()));
        return names;
    }

    private static List<String> checkCodes(JsonNode item) {
        List<String> codes = new ArrayList<>();
        item.get("checks").forEach(c -> codes.add(c.get("code").asText() + " " + c.get("blocking").asBoolean()));
        return codes;
    }

    /** 정비일지 11/21: 네 줄 모두 3147인데 147, 3/47, 3/47, 3/447로 읽혔다(2026-12-28 staging D261228-100·107·108) */
    private void 네_줄_모두_3147인_정비일지() throws Exception {
        ocrAnswer.set(ocr("정비일지", "11/21", "147", "A/FILTER", "1EA", "3/47", "경유휠타 1차", "1", "3/47", "연료휠타 2차", "1개",
                "3/447", "드라이어 카트리지", "1EA"));
        aiContent.set(header("") + line("147", "A/FILTER", 1, "EA") + "," + line("3/47", "경유휠타 1차", 1, "") + ","
                + line("3/47", "연료휠타 2차", 1, "개") + "," + line("3/447", "드라이어 카트리지", 1, "EA") + "]}");
    }

    @Test
    void 한_차량의_번호가_줄마다_다르게_읽혀도_서류_1건으로_합치고_확인_표시를_한다() throws Exception {
        네_줄_모두_3147인_정비일지();
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT");
        // 적힌 글자는 모두 남고, 품목은 종이에 적힌 순서다
        assertThat(rowsOfPhoto(id)).containsExactly(
                "3/47, 147, 3/447 | 79아3147 | A/FILTER(1), 경유휠타 1차(1), 연료휠타 2차(1), 드라이어 카트리지(1)");
        JsonNode doc = read(admin(), "/api/documents/" + id);
        List<String> codes = new ArrayList<>();
        doc.get("items").forEach(i -> codes.add(i.at("/part/code").asText()));
        assertThat(codes).containsExactly("FLT-D3-002", "FLT-D2-003", "FLT-D2-004", "AIR-D3-002");
        List<String> checks = new ArrayList<>();
        doc.get("checks").forEach(c -> checks.add(c.get("code").asText() + " " + c.get("blocking").asBoolean()));
        assertThat(checks).contains("PLATE_LAST_DIGITS false");
        // 다시 읽어도 1건 그대로다
        call(post("/api/documents/mine/" + id + "/reread"), mech, Map.of(), 200);
        readingJobRunner.runPendingNow();
        assertThat(rowsOfPhoto(id)).containsExactly(
                "3/47, 147, 3/447 | 79아3147 | A/FILTER(1), 경유휠타 1차(1), 연료휠타 2차(1), 드라이어 카트리지(1)");
    }

    @Test
    void 차량이_두_대거나_네_자리를_갖춘_다른_번호면_합치지_않는다() throws Exception {
        // 등록된 차량이 두 대면 147이 어느 차량인지 알 수 없다
        ocrAnswer.set(ocr("11/21", "3147", "연료휠타 2차", "1", "3101", "휠센서", "1", "147", "드라이어 카트리지", "1"));
        aiContent.set(header("") + line("3147", "연료휠타 2차", 1, "") + "," + line("3101", "휠센서", 1, "") + ","
                + line("147", "드라이어 카트리지", 1, "") + "]}");
        assertThat(rowsOfPhoto(registerPhoto(mechanic(), "OUT"))).containsExactly(
                "3147 | 79아3147 | 연료휠타 2차(1)", "3101 | 79아3101 | 휠센서(1)", "147 | 미확인 | 드라이어 카트리지(1)");

        // 9147은 아직 등록하지 않은 다른 버스일 수 있고, 47은 숫자가 두 개 모자라다
        ocrAnswer.set(ocr("11/21", "3147", "연료휠타 2차", "1", "9147", "휠센서", "1", "47", "드라이어 카트리지", "1"));
        aiContent.set(header("") + line("3147", "연료휠타 2차", 1, "") + "," + line("9147", "휠센서", 1, "") + ","
                + line("47", "드라이어 카트리지", 1, "") + "]}");
        assertThat(rowsOfPhoto(registerPhoto(mechanic(), "OUT"))).containsExactly(
                "3147 | 79아3147 | 연료휠타 2차(1)", "9147 | 미확인 | 휠센서(1)", "47 | 미확인 | 드라이어 카트리지(1)");
    }

    @Test
    void 이미_나뉜_사진을_다시_읽을_때는_합치지_않아_부품이_두_번_들어가지_않는다() throws Exception {
        ocrAnswer.set(ocr("11/21", "3147", "연료휠타 2차", "1", "9147", "드라이어 카트리지", "1"));
        aiContent.set(header("") + line("3147", "연료휠타 2차", 1, "") + "," + line("9147", "드라이어 카트리지", 1, "") + "]}");
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT");
        // 다시 읽으니 9147이 147로 읽혔다. 드라이어 카트리지는 이미 9147 서류에 있다
        ocrAnswer.set(ocr("11/21", "3147", "연료휠타 2차", "1", "147", "드라이어 카트리지", "1"));
        aiContent.set(header("") + line("3147", "연료휠타 2차", 1, "") + "," + line("147", "드라이어 카트리지", 1, "") + "]}");
        call(post("/api/documents/mine/" + id + "/reread"), mech, Map.of(), 200);
        readingJobRunner.runPendingNow();
        assertThat(rowsOfPhoto(id)).containsExactly(
                "3147 | 79아3147 | 연료휠타 2차(1)", "9147 | 미확인 | 드라이어 카트리지(1)");
    }

    // ───── 6. 정비원 취소는 누른 차량 한 건만, 확인은 같은 사진의 서류 모두 ─────

    @Test
    void 취소하면_누른_차량_서류_1건만_취소되고_나머지_5건은_확인_대기로_남는다() throws Exception {
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT");
        long pressed = docIdOf(id, "3225");
        JsonNode doc = call(post("/api/documents/mine/" + pressed + "/cancel"), mech, Map.of("reason", "잘못 읽음"), 200);

        assertThat(count("SELECT COUNT(*) FROM documents WHERE photo_id = %d AND status = 'MECHANIC_CANCELLED'"
                .formatted(photoOf(id)))).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM documents WHERE photo_id = %d AND status = 'MECHANIC_PENDING'"
                .formatted(photoOf(id)))).isEqualTo(5);
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs a JOIN documents d ON d.id = a.document_id
                WHERE d.photo_id = %d AND a.action = 'DOC_MECHANIC_CANCEL' AND a.reason = '잘못 읽음'"""
                .formatted(photoOf(id)))).isEqualTo(1);
        assertThat(doc.get("status").asText()).isEqualTo("MECHANIC_CANCELLED");
        assertThat(doc.at("/samePhotoDocs/0/status").asText()).isEqualTo("MECHANIC_PENDING");
    }

    @Test
    void 한_건을_취소한_뒤_확인하면_취소한_서류는_빼고_나머지_5건만_검토_대기로_넘어간다() throws Exception {
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT");
        long cancelled = docIdOf(id, "3225");
        call(post("/api/documents/mine/" + cancelled + "/cancel"), mech, Map.of(), 200);
        call(post("/api/documents/mine/" + docIdOf(id, "3099") + "/confirm"), mech, Map.of(), 200);

        assertThat(count("SELECT COUNT(*) FROM documents WHERE photo_id = %d AND status = 'REVIEW_PENDING'"
                .formatted(photoOf(id)))).isEqualTo(5);
        assertThat(count("SELECT COUNT(*) FROM documents WHERE id = %d AND status = 'MECHANIC_CANCELLED'"
                .formatted(cancelled))).isEqualTo(1);
    }

    @Test
    void 확인하면_같은_사진의_6건이_모두_검토_대기로_넘어가고_이력이_6줄_남는다() throws Exception {
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT");
        // 나뉜 서류 중 아무거나 눌러도 같다(3099 서류를 누름)
        long pressed = docIdOf(id, "3099");
        call(post("/api/documents/mine/" + pressed + "/confirm"), mech, Map.of(), 200);

        assertThat(count("SELECT COUNT(*) FROM documents WHERE photo_id = %d AND status = 'REVIEW_PENDING'"
                .formatted(photoOf(id)))).isEqualTo(6);
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs a JOIN documents d ON d.id = a.document_id
                WHERE d.photo_id = %d AND a.action = 'DOC_MECHANIC_CONFIRM'""".formatted(photoOf(id)))).isEqualTo(6);
        // 함께 넘어간 5건의 이력에는 실제로 누른 서류가 남는다
        assertThat(count("""
                SELECT COUNT(*) FROM audit_logs a JOIN documents d ON d.id = a.document_id
                WHERE d.photo_id = %d AND a.action = 'DOC_MECHANIC_CONFIRM'
                  AND a.detail ->> '같은_사진으로_함께_처리' = (SELECT doc_no FROM documents WHERE id = %d)"""
                .formatted(photoOf(id), pressed))).isEqualTo(5);
    }

    // ───── 7. 한 건만 반려 → 같은 종이를 통째로 다시 찍기 ─────

    @Test
    void 한_건만_반려하고_같은_종이를_다시_찍으면_그_차량_서류_1건만_새로_생긴다() throws Exception {
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT");
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        long rejected = docIdOf(id, "3225");
        MockHttpSession admin = admin();
        JsonNode detail = read(admin, "/api/documents/" + rejected);
        call(post("/api/documents/" + rejected + "/reject"), admin,
                Map.of("version", detail.get("version").asLong(), "reason", "수량 확인"), 200);

        var request = multipart("/api/documents/mine/" + rejected + "/reshoot")
                .file(new MockMultipartFile("photo", "doc.jpg", "image/jpeg", jpeg()));
        long fresh = json.readTree(mvc.perform(request.session(mech).with(csrf())).andReturn().getResponse()
                .getContentAsString(StandardCharsets.UTF_8)).get("id").asLong();
        readingJobRunner.runPendingNow();

        assertThat(rowsOfPhoto(fresh)).containsExactly("3225 | 미확인 | 후왕벨트(2)");
        assertThat(count("SELECT COUNT(*) FROM documents WHERE reshoot_of = %d".formatted(rejected))).isEqualTo(1);
        assertThat(read(mech, "/api/documents/mine")).hasSize(7); // 처음 6건 + 다시 찍은 1건
    }

    // ───── 8. 한 건만 다시 읽기 ─────

    @Test
    void 한_건만_다시_읽으면_그_서류_품목만_바뀌고_서류_수는_그대로다() throws Exception {
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT");
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        long target = docIdOf(id, "3099");
        List<String> before = rowsOfPhoto(id);
        // 다시 읽을 때는 AI가 "파워워"를 "파워"로 나눴다고 하자(사진 전체를 다시 읽음)
        aiContent.set(MEMO_AI.replace("\"원문품명\":\"파워워\"", "\"원문품명\":\"파워\""));
        MockHttpSession admin = admin();
        call(post("/api/documents/" + target + "/reread"), admin,
                Map.of("version", read(admin, "/api/documents/" + target).get("version").asLong()), 200);
        readingJobRunner.runPendingNow();

        List<String> after = new ArrayList<>(before);
        after.set(3, "3099 | 미확인 | 파워(6), 전/M 쇼하(1), 전활대고무(2)");
        assertThat(rowsOfPhoto(id)).containsExactlyElementsOf(after);
        assertThat(count("SELECT COUNT(*) FROM documents WHERE photo_id = %d".formatted(photoOf(id)))).isEqualTo(6);
        assertThat(read(admin, "/api/documents/" + target).get("readStatus").asText()).isEqualTo("DONE");
        // 지운 줄은 그 서류의 수정이력에만 남는다
        assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE action = 'ITEM_DELETE' AND document_id = %d"
                .formatted(target))).isEqualTo(3);
    }

    @Test
    void 정비원이_한_건만_다시_읽어도_다른_차량_서류는_그대로다() throws Exception {
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT");
        long target = docIdOf(id, "3099");
        List<String> after = new ArrayList<>(rowsOfPhoto(id));
        aiContent.set(MEMO_AI.replace("\"원문품명\":\"파워워\"", "\"원문품명\":\"파워\""));
        call(post("/api/documents/mine/" + target + "/reread"), mech, Map.of(), 200);
        readingJobRunner.runPendingNow();

        after.set(3, "3099 | 미확인 | 파워(6), 전/M 쇼하(1), 전활대고무(2)");
        assertThat(rowsOfPhoto(id)).containsExactlyElementsOf(after);
        assertThat(count("""
                SELECT COUNT(*) FROM documents WHERE photo_id = %d AND status = 'MECHANIC_PENDING'
                  AND mechanic_deadline_at IS NOT NULL""".formatted(photoOf(id)))).isEqualTo(6);
    }

    @Test
    void 다시_읽은_사진에_이_서류의_차량이_없으면_판독_실패로_사유를_남긴다() throws Exception {
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT");
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        long target = docIdOf(id, "3099");
        aiContent.set(MEMO_AI.replace("\"3099:\"", "\"\""));
        MockHttpSession admin = admin();
        call(post("/api/documents/" + target + "/reread"), admin,
                Map.of("version", read(admin, "/api/documents/" + target).get("version").asLong()), 200);
        readingJobRunner.runPendingNow();

        JsonNode doc = read(admin, "/api/documents/" + target);
        assertThat(doc.get("readStatus").asText()).isEqualTo("FAILED");
        assertThat(doc.get("readError").asText()).contains("이 서류의 차량(3099)을 찾지 못했습니다");
        assertThat(count("SELECT COUNT(*) FROM documents WHERE photo_id = %d".formatted(photoOf(id)))).isEqualTo(6);
    }

    // ───── 9. 그대로여야 하는 것 ─────

    @Test
    void 차량이_한_대인_출고_서류는_지금처럼_1건이고_서류_전체의_차량번호를_쓴다() throws Exception {
        ocrAnswer.set(ocr("2026-12-08", "3106번", "리덕션 기어오일 6L", "사이드 미러 1"));
        aiContent.set(header("3106번") + "{\"차량번호\":\"3106번\",\"원문품명\":\"리덕션 기어오일\",\"수량\":6},"
                + "{\"차량번호\":\"\",\"원문품명\":\"사이드 미러\",\"수량\":1}]}");
        long id = registerPhoto(mechanic(), "OUT");
        assertThat(rowsOfPhoto(id)).containsExactly("3106번 | 79아3106 | 리덕션 기어오일(6), 사이드 미러(1)");
        assertThat(count("SELECT COUNT(*) FROM audit_logs WHERE document_id = %d AND action = 'DOC_SPLIT'"
                .formatted(id))).isZero();
    }

    @Test
    void 입고_서류는_품목에_번호가_있어도_나누지_않는다() throws Exception {
        ocrAnswer.set(ocr("한라부품상사", "3040 후미등", "1", "3099 와이퍼", "2"));
        aiContent.set("{\"문서종류\":\"거래명세서\",\"거래처\":\"한라부품상사\",\"일자\":\"\",\"판독상태\":\"성공\",\"품목\":["
                + "{\"차량번호\":\"3040\",\"원문품명\":\"후미등\",\"수량\":1},"
                + "{\"차량번호\":\"3099\",\"원문품명\":\"와이퍼\",\"수량\":2}]}");
        long id = registerPhoto(mechanic(), "IN");
        assertThat(count("SELECT COUNT(*) FROM documents WHERE photo_id = %d".formatted(photoOf(id)))).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM document_items WHERE document_id = %d".formatted(id))).isEqualTo(2);
    }

    @Test
    void 등록_차량이_두_대인데_AI가_번호를_나누지_못하면_AI를_부른_뒤_나눠_찍게_한다() throws Exception {
        ocrAnswer.set(ocr("정비일지", "3164", "와이퍼 날", "2EA", "3124", "LED 헤드램프", "1개"));
        aiContent.set(header("3164") + "{\"차량번호\":\"3164\",\"원문품명\":\"와이퍼 날\",\"수량\":2},"
                + "{\"차량번호\":\"\",\"원문품명\":\"LED 헤드램프\",\"수량\":1}]}");
        MockHttpSession mech = mechanic();
        long id = registerPhoto(mech, "OUT");

        assertThat(read(mech, "/api/documents/mine/" + id).get("retakeReason").asText())
                .isEqualTo(SettingKey.RETAKE_SEVERAL_VEHICLES.defaultValue());
        assertThat(aiReadCalls.get()).isEqualTo(1);
        assertThat(count("SELECT COUNT(*) FROM documents WHERE photo_id = %d".formatted(photoOf(id)))).isEqualTo(1);
        JsonNode log = aiRaw(id);
        assertThat(log.get("판정").asText()).isEqualTo("차량 두 대 이상");
        assertThat(log.get("품목의_차량번호").toString()).contains("3164");

        // AI가 두 번호를 모두 적었으면 나눠 찍게 하지 않고 서류 2건으로 나눈다
        aiContent.set(header("3164") + "{\"차량번호\":\"3164\",\"원문품명\":\"와이퍼 날\",\"수량\":2},"
                + "{\"차량번호\":\"3124\",\"원문품명\":\"LED 헤드램프\",\"수량\":1}]}");
        long split = registerPhoto(mech, "OUT");
        assertThat(rowsOfPhoto(split)).containsExactly("3164 | 79아3164 | 와이퍼 날(2)", "3124 | 79아3124 | LED 헤드램프(1)");
    }

    // ───── 10. V10 ─────

    @Test
    void 개발_DB에_저장된_예전_판독_지시문에도_V10이_코드와_같은_문장을_넣고_토큰_한도를_올린다() throws Exception {
        String v9 = migration("V10__read_prompt_vehicle_per_item.sql");
        for (SettingKey key : List.of(SettingKey.AI_OCR_READ_PROMPT, SettingKey.AI_READ_PROMPT)) {
            String now = key.defaultValue();
            assertThat(now).as(key.key()).contains(VEHICLE_PER_ITEM).contains("[{\"차량번호\":\"\",\"원문품명\":\"\"")
                    // 그대로여야 하는 문장
                    .contains("운반비·공임 같은 줄도 빼지 않습니다");
            String before = now.replace(VEHICLE_PER_ITEM, "")
                    .replace("[{\"차량번호\":\"\",\"원문품명\":\"\"", "[{\"원문품명\":\"\"");
            try {
                setting(key, before);
                jdbc.sql(v9).update();
                assertThat(stored(key)).as(key.key()).isEqualTo(now);
                jdbc.sql(v9).update();
                assertThat(stored(key)).as(key.key()).isEqualTo(now); // 두 번 들어가지 않는다

                setting(key, "관리자가 직접 쓴 지시문");
                jdbc.sql(v9).update();
                assertThat(stored(key)).isEqualTo("관리자가 직접 쓴 지시문");
            } finally {
                setting(key, now);
            }
        }
        assertThat(SettingKey.AI_OCR_READ_PROMPT.defaultValue()).contains("작업 내용이나 고장 증상");
        try {
            setting(SettingKey.AI_READ_MAX_TOKENS, "2000");
            jdbc.sql(v9).update();
            assertThat(stored(SettingKey.AI_READ_MAX_TOKENS)).isEqualTo("4000");
            assertThat(SettingKey.AI_READ_MAX_TOKENS.defaultValue()).isEqualTo("4000");
            // 관리자가 바꾼 값은 그대로
            setting(SettingKey.AI_READ_MAX_TOKENS, "3000");
            jdbc.sql(v9).update();
            assertThat(stored(SettingKey.AI_READ_MAX_TOKENS)).isEqualTo("3000");
        } finally {
            setting(SettingKey.AI_READ_MAX_TOKENS, SettingKey.AI_READ_MAX_TOKENS.defaultValue());
        }
    }

    // ───── 준비물 ─────

    /** 같은 사진의 서류를 id 순서로 "적힌 번호 | 연결 차량 | 품목(수량), …" 한 줄씩 */
    private List<String> rowsOfPhoto(long documentId) {
        return jdbc.sql("""
                SELECT coalesce(d.raw_plate, '(없음)') || ' | ' || coalesce(v.plate_no, '미확인') || ' | '
                       || string_agg(i.raw_name || '(' || coalesce(trim_scale(i.quantity)::text, '없음') || ')', ', '
                                     ORDER BY i.line_no)
                FROM documents d
                LEFT JOIN vehicles v ON v.id = d.vehicle_id
                JOIN document_items i ON i.document_id = d.id
                WHERE d.photo_id = (SELECT photo_id FROM documents WHERE id = :id)
                GROUP BY d.id, d.raw_plate, v.plate_no
                ORDER BY d.id""").param("id", documentId).query(String.class).list();
    }

    private long photoOf(long documentId) {
        return jdbc.sql("SELECT photo_id FROM documents WHERE id = :id").param("id", documentId)
                .query(Long.class).single();
    }

    /** 같은 사진에서 적힌 번호가 rawPlate인 서류 */
    private long docIdOf(long documentId, String rawPlate) {
        return jdbc.sql("""
                SELECT id FROM documents WHERE raw_plate = :plate
                  AND photo_id = (SELECT photo_id FROM documents WHERE id = :id)""")
                .param("plate", rawPlate).param("id", documentId).query(Long.class).single();
    }

    private static List<String> names(JsonNode items) {
        List<String> out = new ArrayList<>();
        items.forEach(i -> out.add(i.get("rawName").asText()));
        return out;
    }

    private static String header(String plate) {
        return "{\"문서종류\":\"정비일지\",\"거래처\":\"\",\"차량번호\":\"" + plate
                + "\",\"일자\":\"\",\"판독상태\":\"성공\",\"품목\":[";
    }

    /** 첫 품목이면 header를 붙이고, 마지막 품목(전활대고무)이면 닫는다. 등록 차량 시험 전용 */
    private static String item(String plate, String headerPlate, String name, Integer quantity) {
        String start = headerPlate == null ? "," : header(headerPlate);
        String end = "전활대고무".equals(name) ? "]}" : "";
        return start + "{\"차량번호\":\"" + plate + "\",\"원문품명\":\"" + name + "\",\"수량\":" + quantity + "}" + end;
    }

    private long registerPhoto(MockHttpSession session, String direction) throws Exception {
        var request = multipart("/api/documents/mine")
                .file(new MockMultipartFile("photo", "doc.jpg", "image/jpeg", jpeg())).param("direction", direction);
        String text = mvc.perform(request.session(session).with(csrf())).andReturn().getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
        long id = json.readTree(text).get("id").asLong();
        readingJobRunner.runPendingNow();
        return id;
    }

    private JsonNode aiRaw(long documentId) throws Exception {
        String raw = jdbc.sql("SELECT ai_raw::text FROM reading_jobs WHERE document_id = :id AND kind = 'READ' "
                + "ORDER BY id DESC LIMIT 1").param("id", documentId).query(String.class).single();
        return json.readTree(raw);
    }

    private String stored(SettingKey key) {
        return jdbc.sql("SELECT value FROM settings WHERE key = :key").param("key", key.key())
                .query(String.class).single();
    }

    private String migration(String file) throws IOException {
        return new String(getClass().getResourceAsStream("/db/migration/" + file).readAllBytes(),
                StandardCharsets.UTF_8);
    }

    /** 품목 한 줄(단위까지) */
    private static String line(String plate, String name, Integer qty, String unit) {
        return "{\"차량번호\":\"" + plate + "\",\"원문품명\":\"" + name + "\",\"수량\":" + qty + ",\"단위\":\"" + unit + "\"}";
    }

    private void setting(SettingKey key, String value) {
        jdbc.sql("UPDATE settings SET value = :v WHERE key = :k").param("v", value).param("k", key.key()).update();
    }

    /** 구글 Vision 응답 모양(RetakeAndOcrReadingTest.google과 같음). 한 줄 = 한 문단, 띄어쓰기 = 단어 */
    private String ocr(String... texts) throws Exception {
        List<Map<String, Object>> paragraphs = new ArrayList<>();
        int y = 100;
        for (String t : texts) {
            List<Map<String, Object>> words = new ArrayList<>();
            String[] parts = t.split(" ");
            for (int i = 0; i < parts.length; i++) {
                List<Map<String, Object>> symbols = new ArrayList<>();
                for (int c = 0; c < parts[i].length(); c++) {
                    Map<String, Object> sym = new HashMap<>(Map.of("text", String.valueOf(parts[i].charAt(c))));
                    if (c == parts[i].length() - 1) {
                        sym.put("property", Map.of("detectedBreak",
                                Map.of("type", i == parts.length - 1 ? "LINE_BREAK" : "SPACE")));
                    }
                    symbols.add(sym);
                }
                int x = 100 + i * 200;
                words.add(Map.of("confidence", 0.97, "symbols", symbols, "boundingBox", Map.of("vertices", List.of(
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

    private static void reply(HttpExchange ex, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().add("Content-Type", "application/json; charset=utf-8");
        ex.sendResponseHeaders(200, bytes.length);
        ex.getResponseBody().write(bytes);
        ex.close();
    }

    /** 흰 종이에 글자가 빽빽한 서류 흉내(사진 상태 판정을 통과한다) */
    private static byte[] jpeg() throws IOException {
        BufferedImage img = new BufferedImage(1600, 1100, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 1600, 1100);
        g.setColor(Color.BLACK);
        g.setFont(new Font(Font.MONOSPACED, Font.BOLD, 26));
        for (int y = 30; y < 1100; y += 32) {
            g.drawString("12/13 3040 SIDE 30% ASSY 3225 BELT 2 3099 POWER 6 3061 BATTERY 3013 GREASE", 10, y);
        }
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "jpg", out);
        return out.toByteArray();
    }
}
