package com.jeju.inventory.common;

import com.jeju.inventory.auth.LoginHistoryService;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 보관 기간이 지난 기록 정리. 매일 새벽 한 번 돈다(서버가 혼자 돌아도 기록이 끝없이 쌓이지 않게).
 * 접속기록 줄과 판독로그(AI 응답 원문)만 지우고 문서·사진·수정이력은 건드리지 않는다.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class RetentionJob {

    private final LoginHistoryService loginHistory;
    private final SettingService settings;
    private final JdbcClient jdbc;
    private final Clock clock;

    public record Cleaned(int loginHistory, int readingLogs) {
    }

    @Scheduled(cron = "0 30 3 * * *", zone = "Asia/Seoul")
    public void scheduled() {
        Cleaned cleaned = clean();
        log.info("보관 기간이 지난 기록 정리: 접속기록 {}줄, 판독로그 원문 {}건", cleaned.loginHistory(), cleaned.readingLogs());
    }

    @Transactional
    public Cleaned clean() {
        Instant now = Instant.now(clock);
        int logins = loginHistory.deleteBefore(now.minus(Duration.ofDays(
                settings.getInt(SettingKey.LOGIN_HISTORY_DAYS))));
        // 작업 줄은 두고 원문만 비운다. 언제 몇 번 판독했는지는 계속 볼 수 있게
        int raws = jdbc.sql("UPDATE reading_jobs SET ai_raw = NULL WHERE ai_raw IS NOT NULL AND finished_at < :before")
                .param("before", Timestamp.from(now.minus(Duration.ofDays(
                        settings.getInt(SettingKey.READING_LOG_DAYS))))).update();
        return new Cleaned(logins, raws);
    }
}
