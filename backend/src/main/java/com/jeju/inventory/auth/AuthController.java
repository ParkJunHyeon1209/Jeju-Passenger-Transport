package com.jeju.inventory.auth;

import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.user.Role;
import com.jeju.inventory.user.ShiftType;
import com.jeju.inventory.user.User;
import com.jeju.inventory.user.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import java.io.Serializable;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 로그인 주소(BE-1). 규칙은 LoginService에 있고, 여기서는 세션만 다룬다.
 *
 * <pre>
 * 정비원: login → DONE
 * 관리팀: login → OTP → otp/verify → DONE
 * 처음:   login(임시 비밀번호) → PASSWORD_CHANGE → password/first → (관리팀) OTP_SETUP → otp/setup · otp/confirm → DONE
 * </pre>
 *
 * 중간 단계는 "누가 어디까지 했는지"만 세션에 두고 권한은 주지 않는다. DONE이 되어야 다른 API를 쓸 수 있다.
 */
@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private static final String PENDING = AuthController.class.getName() + ".PENDING";
    /** 비밀번호만 맞힌 상태를 오래 두지 않는다. 인증 앱을 설치하고 등록할 시간은 된다. */
    private static final Duration PENDING_TIME = Duration.ofMinutes(10);

    private final LoginService loginService;
    private final LoginHistoryService history;
    private final UserRepository userRepository;
    private final SecurityContextRepository securityContextRepository;
    private final Clock clock;
    private final AppProperties properties;

    public record LoginRequest(@NotBlank @Email String email, String password) {
    }

    public record PasswordRequest(@NotBlank String newPassword) {
    }

    public record ChangePasswordRequest(@NotBlank String currentPassword, @NotBlank String newPassword) {
    }

    public record CodeRequest(@NotBlank String code) {
    }

    public record RecoveryRequest(@NotBlank @Email String email, @NotBlank String recoveryCode,
                                  @NotBlank String newPassword) {
    }

    public record MeResponse(Long id, String name, String email, Role role, boolean serverAdmin,
                             ShiftType shiftType) {

        static MeResponse of(LoginUser user) {
            return new MeResponse(user.id(), user.name(), user.email(), user.role(), user.serverAdmin(),
                    user.shiftType());
        }
    }

    /** 로그인 화면이 미리 알아야 하는 서버 설정. 화면이 이 값을 보고 버튼·안내를 정한다. */
    public record LoginOptions(boolean devLoginEnabled) {
    }

    /** user는 next가 DONE일 때만, recoveryCodes는 인증 앱을 막 등록했을 때만 들어 있다. */
    public record LoginResponse(LoginStep next, MeResponse user, List<String> recoveryCodes) {
    }

    private record PendingLogin(Long userId, LoginStep step, Instant expiresAt) implements Serializable {
    }

    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest body, HttpServletRequest request,
                               HttpServletResponse response) {
        Long userId = userRepository.findByEmail(User.normalizeEmail(body.email())).map(User::getId).orElse(null);
        return proceed(logged(userId, request, () -> loginService.login(body.email(), body.password())), request,
                response);
    }

    /** 첫 로그인: 임시 비밀번호를 본인만 아는 비밀번호로 바꾼다. */
    @PostMapping("/password/first")
    public LoginResponse changePassword(@Valid @RequestBody PasswordRequest body, HttpServletRequest request,
                                        HttpServletResponse response) {
        Long userId = requirePending(request, LoginStep.PASSWORD_CHANGE);
        return proceed(loginService.changeTemporaryPassword(userId, body.newPassword()), request, response);
    }

    /** 로그인한 사람이 자기 비밀번호를 바꾼다. 다른 기기에 남은 로그인은 끝나고, 지금 이 로그인만 이어진다. */
    @PostMapping("/password/change")
    public LoginResponse changeMyPassword(@Valid @RequestBody ChangePasswordRequest body,
                                          @AuthenticationPrincipal LoginUser me, HttpServletRequest request,
                                          HttpServletResponse response) {
        return establish(logged(me.id(), request, () ->
                loginService.changePassword(me.id(), body.currentPassword(), body.newPassword())), request, response);
    }

    @PostMapping("/otp/setup")
    public LoginService.OtpSetup setupOtp(HttpServletRequest request) {
        return loginService.startOtpSetup(requirePending(request, LoginStep.OTP_SETUP));
    }

    @PostMapping("/otp/confirm")
    public LoginResponse confirmOtp(@Valid @RequestBody CodeRequest body, HttpServletRequest request,
                                    HttpServletResponse response) {
        Long userId = requirePending(request, LoginStep.OTP_SETUP);
        return proceed(logged(userId, request, () -> loginService.confirmOtpSetup(userId, body.code())), request,
                response);
    }

    @PostMapping("/otp/verify")
    public LoginResponse verifyOtp(@Valid @RequestBody CodeRequest body, HttpServletRequest request,
                                   HttpServletResponse response) {
        Long userId = requirePending(request, LoginStep.OTP);
        return proceed(logged(userId, request, () -> loginService.verifyOtp(userId, body.code())), request, response);
    }

    /** 관리팀이 휴대폰을 잃어버렸거나 잠겼을 때. 새 비밀번호를 정하고 인증 앱을 다시 등록한다. */
    @PostMapping("/recovery")
    public LoginResponse recover(@Valid @RequestBody RecoveryRequest body, HttpServletRequest request,
                                 HttpServletResponse response) {
        Long userId = userRepository.findByEmail(User.normalizeEmail(body.email())).map(User::getId).orElse(null);
        return proceed(logged(userId, request, () -> loginService.recover(body.email(), body.recoveryCode(),
                body.newPassword())), request, response);
    }

    /**
     * 개발용 이메일 로그인(비밀번호 비워 두기)이 켜져 있는지. 로그인 전에 부른다.
     * 화면은 비밀번호가 있어야 로그인 버튼을 켜는데, 개발 DB의 가상 계정에는 비밀번호가 없어
     * 실제 백엔드에 붙인 화면으로는 들어올 수 없었다. 운영은 꺼져 있어 false만 나간다.
     */
    @GetMapping("/login-options")
    public LoginOptions loginOptions() {
        return new LoginOptions(properties.auth().devLoginEnabled());
    }

    @GetMapping("/me")
    public MeResponse me(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof LoginUser loginUser)) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "로그인이 필요합니다.");
        }
        return MeResponse.of(loginUser);
    }

    @PostMapping("/logout")
    public void logout(@AuthenticationPrincipal LoginUser me, HttpServletRequest request) {
        history.record(LoginEvent.LOGOUT, me.id(), request);
        HttpSession session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        SecurityContextHolder.clearContext();
    }

    /** 거절된 시도를 접속기록에 남기고 오류는 그대로 다시 던진다. 무엇을 입력했는지는 남기지 않는다. */
    private LoginService.Result logged(Long userId, HttpServletRequest request, Supplier<LoginService.Result> step) {
        try {
            return step.get();
        } catch (ApiException e) {
            LoginEvent event = switch (e.getCode()) {
                case "EMAIL_NOT_REGISTERED" -> userId == null ? LoginEvent.NOT_REGISTERED : LoginEvent.INACTIVE;
                case "LOGIN_FAILED" -> LoginEvent.PASSWORD_WRONG;
                case "PASSWORD_NOT_SET", "TEMP_PASSWORD_EXPIRED" -> LoginEvent.PASSWORD_NOT_READY;
                case "OTP_INVALID" -> LoginEvent.OTP_WRONG;
                case "RECOVERY_CODE_INVALID" -> LoginEvent.RECOVERY_WRONG;
                case "ACCOUNT_LOCKED" -> LoginEvent.LOCKED;
                default -> null;
            };
            if (event != null) {
                history.record(event, userId, request);
            }
            throw e;
        }
    }

    private LoginResponse proceed(LoginService.Result result, HttpServletRequest request,
                                  HttpServletResponse response) {
        LoginResponse body = establish(result, request, response);
        if (result.next() == LoginStep.DONE) {
            history.record(LoginEvent.LOGIN, result.user().id(), request);
        }
        return body;
    }

    private LoginResponse establish(LoginService.Result result, HttpServletRequest request,
                                    HttpServletResponse response) {
        // 로그인 전 세션 번호를 그대로 쓰지 않는다(세션 고정 공격 방지)
        if (request.getSession(false) != null) {
            request.changeSessionId();
        }
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        HttpSession session = request.getSession();
        SessionGuardFilter.restart(session);
        boolean done = result.next() == LoginStep.DONE;
        if (done) {
            context.setAuthentication(new UsernamePasswordAuthenticationToken(result.user(), null,
                    List.of(new SimpleGrantedAuthority("ROLE_" + result.user().role().name()))));
            session.removeAttribute(PENDING);
        } else {
            session.setAttribute(PENDING, new PendingLogin(result.user().id(), result.next(),
                    Instant.now(clock).plus(PENDING_TIME)));
        }
        // 중간 단계면 빈 값을 저장해, 같은 브라우저에 남아 있던 다른 사람의 로그인도 함께 끝낸다
        SecurityContextHolder.setContext(context);
        securityContextRepository.saveContext(context, request, response);
        return new LoginResponse(result.next(), done ? MeResponse.of(result.user()) : null, result.recoveryCodes());
    }

    private Long requirePending(HttpServletRequest request, LoginStep step) {
        HttpSession session = request.getSession(false);
        if (session != null && session.getAttribute(PENDING) instanceof PendingLogin pending
                && pending.step() == step && Instant.now(clock).isBefore(pending.expiresAt())) {
            return pending.userId();
        }
        throw new ApiException(HttpStatus.UNAUTHORIZED, "LOGIN_STEP_EXPIRED", "로그인을 처음부터 다시 해 주세요.");
    }
}
