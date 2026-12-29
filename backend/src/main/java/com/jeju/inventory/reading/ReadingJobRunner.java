package com.jeju.inventory.reading;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jeju.inventory.document.Direction;
import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.document.DocumentReadApplier;
import com.jeju.inventory.photo.PhotoStorage;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Stream;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * 판독 작업 실행기. 몇 초마다 대기 작업을 꺼내 판독·추천을 돌린다(동시에 최대 app.reading.concurrency건).
 * AI 호출은 트랜잭션 밖에서 하고, 결과 반영만 짧은 트랜잭션으로 한다.
 */
@Slf4j
@Component
public class ReadingJobRunner {

    private final ReadingJobService jobs;
    private final DocumentReadApplier applier;
    private final PhotoStorage photoStorage;
    private final AppProperties props;
    private final Map<ReadMode, ReadingEngine> engines = new EnumMap<>(ReadMode.class);
    private final ExecutorService executor;
    private final ObjectMapper objectMapper;

    public ReadingJobRunner(ReadingJobService jobs, DocumentReadApplier applier, PhotoStorage photoStorage,
                            AppProperties props, List<ReadingEngine> engineList, ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
        this.jobs = jobs;
        this.applier = applier;
        this.photoStorage = photoStorage;
        this.props = props;
        engineList.forEach(e -> engines.put(e.mode(), e));
        this.executor = Executors.newFixedThreadPool(Math.max(1, props.reading().concurrency()));
    }

    @EventListener(ApplicationReadyEvent.class)
    public void resetStuckJobs() {
        int count = jobs.resetRunning();
        if (count > 0) {
            log.info("진행 중이던 판독 작업 {}건을 대기로 되돌렸습니다.", count);
        }
    }

    @Scheduled(fixedDelayString = "${app.reading.poll-interval-ms:2000}", initialDelay = 3000)
    public void poll() {
        if (!props.reading().schedulerEnabled()) {
            return;
        }
        List<Long> ids = jobs.claim(Math.max(1, props.reading().concurrency()));
        if (ids.isEmpty()) {
            return;
        }
        List<CompletableFuture<Void>> futures = new ArrayList<>();
        for (Long id : ids) {
            futures.add(CompletableFuture.runAsync(() -> process(id), executor));
        }
        CompletableFuture.allOf(futures.toArray(CompletableFuture[]::new)).join();
    }

    /** 대기 작업이 없어질 때까지 이 스레드에서 차례로 돌린다(시험·개발용). 처리한 작업 수를 돌려준다. */
    public int runPendingNow() {
        int total = 0;
        while (true) {
            List<Long> ids = jobs.claim(10);
            if (ids.isEmpty()) {
                return total;
            }
            ids.forEach(this::process);
            total += ids.size();
        }
    }

    void process(Long jobId) {
        ReadingJob job = jobs.get(jobId);
        ReadingEngine engine = engines.get(job.getMode());
        try {
            if (job.getKind() == JobKind.READ) {
                runRead(job, engine);
            } else {
                runRecommend(job, engine);
            }
        } catch (Exception e) {
            String error = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            log.warn("판독 작업 {} 실패({}회째): {}", jobId, job.getAttempts(), error);
            boolean retry = jobs.failOrRetry(jobId, error, null);
            if (!retry && job.getKind() == JobKind.READ) {
                applier.failRead(job.getDocumentId(), "판독 실패: " + error, job.getRequestedBy());
            } else if (!retry) {
                recommendSimilarOnly(job.getDocumentId());
            }
        }
    }

    private void runRead(ReadingJob job, ReadingEngine engine) {
        DocumentReadApplier.Pending pending = applier.startRead(job.getDocumentId());
        byte[] image = engine.mode() == ReadMode.AI ? photoStorage.load(pending.storageKey()) : new byte[0];
        // 원본은 입고에서만 쓴다. 출고까지 매번 큰 파일을 받아 오지 않는다
        byte[] original = engine.mode() == ReadMode.AI && pending.direction() == Direction.IN && pending.originalKey() != null
                ? photoStorage.load(pending.originalKey()) : null;
        ReadResult result = engine.read(pending.direction(), image, pending.contentType(), original);
        List<Long> needsRecommend = applier.applyRead(job.getDocumentId(), result, job.getRequestedBy());
        jobs.finish(job.getId(), safeJson(result.raw()));
        // 사진 한 장에 차량이 여러 대면 차량마다 서류가 생겨(2026-12-21) 추천도 서류마다 따로 돌린다
        for (Long documentId : needsRecommend) {
            jobs.enqueue(documentId, JobKind.RECOMMEND, job.getRequestedBy());
        }
    }

    private void runRecommend(ReadingJob job, ReadingEngine engine) {
        List<DocumentReadApplier.RecommendTarget> targets = applier.recommendTargets(job.getDocumentId());
        List<String> kindNames = applier.kindNames();
        Map<Long, List<String>> byItem = new LinkedHashMap<>();
        List<Object> raws = new ArrayList<>();
        for (DocumentReadApplier.RecommendTarget t : targets) {
            ReadingEngine.Recommendation rec = engine.recommend(t.rawName(), kindNames);
            byItem.put(t.itemId(), Stream.concat(t.similarKinds().stream(), rec.kindNames().stream()).toList());
            // 화면에는 모두 AI 추천으로 나오므로, 품명이 비슷해서 올린 추천은 여기에 따로 남긴다
            raws.add(Map.of("원문품명", t.rawName(), "비슷한_이름", t.similarKinds(), "응답", rec.raw() == null ? "" : rec.raw()));
        }
        applier.applyRecommendations(job.getDocumentId(), byItem);
        jobs.finish(job.getId(), toJson(raws));
    }

    /** AI가 끝내 답하지 않아도 품명이 비슷한 부품종류는 추천한다. 없으면 미등록 품명 그대로 둔다 */
    private void recommendSimilarOnly(Long documentId) {
        Map<Long, List<String>> byItem = new LinkedHashMap<>();
        applier.recommendTargets(documentId).stream().filter(t -> !t.similarKinds().isEmpty())
                .forEach(t -> byItem.put(t.itemId(), t.similarKinds()));
        applier.applyRecommendations(documentId, byItem);
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception e) {
            return null;
        }
    }

    /** ai_raw는 jsonb라 JSON이면 그대로, 아니면(앞뒤에 말이 붙은 응답 등) JSON 문자열로 감싸 남긴다. */
    private String safeJson(String raw) {
        if (raw == null) {
            return null;
        }
        try {
            objectMapper.readTree(raw);
            return raw;
        } catch (Exception e) {
            try {
                return objectMapper.writeValueAsString(raw);
            } catch (Exception ignored) {
                return null;
            }
        }
    }
}
