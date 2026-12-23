package com.jeju.inventory.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jeju.inventory.common.GlobalExceptionHandler.ErrorResponse;
import com.jeju.inventory.setting.SettingService;
import com.jeju.inventory.user.UserRepository;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;

/**
 * 권한 확인은 화면이 아니라 서버가 모든 API에서 한다(PRD 2장 나, 8장 보안).
 * 아래에 적지 않은 /api 주소는 모두 관리팀(서버 관리자 포함)만 쓸 수 있다. 새 주소를 만들고 여기에 적는 것을 잊어도
 * 열리는 쪽이 아니라 막히는 쪽이 되게 하려는 것이다(BE-2).
 */
@Configuration
public class SecurityConfig {

    @Bean
    public SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    /** 비밀번호는 되돌릴 수 없는 값으로만 저장한다(고시 제7조제1항). */
    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http, SecurityContextRepository contextRepository,
                                                   ObjectMapper objectMapper, UserRepository userRepository,
                                                   SettingService settings, LoginHistoryService history, Clock clock)
            throws Exception {
        http
                // 관리팀 나란히 보기의 오른쪽 화면은 같은 앱을 iframe으로 띄운다. 기본값 DENY면 배포 서버(화면을
                // jar가 내줌)에서 비어 보이므로 같은 주소끼리만 허용한다. 다른 사이트가 감싸는 것은 계속 막는다.
                .headers(headers -> headers.frameOptions(frame -> frame.sameOrigin()))
                .securityContext(context -> context.securityContextRepository(contextRepository))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED))
                .csrf(csrf -> csrf
                        .csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())
                        .csrfTokenRequestHandler(new SpaCsrfTokenRequestHandler()))
                .formLogin(form -> form.disable())
                .httpBasic(basic -> basic.disable())
                .logout(logout -> logout.disable())
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/actuator/health", "/actuator/health/**").permitAll()
                        // 로그인이 끝나기 전 단계들. 앞 단계를 거쳤는지는 AuthController가 세션으로 확인한다
                        .requestMatchers(HttpMethod.POST, "/api/auth/login", "/api/auth/password/first",
                                "/api/auth/otp/setup", "/api/auth/otp/confirm", "/api/auth/otp/verify",
                                "/api/auth/recovery").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/auth/me", "/api/auth/login-options",
                                "/api/meta/codes").permitAll()
                        // 로그인한 사람 모두
                        .requestMatchers(HttpMethod.POST, "/api/auth/logout", "/api/auth/password/change")
                        .authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/stock/alerts", "/api/photos/*").authenticated()
                        // 정비원: 본인 문서와 본인 근무조
                        .requestMatchers("/api/documents/mine", "/api/documents/mine/**", "/api/shift/mine",
                                "/api/shift/mine/**").hasRole("MECHANIC")
                        // 재고 수량 고치기는 서버 관리자만
                        .requestMatchers(HttpMethod.POST, "/api/stock/*/adjustments", "/api/stock/adjustments",
                                "/api/stock/import/preview").hasRole("SERVER_ADMIN")
                        // 파일로 가져오기와 기존 기록 정리도 서버 관리자만. 기준 정보 CSV 내보내기(GET)는 관리팀도 쓴다
                        .requestMatchers(HttpMethod.POST, "/api/master/csv/**").hasRole("SERVER_ADMIN")
                        .requestMatchers("/api/import/**").hasRole("SERVER_ADMIN")
                        // 설정 화면(사용자·운영 설정)과 계정 지원은 서버 관리자만. 사용자 목록 조회만 관리팀도 쓰며
                        // (정비원별 현황), 정비원만 나가도록 UserAdminController가 거른다
                        .requestMatchers(HttpMethod.GET, "/api/users").hasAnyRole("ADMIN", "SERVER_ADMIN")
                        .requestMatchers("/api/users", "/api/users/**", "/api/settings", "/api/settings/**",
                                "/api/auth/unlock/*", "/api/auth/password/temporary/*", "/api/auth/otp/reset/*",
                                "/api/auth/history").hasRole("SERVER_ADMIN")
                        .requestMatchers("/api/**").hasAnyRole("ADMIN", "SERVER_ADMIN")
                        // 화면 파일(HTML·JS·이미지). 화면과 서버를 한 주소로 배포할 때 쓴다
                        .requestMatchers(HttpMethod.GET, "/**").permitAll()
                        .anyRequest().denyAll())
                .addFilterAfter(new SessionGuardFilter(userRepository, settings, history, objectMapper, clock),
                        SecurityContextHolderFilter.class)
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint((request, response, e) ->
                                writeError(response, objectMapper, HttpServletResponse.SC_UNAUTHORIZED,
                                        "UNAUTHORIZED", "로그인이 필요합니다."))
                        .accessDeniedHandler((request, response, e) ->
                                writeError(response, objectMapper, HttpServletResponse.SC_FORBIDDEN,
                                        "FORBIDDEN", "이 기능을 쓸 권한이 없습니다.")));
        return http.build();
    }

    private static void writeError(HttpServletResponse response, ObjectMapper objectMapper, int status, String code,
                                   String message) throws IOException {
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        objectMapper.writeValue(response.getWriter(), new ErrorResponse(code, message));
    }
}
