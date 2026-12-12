package com.jeju.inventory.reading;

import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 판독 작업 큐(reading_jobs 표). 작업을 넣고, 꺼내고, 끝·실패를 기록한다. */
@Service
@RequiredArgsConstructor
public class ReadingJobService {

    private final ReadingJobRepository repository;
    private final SettingService settings;
    private final JdbcClient jdbc;
    private final Clock clock;

    /** 작업을 넣는다. 판독 모드는 넣는 순간의 설정값으로 정해 작업에 남긴다. */
    @Transactional
    public ReadingJob enqueue(Long documentId, JobKind kind, Long requestedBy) {
        return repository.save(new ReadingJob(documentId, kind, settings.readMode(), requestedBy,
                Instant.now(clock)));
    }

    /**
     * 대기 작업을 limit개까지 꺼내 진행 중으로 바꾼다.
     * FOR UPDATE SKIP LOCKED라 서버가 여러 대여도 같은 작업을 두 번 꺼내지 않는다.
     */
    @Transactional
    public List<Long> claim(int limit) {
        return jdbc.sql("""
                        UPDATE reading_jobs SET status = 'RUNNING', attempts = attempts + 1, started_at = :now
                        WHERE id IN (SELECT id FROM reading_jobs WHERE status = 'PENDING'
                                     ORDER BY id LIMIT :limit FOR UPDATE SKIP LOCKED)
                        RETURNING id
                        """)
                .param("now", java.sql.Timestamp.from(Instant.now(clock)))
                .param("limit", limit)
                .query(Long.class)
                .list();
    }

    @Transactional(readOnly = true)
    public ReadingJob get(Long jobId) {
        return repository.findById(jobId).orElseThrow();
    }

    @Transactional
    public void finish(Long jobId, String raw) {
        repository.findById(jobId).orElseThrow().finish(raw, Instant.now(clock));
    }

    /**
     * 실패 기록. 재시도 횟수(ai.retry_count)가 남았으면 대기로 되돌리고 true를 돌려준다.
     */
    @Transactional
    public boolean failOrRetry(Long jobId, String error, String raw) {
        ReadingJob job = repository.findById(jobId).orElseThrow();
        int retries = settings.getInt(SettingKey.AI_RETRY_COUNT);
        if (job.getAttempts() <= retries) {
            job.requeue(error);
            return true;
        }
        job.fail(error, raw, Instant.now(clock));
        return false;
    }

    /** 서버가 판독 도중 꺼졌다면 진행 중 작업을 대기로 되돌린다. */
    @Transactional
    public int resetRunning() {
        jdbc.sql("UPDATE documents SET read_status = 'WAITING' WHERE read_status = 'READING'").update();
        return jdbc.sql("UPDATE reading_jobs SET status = 'PENDING' WHERE status = 'RUNNING'").update();
    }
}
