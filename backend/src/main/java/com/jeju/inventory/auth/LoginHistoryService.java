package com.jeju.inventory.auth;

import jakarta.servlet.http.HttpServletRequest;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 접속기록(BE-11). 로그인이 실패해도 기록은 남아야 하므로 로그인 처리와 따로 저장한다.
 * 보관 기간이 지난 줄은 RetentionJob이 지운다.
 */
@Service
@RequiredArgsConstructor
public class LoginHistoryService {

    private static final int USER_AGENT_MAX = 300;

    private final JdbcClient jdbc;
    private final Clock clock;

    public record HistoryRow(Long id, Instant at, Long userId, String userName, String event, String eventLabel,
                             String ip, String userAgent) {
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(LoginEvent event, Long userId, HttpServletRequest request) {
        String agent = request.getHeader("User-Agent");
        jdbc.sql("""
                        INSERT INTO login_history (at, user_id, event, ip, user_agent)
                        VALUES (:at, :userId, :event, :ip, :agent)""")
                .param("at", Timestamp.from(Instant.now(clock)))
                .param("userId", userId)
                .param("event", event.name())
                .param("ip", request.getRemoteAddr())
                .param("agent", agent == null || agent.length() <= USER_AGENT_MAX ? agent
                        : agent.substring(0, USER_AGENT_MAX))
                .update();
    }

    @Transactional(readOnly = true)
    public List<HistoryRow> recent(int limit) {
        return jdbc.sql("""
                        SELECT h.id, h.at, h.user_id, u.name, h.event, h.ip, h.user_agent
                        FROM login_history h LEFT JOIN users u ON u.id = h.user_id
                        ORDER BY h.at DESC, h.id DESC LIMIT :limit""")
                .param("limit", Math.max(1, Math.min(limit, 1000)))
                .query((rs, i) -> {
                    LoginEvent event = LoginEvent.valueOf(rs.getString("event"));
                    return new HistoryRow(rs.getLong("id"), rs.getTimestamp("at").toInstant(),
                            (Long) rs.getObject("user_id"), rs.getString("name"), event.name(), event.label(),
                            rs.getString("ip"), rs.getString("user_agent"));
                }).list();
    }

    @Transactional
    public int deleteBefore(Instant before) {
        return jdbc.sql("DELETE FROM login_history WHERE at < :before").param("before", Timestamp.from(before))
                .update();
    }
}
