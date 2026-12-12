package com.jeju.inventory.reading;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * 비동기 판독 작업 한 건(판독 로그 겸용). 사진 등록 응답은 바로 돌려주고 판독은 이 작업으로 따로 돈다(R-08).
 * ai_raw에는 AI가 돌려준 원문을 남겨 잘못 읽은 원인을 나중에 볼 수 있게 한다.
 */
@Entity
@Table(name = "reading_jobs")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ReadingJob {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Long documentId;

    @Enumerated(EnumType.STRING)
    private JobKind kind;

    @Enumerated(EnumType.STRING)
    private ReadMode mode;

    @Enumerated(EnumType.STRING)
    private JobStatus status;

    private int attempts;

    private Long requestedBy;

    private Instant createdAt;

    private Instant startedAt;

    private Instant finishedAt;

    private String error;

    @JdbcTypeCode(SqlTypes.JSON)
    private String aiRaw;

    public ReadingJob(Long documentId, JobKind kind, ReadMode mode, Long requestedBy, Instant createdAt) {
        this.documentId = documentId;
        this.kind = kind;
        this.mode = mode;
        this.status = JobStatus.PENDING;
        this.requestedBy = requestedBy;
        this.createdAt = createdAt;
    }

    public void start(Instant now) {
        this.status = JobStatus.RUNNING;
        this.attempts++;
        this.startedAt = now;
    }

    /** 다시 시도할 수 있게 대기로 되돌린다(재시도·서버 재시작). */
    public void requeue(String error) {
        this.status = JobStatus.PENDING;
        this.error = error;
    }

    public void finish(String aiRaw, Instant now) {
        this.status = JobStatus.DONE;
        this.aiRaw = aiRaw;
        this.error = null;
        this.finishedAt = now;
    }

    public void fail(String error, String aiRaw, Instant now) {
        this.status = JobStatus.FAILED;
        this.error = error;
        this.aiRaw = aiRaw;
        this.finishedAt = now;
    }
}
