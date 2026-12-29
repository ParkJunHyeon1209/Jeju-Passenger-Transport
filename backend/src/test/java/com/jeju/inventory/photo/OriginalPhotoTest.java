package com.jeju.inventory.photo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.support.ApiTest;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/** 정비원이 찍은 원본을 증빙으로 함께 보관한다(R-11). 화면과 판독은 지금처럼 줄인 사진을 쓴다. */
class OriginalPhotoTest extends ApiTest {

    private static final byte[] SMALL = "줄인 사진".getBytes(StandardCharsets.UTF_8);
    private static final byte[] ORIGINAL = "찍은 그대로의 원본 사진".getBytes(StandardCharsets.UTF_8);

    @MockitoSpyBean
    private PhotoStorage storage;

    @Test
    void 입고와_출고_모두_원본을_먼저_저장하고_화면에는_줄인_사진을_보여_준다() throws Exception {
        for (String direction : new String[]{"IN", "OUT"}) {
            clearInvocations(storage);
            MockHttpSession mech = mechanic();
            JsonNode doc = register(mech, direction, original("image/jpeg"), 200);

            InOrder order = inOrder(storage);
            order.verify(storage).storeOriginal(ORIGINAL, "image/jpeg");
            order.verify(storage).store(SMALL, "image/jpeg");
            Map<String, Object> photo = photoOf(doc);
            assertThat((String) photo.get("original_key")).startsWith("original/").endsWith(".jpg");
            assertThat(storage.load((String) photo.get("original_key"))).isEqualTo(ORIGINAL);
            assertThat(storage.load((String) photo.get("storage_key"))).isEqualTo(SMALL);
            assertThat(mvc.perform(get("/api/photos/" + photo.get("id")).session(mech)).andReturn().getResponse()
                    .getContentAsByteArray()).as(direction).isEqualTo(SMALL);
        }
    }

    @Test
    void 아이폰_원본과_모르는_형식의_원본도_그대로_보관한다() throws Exception {
        assertThat((String) photoOf(register(mechanic(), "OUT", original("image/heic"), 200)).get("original_key"))
                .endsWith(".heic");
        // 열면 실행될 수 있는 그림(SVG)은 그림 형식으로 적지 않는다
        assertThat((String) photoOf(register(mechanic(), "OUT", original("image/svg+xml"), 200)).get("original_key"))
                .endsWith(".bin");
        verify(storage).storeOriginal(ORIGINAL, "application/octet-stream");
    }

    @Test
    void 배포_전에_열어_둔_화면은_원본_없이도_등록되고_원본_칸은_비어_있다() throws Exception {
        assertThat(photoOf(register(mechanic(), "OUT", null, 200)).get("original_key")).isNull();
        verify(storage, never()).storeOriginal(any(), any());
    }

    @Test
    void 원본을_저장하지_못하면_서류를_등록하지_않는다() throws Exception {
        long before = documents();
        doThrow(new IllegalStateException("저장소 연결 끊김")).when(storage).storeOriginal(any(), any());
        register(mechanic(), "OUT", original("image/jpeg"), 500);
        assertThat(documents()).isEqualTo(before);
        verify(storage, never()).store(any(), any());
    }

    private static MockMultipartFile original(String type) {
        return new MockMultipartFile("original", "IMG_0001", type, ORIGINAL);
    }

    private JsonNode register(MockHttpSession mech, String direction, MockMultipartFile original, int expected)
            throws Exception {
        var request = multipart("/api/documents/mine").file(new MockMultipartFile("photo", "photo.jpg", "image/jpeg", SMALL));
        if (original != null) {
            request.file(original);
        }
        return result(mvc.perform(request.param("direction", direction).session(mech).with(csrf())).andReturn(), expected);
    }

    private Map<String, Object> photoOf(JsonNode doc) {
        return jdbc.sql("SELECT p.* FROM photos p JOIN documents d ON d.photo_id = p.id WHERE d.id = :id")
                .param("id", doc.get("id").asLong()).query().singleRow();
    }

    private long documents() {
        return jdbc.sql("SELECT COUNT(*) FROM documents").query(Long.class).single();
    }
}
