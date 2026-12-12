package com.jeju.inventory.audit;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.Map;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** 수정이력 한 줄. 사실 기록이므로 만든 뒤에는 고치지 않는다(setter 없음). */
@Entity
@Table(name = "audit_logs")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AuditLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Instant at;

    @Enumerated(EnumType.STRING)
    private AuditAction action;

    @Enumerated(EnumType.STRING)
    private AuditTarget targetType;

    private Long targetId;

    private String targetLabel;

    private Long documentId;

    private String field;

    private String beforeValue;

    private String afterValue;

    private String reason;

    @JdbcTypeCode(SqlTypes.JSON)
    private Map<String, Object> detail;

    private Long userId;

    AuditLog(Instant at, AuditAction action, AuditTarget targetType, Long targetId, String targetLabel,
             Long documentId, String field, String beforeValue, String afterValue, String reason,
             Map<String, Object> detail, Long userId) {
        this.at = at;
        this.action = action;
        this.targetType = targetType;
        this.targetId = targetId;
        this.targetLabel = targetLabel;
        this.documentId = documentId;
        this.field = field;
        this.beforeValue = beforeValue;
        this.afterValue = afterValue;
        this.reason = reason;
        this.detail = detail;
        this.userId = userId;
    }
}
