package com.jeju.inventory.reading;

import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ReadingJobRepository extends JpaRepository<ReadingJob, Long> {

    List<ReadingJob> findByStatusOrderByIdAsc(JobStatus status);

    List<ReadingJob> findByDocumentIdOrderByIdAsc(Long documentId);

    long countByStatusIn(Collection<JobStatus> statuses);
}
