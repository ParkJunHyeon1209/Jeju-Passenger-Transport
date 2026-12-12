package com.jeju.inventory.audit;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface AuditLogRepository extends JpaRepository<AuditLog, Long> {

    List<AuditLog> findByDocumentIdOrderByAtAscIdAsc(Long documentId);

    List<AuditLog> findByTargetTypeAndTargetIdOrderByAtAscIdAsc(AuditTarget targetType, Long targetId);

    List<AuditLog> findTop200ByOrderByAtDescIdDesc();

    /** 이 문서에서 관리팀이 지운 품목 줄의 가장 큰 줄번호(없으면 0). 새 줄이 지운 줄의 번호를 물려받지 않게 쓴다. */
    @Query(value = """
            SELECT COALESCE(MAX((detail ->> '줄번호')::int), 0) FROM audit_logs
            WHERE document_id = :documentId AND action = 'ITEM_REMOVE'""", nativeQuery = true)
    int maxRemovedLineNo(Long documentId);
}
