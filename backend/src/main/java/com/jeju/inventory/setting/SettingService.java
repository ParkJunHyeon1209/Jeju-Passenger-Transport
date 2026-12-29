package com.jeju.inventory.setting;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.AppProperties;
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

    private final SettingRepository repository;
    private final AuditService audit;
    private final ObjectMapper objectMapper;
    private final Clock clock;
    private final AppProperties properties;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        for (SettingKey key : SettingKey.values()) {
            if (!repository.existsById(key.key())) {
                repository.save(new Setting(key.key(), defaultValue(key), key.description(), Instant.now(clock)));
            }
        }
    }

    @Transactional(readOnly = true)
    public String get(SettingKey key) {
        String fromServer = serverValue(key);
        if (fromServer != null) {
            return fromServer;
        }
        return repository.findById(key.key())
                .map(Setting::getValue)
                .filter(v -> !Texts.isBlank(v))
                .orElseGet(() -> defaultValue(key));
    }

    /** 서버(환경변수)에 정해 둔 AI 주소·모델. 있으면 설정 테이블보다 먼저다. 없으면 null */
    private String serverValue(SettingKey key) {
        AppProperties.Ai ai = properties.ai();
        if (ai == null) {
            return null;
        }
        String value = switch (key) {
            case AI_BASE_URL -> ai.baseUrl();
            case AI_MODEL -> ai.model();
            default -> null;
        };
        return Texts.isBlank(value) ? null : value.trim();
    }

    /** 판독 모드만 서버 종류(실제 서버·개발)에 따라 기본값이 다르다. 이미 저장된 값은 건드리지 않는다. */
    private String defaultValue(SettingKey key) {
        return key == SettingKey.READING_MODE ? properties.reading().defaultMode() : key.defaultValue();
    }

    public int getInt(SettingKey key) {
        return Integer.parseInt(get(key).trim());
    }

    /** 자동 로그아웃까지의 시간(분). manager는 관리팀·서버 관리자인지. */
    public int loginIdleMinutes(boolean manager) {
        return getInt(manager ? SettingKey.LOGIN_IDLE_MINUTES_ADMIN : SettingKey.LOGIN_IDLE_MINUTES_MECHANIC);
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
                              SettingKey.Group group, String description, Long updatedBy, Instant updatedAt) {
    }

    /** 화면에 보일 목록. 개발자용 값은 뺀다. 바꾸기(update)는 막지 않는다(개발용 scripts/ai-setup.sh가 AI 연결을 넣는다). */
    @Transactional(readOnly = true)
    public List<SettingView> list() {
        return Arrays.stream(SettingKey.values())
                .filter(key -> properties.setting().showAll() || !key.developerOnly())
                .map(this::view).toList();
    }

    private SettingView view(SettingKey key) {
        Setting s = repository.findById(key.key()).orElse(null);
        return new SettingView(key.key(), s == null ? defaultValue(key) : s.getValue(), defaultValue(key),
                key.type(), key.group(), key.description(),
                s == null ? null : s.getUpdatedBy(), s == null ? null : s.getUpdatedAt());
    }

    /** 변경은 수정이력으로 남긴다(A-15). 그때 값이 남으므로 예전 판단 근거를 나중에도 볼 수 있다. */
    @Transactional
    public SettingView update(String rawKey, String value, LoginUser user) {
        SettingKey key = SettingKey.fromKey(rawKey);
        if (key == null) {
            throw ApiException.notFound("설정 항목");
        }
        String normalized = value == null ? "" : value.trim();
        validate(key, normalized);
        Setting setting = repository.findById(key.key())
                .orElseGet(() -> repository.save(new Setting(key.key(), defaultValue(key), key.description(),
                        Instant.now(clock))));
        String before = setting.getValue();
        setting.change(normalized, user.id(), Instant.now(clock));
        audit.entry(AuditAction.SETTING_UPDATE, AuditTarget.SETTING, null)
                .label(key.key())
                .field(key.key(), before, normalized)
                .by(user.id()).saveIfChanged();
        return view(key);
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
                }
            }
        } catch (Exception e) {
            throw ApiException.badRequest("INVALID_SETTING", key.key() + " 값의 형식이 올바르지 않습니다(" + key.type() + ").");
        }
    }
}
