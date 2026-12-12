package com.jeju.inventory.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jeju.inventory.common.GlobalExceptionHandler.ErrorResponse;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import com.jeju.inventory.user.Role;
import com.jeju.inventory.user.User;
import com.jeju.inventory.user.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * 이미 들어와 있는 로그인을 요청마다 다시 확인한다(BE-11).
 * - 사용 중지·비밀번호 변경·역할 변경이 있었으면 바로 끝낸다(다음 로그인까지 기다리지 않게).
 * - 정한 시간 동안 사람이 쓰지 않았으면 끝낸다.
 *
 * <p>화면은 몇 초마다 스스로 새로고침하므로 요청이 온다고 쓰고 있는 것은 아니다. 사람이 만지지 않을 때의 요청에는
 * 화면이 X-Auto-Refresh를 붙이고, 그 요청은 "쓴 것"으로 치지 않는다.</p>
 */
@RequiredArgsConstructor
public class SessionGuardFilter extends OncePerRequestFilter {

    static final String AUTO_REFRESH = "X-Auto-Refresh";
    private static final Set<String> STARTS_OVER = Set.of("/api/auth/login", "/api/auth/recovery");
    private static final String LAST_USED = SessionGuardFilter.class.getName() + ".LAST_USED";

    private final UserRepository userRepository;
    private final SettingService settings;
    private final LoginHistoryService history;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        HttpSession session = request.getSession(false);
        if (session == null || auth == null || !(auth.getPrincipal() instanceof LoginUser me)) {
            chain.doFilter(request, response);
            return;
        }
        User user = userRepository.findById(me.id()).orElse(null);
        if (user == null || !user.isActive() || user.getSessionVersion() != me.sessionVersion()) {
            end(session, request, response, chain, "SESSION_ENDED",
                    "계정 정보가 바뀌어 로그아웃되었습니다. 다시 로그인해 주세요.");
            return;
        }
        Instant now = Instant.now(clock);
        Instant lastUsed = (Instant) session.getAttribute(LAST_USED);
        int limit = settings.getInt(me.role() == Role.ADMIN
                ? SettingKey.LOGIN_IDLE_MINUTES_ADMIN : SettingKey.LOGIN_IDLE_MINUTES_MECHANIC);
        if (lastUsed != null && Duration.between(lastUsed, now).compareTo(Duration.ofMinutes(limit)) >= 0) {
            history.record(LoginEvent.IDLE_LOGOUT, me.id(), request);
            end(session, request, response, chain, "SESSION_IDLE",
                    limit + "분 동안 쓰지 않아 로그아웃되었습니다. 다시 로그인해 주세요.");
            return;
        }
        if (lastUsed == null || request.getHeader(AUTO_REFRESH) == null) {
            session.setAttribute(LAST_USED, now);
        }
        chain.doFilter(request, response);
    }

    /** 새로 로그인하면 시계를 다시 잰다(같은 브라우저에 남은 앞사람의 시각을 물려받지 않게). */
    static void restart(HttpSession session) {
        session.removeAttribute(LAST_USED);
    }

    private void end(HttpSession session, HttpServletRequest request, HttpServletResponse response,
                     FilterChain chain, String code, String message) throws IOException, ServletException {
        session.invalidate();
        SecurityContextHolder.clearContext();
        if (STARTS_OVER.contains(request.getRequestURI())) {
            // 다시 로그인하려는 요청이면 예전 로그인만 끝내고 그대로 진행한다
            chain.doFilter(request, response);
            return;
        }
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        objectMapper.writeValue(response.getWriter(), new ErrorResponse(code, message));
    }
}
