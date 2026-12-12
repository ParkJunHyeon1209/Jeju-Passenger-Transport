package com.jeju.inventory.common;

import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.photo.PhotoStorage;
import com.jeju.inventory.reading.JobStatus;
import com.jeju.inventory.reading.ReadingJobRepository;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.util.EnumSet;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 서버 상태 점검(A-16 일부). 서버 관리 담당만 본다. 비밀값(API 키)은 있는지 여부만 알려 준다.
 */
@RestController
@RequiredArgsConstructor
public class HealthController {

    private final JdbcClient jdbc;
    private final PhotoStorage photoStorage;
    private final SettingService settings;
    private final ReadingJobRepository readingJobRepository;
    private final AppProperties props;

    public record Health(boolean database, boolean photoStorageWritable, String readMode, boolean aiBaseUrlSet,
                         boolean aiApiKeySet, long readingJobsWaiting, long readingJobsFailed) {
    }

    @GetMapping("/api/system/health")
    public Health health(@AuthenticationPrincipal LoginUser me) {
        if (!me.serverAdmin()) {
            throw ApiException.forbidden("서버 관리 담당만 볼 수 있습니다.");
        }
        boolean db;
        try {
            db = jdbc.sql("SELECT 1").query(Integer.class).single() == 1;
        } catch (Exception e) {
            db = false;
        }
        return new Health(db, photoStorage.isWritable(), settings.readMode().name(),
                !Texts.isBlank(settings.get(SettingKey.AI_BASE_URL)),
                props.ai() != null && !Texts.isBlank(props.ai().apiKey()),
                readingJobRepository.countByStatusIn(EnumSet.of(JobStatus.PENDING, JobStatus.RUNNING)),
                readingJobRepository.countByStatusIn(EnumSet.of(JobStatus.FAILED)));
    }
}
