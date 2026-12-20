package com.jeju.inventory.setting;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.reading.ReadMode;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Arrays;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 설정값 읽기·바꾸기. 처음 켤 때 없는 키는 기본값으로 채워 두어 관리팀이 화면(A-15)에서 바로 볼 수 있게 한다.
 * 캐시는 두지 않는다(R-13: 처음에는 캐시 없이, 느리면 Spring Cache).
 */
@Service
@Order(10)
@RequiredArgsConstructor
public class SettingService implements ApplicationRunner {

    private static final int MAX_INT_SETTING = 1_000_000;
    private static final List<String> OCR_ENGINES = List.of("GOOGLE", "PADDLE");

    private final SettingRepository repository;
    private final AuditService audit;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        for (SettingKey key : SettingKey.values()) {
            if (!repository.existsById(key.key())) {
                repository.save(new Setting(key.key(), key.defaultValue(), key.description(), Instant.now(clock)));
            }
        }
    }

    @Transactional(readOnly = true)
    public String get(SettingKey key) {
        return repository.findById(key.key())
                .map(Setting::getValue)
                .filter(v -> !Texts.isBlank(v))
                .orElse(key.defaultValue());
    }

    public int getInt(SettingKey key) {
        return Integer.parseInt(get(key).trim());
    }

    public LocalTime getTime(SettingKey key) {
        return LocalTime.parse(get(key).trim());
    }

    public LocalDate getDate(SettingKey key) {
        return LocalDate.parse(get(key).trim());
    }

    public List<String> getList(SettingKey key) {
        return Arrays.stream(get(key).split(",")).map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    public ReadMode readMode() {
        return ReadMode.valueOf(get(SettingKey.READING_MODE).trim().toUpperCase());
    }

    public record SettingView(String key, String value, String defaultValue, SettingKey.Type type,
                              boolean serverAdminOnly, String description, Long updatedBy, Instant updatedAt) {
    }

    @Transactional(readOnly = true)
    public List<SettingView> list() {
        return Arrays.stream(SettingKey.values()).map(key -> {
            Setting s = repository.findById(key.key()).orElse(null);
            return new SettingView(key.key(), s == null ? key.defaultValue() : s.getValue(), key.defaultValue(),
                    key.type(), key.serverAdminOnly(), key.description(),
                    s == null ? null : s.getUpdatedBy(), s == null ? null : s.getUpdatedAt());
        }).toList();
    }

    /** 변경은 수정이력으로 남긴다(A-15). 그때 값이 남으므로 예전 판단 근거를 나중에도 볼 수 있다. */
    @Transactional
    public SettingView update(String rawKey, String value, LoginUser user) {
        SettingKey key = SettingKey.fromKey(rawKey);
        if (key == null) {
            throw ApiException.notFound("설정 항목");
        }
        if (key.serverAdminOnly() && !user.serverAdmin()) {
            throw ApiException.forbidden("AI 연결 설정은 서버 관리 담당만 바꿀 수 있습니다.");
        }
        String normalized = value == null ? "" : value.trim();
        validate(key, normalized);
        Setting setting = repository.findById(key.key())
                .orElseGet(() -> repository.save(new Setting(key.key(), key.defaultValue(), key.description(),
                        Instant.now(clock))));
        String before = setting.getValue();
        setting.change(normalized, user.id(), Instant.now(clock));
        audit.entry(AuditAction.SETTING_UPDATE, AuditTarget.SETTING, null)
                .label(key.key())
                .field(key.key(), before, normalized)
                .by(user.id()).saveIfChanged();
        return list().stream().filter(v -> v.key().equals(key.key())).findFirst().orElseThrow();
    }

    /** 너무 작으면 서비스를 쓸 수 없게 되는 값의 아래쪽 한계. 0이면 한 번만 틀려도 잠기거나 바로 로그아웃된다. */
    private static int minimum(SettingKey key) {
        return switch (key) {
            case LOGIN_MAX_FAILURES, LOGIN_TEMP_PASSWORD_HOURS, MECHANIC_CONFIRM_MINUTES, READING_LOG_DAYS, IMPORT_MAX_ROWS,
                 AI_TIMEOUT_SECONDS, AI_READ_MAX_TOKENS, AI_RECOMMEND_MAX_TOKENS -> 1;
            case LOGIN_IDLE_MINUTES_ADMIN, LOGIN_IDLE_MINUTES_MECHANIC -> 5;
            // 접속기록은 1년 이상 보관해야 한다(고시 제8조)
            case LOGIN_HISTORY_DAYS -> 365;
            default -> 0;
        };
    }

    private void validate(SettingKey key, String value) {
        if (value.isEmpty()) {
            // 비우면 코드 기본값을 쓴다
            return;
        }
        try {
            switch (key.type()) {
                case INT -> {
                    int number = Integer.parseInt(value);
                    if (number < minimum(key) || number > MAX_INT_SETTING) {
                        throw new IllegalArgumentException();
                    }
                }
                case TIME -> LocalTime.parse(value);
                case DATE -> LocalDate.parse(value);
                case MODE -> ReadMode.valueOf(value.toUpperCase());
                case JSON -> objectMapper.readTree(value);
                case URL -> {
                    if (!value.startsWith("http://") && !value.startsWith("https://")) {
                        throw new IllegalArgumentException();
                    }
                }
                default -> {
                    // 출고 OCR은 둘 중 하나만. 오타(GOGLE)가 들어가면 조용히 OCR 서버로 읽게 되므로 저장할 때 막는다
                    if (key == SettingKey.OCR_OUTBOUND_ENGINE && !OCR_ENGINES.contains(value.trim().toUpperCase())) {
                        throw new IllegalArgumentException();
                    }
                }
            }
        } catch (Exception e) {
            throw ApiException.badRequest("INVALID_SETTING", key.key() + " 값의 형식이 올바르지 않습니다(" + key.type() + ").");
        }
    }
}
