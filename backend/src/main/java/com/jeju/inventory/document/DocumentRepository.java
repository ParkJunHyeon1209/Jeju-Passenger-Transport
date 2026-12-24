package com.jeju.inventory.document;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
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

    /** 관리팀 목록. 조건을 모두 여기서 걸러야 건수 제한에 잘려 빠지는 문서가 없다. registeredBy가 null이면 모든 정비원 */
    @EntityGraph(attributePaths = {"vendor", "vehicle", "registeredBy"})
    @Query("""
            select d from Document d
            where d.status in :statuses and d.direction in :directions
              and (:registeredBy is null or d.registeredBy.id = :registeredBy)
              and d.registeredAt >= :from and d.registeredAt < :until
            order by d.registeredAt desc
            """)
    List<Document> findForAdmin(Collection<DocumentStatus> statuses, Collection<Direction> directions,
                                Long registeredBy, Instant from, Instant until, Pageable pageable);

    /**
     * 검토 목록의 한 페이지. 검색어는 화면에 보이는 값(문서번호·서류·거래처·차량번호·등록자)에서 찾고 빈 글자면 거르지 않는다.
     * 검색어의 %·_가 와일드카드로 쓰이지 않게 like 대신 locate로 찾는다.
     */
    @EntityGraph(attributePaths = {"vendor", "vehicle", "registeredBy"})
    @Query("""
            select d from Document d left join d.vendor v left join d.vehicle c join d.registeredBy u
            where d.status in :statuses and d.direction in :directions
              and (:keyword = ''
                or locate(:keyword, lower(d.docNo)) > 0
                or locate(:keyword, lower(coalesce(v.name, d.rawVendor, ''))) > 0
                or locate(:keyword, lower(coalesce(c.plateNo, d.rawPlate, ''))) > 0
                or locate(:keyword, lower(u.name)) > 0
                or locate(:keyword, lower(coalesce(d.docType, ''))) > 0)
            order by d.registeredAt desc, d.id desc
            """)
    Page<Document> findPageForAdmin(Collection<DocumentStatus> statuses, Collection<Direction> directions,
                                    String keyword, Pageable pageable);

    @EntityGraph(attributePaths = {"vendor", "vehicle", "registeredBy"})
    List<Document> findByRegisteredBy_IdAndStatusAndRejectResolutionIsNullOrderByRejectedAtDesc(
            Long userId, DocumentStatus status);

    Optional<Document> findFirstByReshootOf_Id(Long rejectedId);

    /**
     * 같은 사진에서 나온 다른 서류(형제 서류, 상태와 상관없이). 한 장에 차량이 여러 대면 차량마다 서류가 생긴다(2026-12-21).
     * 다시 읽기·다시 찍기에서 같은 부품이 두 번 등록되지 않게 하고, 정비원이 한꺼번에 확인·취소하는 데 쓴다
     */
    @EntityGraph(attributePaths = {"items", "vehicle", "vehicle.vehicleType"})
    List<Document> findByPhoto_IdAndIdNotOrderByIdAsc(Long photoId, Long id);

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
