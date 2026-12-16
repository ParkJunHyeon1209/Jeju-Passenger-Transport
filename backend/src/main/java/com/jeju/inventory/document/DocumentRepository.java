package com.jeju.inventory.document;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface DocumentRepository extends JpaRepository<Document, Long> {

    @EntityGraph(attributePaths = {"items", "vendor", "vehicle", "vehicle.vehicleType", "registeredBy"})
    @Query("select d from Document d where d.id = :id")
    Optional<Document> findDetail(Long id);

    @EntityGraph(attributePaths = {"vendor", "vehicle", "registeredBy"})
    List<Document> findByRegisteredBy_IdOrderByRegisteredAtDesc(Long userId, Pageable pageable);

    @EntityGraph(attributePaths = {"vendor", "vehicle", "registeredBy"})
    List<Document> findByStatusInOrderByRegisteredAtDesc(Collection<DocumentStatus> statuses, Pageable pageable);

    @EntityGraph(attributePaths = {"vendor", "vehicle", "registeredBy"})
    List<Document> findByRegisteredBy_IdAndStatusAndRejectResolutionIsNullOrderByRejectedAtDesc(
            Long userId, DocumentStatus status);

    Optional<Document> findFirstByReshootOf_Id(Long rejectedId);

    /** 처리하지 않은 반려 문서 수. 있으면 "출고 등록 다 했음"으로 마감할 수 없다(PRD 7장 마 4). */
    default long countOpenRejected(Long userId) {
        return countByRegisteredBy_IdAndStatusAndRejectResolutionIsNull(userId, DocumentStatus.REJECTED);
    }

    long countByRegisteredBy_IdAndStatusAndRejectResolutionIsNull(Long userId, DocumentStatus status);

    List<Document> findByStatusAndMechanicDeadlineAtBefore(DocumentStatus status, Instant now);

    /** 판독이 다시 찍으라고 했는데 아직 다시 찍지도 취소하지도 않은 문서(V4 retake_reason). 반려 문서처럼 마감을 막는다 */
    @EntityGraph(attributePaths = {"vendor", "vehicle", "registeredBy"})
    List<Document> findByRegisteredBy_IdAndStatusAndRetakeReasonIsNotNullOrderByRegisteredAtDesc(
            Long userId, DocumentStatus status);

    default long countOpenRetake(Long userId) {
        return countByRegisteredBy_IdAndStatusAndRetakeReasonIsNotNull(userId, DocumentStatus.MECHANIC_PENDING);
    }

    long countByRegisteredBy_IdAndStatusAndRetakeReasonIsNotNull(Long userId, DocumentStatus status);
}
