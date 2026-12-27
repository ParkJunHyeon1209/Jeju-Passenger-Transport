package com.jeju.inventory.audit;

import com.jeju.inventory.common.LabeledCode;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * 수정이력 기록 창구. 화면(API)을 거친 변경만 서비스 계층에서 여기로 기록한다(PRD 7장 마 5, 8장 감사 추적).
 * 호출한 서비스와 같은 트랜잭션에서 저장되므로, 작업이 실패하면 이력도 함께 취소된다("성공했을 때만 기록").
 *
 * <pre>
 * audit.entry(AuditAction.ITEM_UPDATE, AuditTarget.ITEM, item.getId())
 *      .label("D261210-001-02").document(doc.getId())
 *      .field("quantity", before, after).by(userId).saveIfChanged();
 * </pre>
 */
@Service
@RequiredArgsConstructor
public class AuditService {

    private final AuditLogRepository repository;
    private final Clock clock;
    private final ThreadLocal<List<Collected>> collecting = new ThreadLocal<>();

    public Entry entry(AuditAction action, AuditTarget targetType, Long targetId) {
        return new Entry(action, targetType, targetId);
    }

    /** 모아 둔 이력 한 줄. created는 새로 만든 것. 어떤 말로 보일지는 부른 쪽이 정한다(값은 이력에 남기는 그대로). */
    public record Collected(boolean created, String target, String field, String before, String after,
                            Map<String, Object> detail) {
    }

    /**
     * 이 안에서 생긴 이력을 한 줄씩 저장하지 않고 모아서 돌려준다. 파일 가져오기처럼 실행 1회를 한 줄로 남길 때 쓴다.
     * 부른 쪽은 돌려받은 내용을 반드시 자기 이력의 상세에 담아야 한다(기록이 빠지지 않게).
     */
    public List<Collected> collect(Runnable work) {
        List<Collected> bag = new ArrayList<>();
        collecting.set(bag);
        try {
            work.run();
            return bag;
        } finally {
            collecting.remove();
        }
    }

    /** 화면에 보일 값으로 바꾼다. 숫자는 뒤의 0을 지우고(4.00 → 4), 값 목록은 영문 코드 그대로 남긴다. */
    static String toText(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof BigDecimal decimal) {
            return decimal.stripTrailingZeros().toPlainString();
        }
        if (value instanceof LabeledCode code) {
            return code.name();
        }
        return value.toString();
    }

    public final class Entry {

        private final AuditAction action;
        private final AuditTarget targetType;
        private final Long targetId;
        private String targetLabel;
        private Long documentId;
        private String field;
        private String before;
        private String after;
        private String reason;
        private Map<String, Object> detail;
        private Long userId;

        private Entry(AuditAction action, AuditTarget targetType, Long targetId) {
            this.action = action;
            this.targetType = targetType;
            this.targetId = targetId;
        }

        public Entry label(String targetLabel) {
            this.targetLabel = targetLabel;
            return this;
        }

        public Entry document(Long documentId) {
            this.documentId = documentId;
            return this;
        }

        public Entry field(String field, Object before, Object after) {
            this.field = field;
            this.before = toText(before);
            this.after = toText(after);
            return this;
        }

        public Entry reason(String reason) {
            this.reason = reason;
            return this;
        }

        public Entry detail(Map<String, Object> detail) {
            this.detail = detail;
            return this;
        }

        /** null이면 시스템이 한 일(자동 넘김 등). */
        public Entry by(Long userId) {
            this.userId = userId;
            return this;
        }

        public void save() {
            List<Collected> bag = collecting.get();
            if (bag != null) {
                bag.add(new Collected(action.name().endsWith("_CREATE"), targetLabel, field, before, after,
                        detail == null ? Map.of() : detail));
                return;
            }
            repository.save(new AuditLog(Instant.now(clock), action, targetType, targetId, targetLabel,
                    documentId, field, before, after, reason, detail, userId));
        }

        /** 값이 같으면 기록하지 않는다(PRD 7장 마 5). */
        public void saveIfChanged() {
            if (!Objects.equals(before, after)) {
                save();
            }
        }
    }
}
