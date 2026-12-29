package com.jeju.inventory.setting;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.reading.ReadMode;
import com.jeju.inventory.support.ApiTest;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.web.MockHttpSession;

/** 운영 설정 화면에는 넘겨받은 관리자가 바꿀 값만 보인다. */
class SettingVisibilityTest extends ApiTest {

    private static final List<String> HIDDEN = List.of("stock.opening_base_date", "reading.simulation_result_in",
            "reading.simulation_result_out", "login.temp_password_hours", "photo.blur_min", "photo.dark_min",
            "photo.min_long_side", "ocr.min_confidence_percent", "ai.read_max_tokens", "ai.recommend_max_tokens",
            "ai.timeout_seconds", "ai.retry_count", "ocr.timeout_seconds", "ocr.google_url", "reading.mode", "ai.base_url",
            "ai.model", "ai.read_prompt", "ai.ocr_read_prompt", "ai.recommend_prompt", "reading.vat_included_doc_names",
            "login.max_failures", "login.history_days", "reading.log_days", "import.max_rows", "retake.blurry",
            "retake.dark", "retake.small", "retake.unreadable", "retake.several_vehicles");

    @Autowired
    SettingService settings;
    @Autowired
    SettingRepository repository;
    @Autowired
    AuditService audit;

    @Test
    void 화면에는_회사_규칙이_바뀌면_고칠_11개만_보인다() throws Exception {
        List<String> shown = new ArrayList<>();
        for (JsonNode setting : read(serverAdmin(), "/api/settings")) {
            shown.add(setting.get("key").asText());
        }
        assertThat(HIDDEN).hasSize(30);
        assertThat(shown).doesNotContainAnyElementsOf(HIDDEN).containsExactlyInAnyOrder("price.tolerance_percent", "date_check.days", "shift.day_start", "shift.night_start",
                "closing.deadline_time", "closing.check_start_date", "mechanic.confirm_minutes", "reading.in_doc_names",
                "reading.out_doc_names", "login.idle_minutes_admin", "login.idle_minutes_mechanic");
    }

    @Test
    void 화면에서_뺀_값도_그대로_쓰이고_개발용_스크립트로_바꿀_수_있다() throws Exception {
        MockHttpSession server = serverAdmin();
        assertThat(settings.getInt(SettingKey.OCR_MIN_CONFIDENCE)).isEqualTo(75);
        assertThat(settings.getInt(SettingKey.LOGIN_MAX_FAILURES)).isEqualTo(5);
        assertThat(settings.get(SettingKey.VAT_INCLUDED_DOC_NAMES)).isEqualTo("영수증");
        try {
            // scripts/ai-setup.sh가 부르는 것과 같은 주소
            assertThat(call(put("/api/settings/ai.model"), server, Map.of("value", "시험-모델"), 200)
                    .get("value").asText()).isEqualTo("시험-모델");
            assertThat(settings.get(SettingKey.AI_MODEL)).isEqualTo("시험-모델");
        } finally {
            call(put("/api/settings/ai.model"), server, Map.of("value", SettingKey.AI_MODEL.defaultValue()), 200);
        }
    }

    @Test
    void 개발자가_모두_보기를_켜면_41개가_다_보인다() {
        assertThat(service(repository, "SIMULATION", true).list()).hasSize(41)
                .extracting(SettingService.SettingView::key).containsAll(HIDDEN);
    }

    @Test
    void 새_서버는_처음부터_AI로_판독하고_개발과_시험은_시뮬레이션으로_시작한다() throws Exception {
        assertThat(defaultMode("application-prod.yml")).isEqualTo("AI");
        assertThat(defaultMode("application.yml")).isEqualTo("SIMULATION");

        // 아직 아무 설정도 없는 새 서버를 처음 켰을 때
        SettingRepository empty = mock(SettingRepository.class);
        service(empty, defaultMode("application-prod.yml"), false).run(null);
        ArgumentCaptor<Setting> saved = ArgumentCaptor.forClass(Setting.class);
        verify(empty, times(SettingKey.values().length)).save(saved.capture());
        assertThat(saved.getAllValues()).filteredOn(s -> s.getKey().equals("reading.mode"))
                .extracting(Setting::getValue).containsExactly("AI");
    }

    @Test
    void 이미_저장된_판독_모드는_기본값이_바뀌어도_그대로다() {
        // 시험 DB에는 SIMULATION이 저장되어 있다
        assertThat(service(repository, "AI", false).readMode()).isEqualTo(ReadMode.SIMULATION);
    }

    private SettingService service(SettingRepository settings, String defaultMode, boolean showAll) {
        return new SettingService(settings, audit, json, clock, new AppProperties(null, null, null, null, null, null,
                new AppProperties.Reading(false, 2000, 2, defaultMode), new AppProperties.Setting(showAll), null));
    }

    private static String defaultMode(String file) throws Exception {
        return (String) new YamlPropertySourceLoader().load(file, new ClassPathResource(file)).get(0)
                .getProperty("app.reading.default-mode");
    }
}
