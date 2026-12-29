package com.jeju.inventory.auth;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import com.jeju.inventory.user.User;
import com.jeju.inventory.user.UserRepository;
import jakarta.annotation.PostConstruct;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 로그인 규칙(BE-1). 이메일 + 비밀번호, 여러 번 틀리면 잠금, 서버 관리자가 풀기.
 *
 * <p>틀린 횟수와 잠금은 요청이 거절되어도 남아야 하므로 ApiException에서는 되돌리지 않는다(noRollbackFor).
 * 여러 요청이 한꺼번에 와도 횟수를 빠뜨리지 않게 사용자 줄을 잠그고 읽는다(findForLogin…).</p>
 */
@Service
@RequiredArgsConstructor
@Transactional(noRollbackFor = ApiException.class)
public class LoginService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final SettingService settings;
    private final AuditService audit;
    private final Clock clock;

    /** 비교할 비밀번호가 없는 계정에 대신 쓰는 값. 아무 비밀번호와도 맞지 않는다. */
    private String noPasswordHash;

    @PostConstruct
    void prepareNoPasswordHash() {
        noPasswordHash = passwordEncoder.encode(UUID.randomUUID().toString());
    }

    public record Result(LoginUser user, LoginStep next) {
    }

    // ───────────── 로그인 ─────────────

    public Result login(String email, String password) {
        // 이메일을 찾기 전에 본다. 나중에 보면 빈칸만 보내도 등록된 이메일인지 알 수 있다
        if (Texts.isBlank(password)) {
            throw ApiException.badRequest("INVALID_INPUT", "비밀번호를 넣어 주세요.");
        }
        User user = userRepository.findForLoginByEmail(User.normalizeEmail(email)).orElse(null);
        if (user == null) {
            throw rejectedWithoutPassword(password, LoginEvent.NOT_REGISTERED);
        }
        if (!user.isActive()) {
            throw rejectedWithoutPassword(password, LoginEvent.INACTIVE);
        }
        requireNotLocked(user);
        if (user.getPasswordHash() == null) {
            throw rejectedWithoutPassword(password, LoginEvent.PASSWORD_NOT_READY);
        }
        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            // 지금 몇 번 틀렸는지 알려 주면 등록된 이메일인 것이 드러나므로 기준 횟수만 알려 준다
            int limit = addFailure(user);
            throw new LoginRejectedException(LoginEvent.PASSWORD_WRONG, limit);
        }
        if (user.isPasswordTemporary()) {
            if (!now().isBefore(user.getTempPasswordExpiresAt())) {
                throw unauthorized("TEMP_PASSWORD_EXPIRED", "임시 비밀번호의 사용 기간이 지났습니다. 서버 관리자에게 새 비밀번호를 요청하세요.");
            }
            return new Result(LoginUser.from(user), LoginStep.PASSWORD_CHANGE);
        }
        return afterPassword(user);
    }

    /** 임시 비밀번호를 본인만 아는 비밀번호로 바꾼다(안내서 65쪽). */
    public Result changeTemporaryPassword(Long userId, String newPassword) {
        User user = requireUsable(userId);
        if (!user.isPasswordTemporary()) {
            throw ApiException.conflict("PASSWORD_ALREADY_CHANGED", "이미 비밀번호를 바꿨습니다. 다시 로그인해 주세요.");
        }
        PasswordPolicy.check(newPassword, user.getEmail());
        if (passwordEncoder.matches(newPassword, user.getPasswordHash())) {
            throw ApiException.badRequest("PASSWORD_SAME", "임시 비밀번호와 다른 비밀번호로 정해 주세요.");
        }
        user.changePassword(passwordEncoder.encode(newPassword), now());
        record(AuditAction.USER_PASSWORD_CHANGE, user, Map.of("작업", "임시 비밀번호 바꾸기"), user.getId());
        return afterPassword(user);
    }

    /** 로그인한 사람이 자기 비밀번호를 바꾼다. 자리를 비운 사이 남이 바꾸지 못하게 지금 비밀번호도 확인한다. */
    public Result changePassword(Long userId, String currentPassword, String newPassword) {
        User user = requireUsable(userId);
        if (user.getPasswordHash() == null || !passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            // 이미 로그인한 본인이므로 몇 번 틀렸는지 알려 준다
            int limit = addFailure(user);
            throw unauthorized("LOGIN_FAILED", "지금 비밀번호가 맞지 않습니다. " + user.getLoginFailCount() + "번 틀렸고, "
                    + limit + "번 틀리면 잠깁니다.");
        }
        PasswordPolicy.check(newPassword, user.getEmail());
        if (passwordEncoder.matches(newPassword, user.getPasswordHash())) {
            throw ApiException.badRequest("PASSWORD_SAME", "지금과 다른 비밀번호로 정해 주세요.");
        }
        user.changePassword(passwordEncoder.encode(newPassword), now());
        user.clearLoginFailures();
        record(AuditAction.USER_PASSWORD_CHANGE, user, Map.of("작업", "본인이 바꾸기"), user.getId());
        return new Result(LoginUser.from(user), LoginStep.DONE);
    }

    // ───────────── 서버 관리자가 하는 일(A-14). 권한은 SecurityConfig ─────────────

    /** 시간이 지나도 저절로 풀리지 않는다. 서버 관리자가 본인인지 확인한 뒤 누른다(안내서 65쪽). */
    public User unlock(Long targetId, LoginUser me) {
        User user = requireTarget(targetId);
        if (!user.isLocked()) {
            throw ApiException.conflict("NOT_LOCKED", "잠긴 계정이 아닙니다.");
        }
        Map<String, Object> detail = Map.of("틀린_횟수", user.getLoginFailCount(),
                "잠긴_시각", user.getLockedAt().toString());
        user.clearLoginFailures();
        record(AuditAction.USER_UNLOCK, user, detail, me.id());
        return user;
    }

    /** 새로 등록하는 사용자의 비밀번호. 등록 이력(USER_CREATE)이 따로 남으므로 여기서는 남기지 않는다. */
    public void setInitialPassword(User user, String password) {
        PasswordPolicy.check(password, user.getEmail());
        user.changePassword(passwordEncoder.encode(password), now());
    }

    /** 비밀번호를 잊은 사람의 비밀번호를 서버 관리자가 새로 정한다. 그 사람의 로그인은 끝나고 잠금도 풀린다. */
    public void resetPassword(User user, String password, LoginUser me) {
        if (user.getId().equals(me.id())) {
            // 켜 둔 화면을 남이 만져 비밀번호를 바꾸지 못하게, 자기 것은 지금 비밀번호를 확인하는 길로만 바꾼다
            throw ApiException.badRequest("SELF_NOT_ALLOWED", "자기 비밀번호는 여기서 바꿀 수 없습니다.");
        }
        PasswordPolicy.check(password, user.getEmail());
        boolean wasLocked = user.isLocked();
        user.changePassword(passwordEncoder.encode(password), now());
        user.clearLoginFailures();
        record(AuditAction.USER_PASSWORD_CHANGE, user,
                Map.of("작업", "서버 관리자가 바꾸기", "잠금_해제", wasLocked), me.id());
    }

    /** 첫 관리팀 계정용. 임시 비밀번호를 건네줄 관리팀이 아직 없어서 배포하는 사람이 환경변수로 정한다. */
    public void initializeTemporaryPassword(User user, String password) {
        PasswordPolicy.check(password, user.getEmail());
        setTemporaryPassword(user, password);
    }

    /**
     * 서버 관리자 본인이 잠기거나 비밀번호를 잊었을 때(서버 도우미의 관리자 로그인 되살리기).
     * 화면으로는 풀어 줄 사람이 없어서 서버가 켜질 때 한다. 비밀번호는 이미 바꾼 값(hash)으로만 받으므로 규칙은 도우미가 맞춘다.
     */
    public void recoverServerAdmin(User user, String passwordHash) {
        boolean wasLocked = user.isLocked();
        int hours = settings.getInt(SettingKey.LOGIN_TEMP_PASSWORD_HOURS);
        user.giveTemporaryPassword(passwordHash, now().plus(Duration.ofHours(hours)));
        user.clearLoginFailures();
        record(AuditAction.USER_PASSWORD_CHANGE, user,
                Map.of("작업", "서버 도우미로 로그인 되살리기", "잠금_해제", wasLocked), null);
    }

    /** 개발 DB의 가상 계정용. 바로 들어올 수 있게 임시가 아닌 비밀번호로 정한다. */
    public void initializeDevPassword(User user, String password) {
        PasswordPolicy.check(password, user.getEmail());
        user.changePassword(passwordEncoder.encode(password), now());
    }

    // ───────────── 안에서 쓰는 것 ─────────────

    private Result afterPassword(User user) {
        user.clearLoginFailures();
        return new Result(LoginUser.from(user), LoginStep.DONE);
    }

    /** 비밀번호를 비교할 수 없는 계정도 한 번 비교한다. 건너뛰면 응답이 빨라서 등록되지 않은 이메일인 것이 드러난다. */
    private LoginRejectedException rejectedWithoutPassword(String password, LoginEvent reason) {
        passwordEncoder.matches(password, noPasswordHash);
        return new LoginRejectedException(reason, settings.getInt(SettingKey.LOGIN_MAX_FAILURES));
    }

    /** 틀린 횟수를 하나 올리고 잠그는 기준 횟수를 돌려준다. 기준에 닿으면 잠그고 잠김 오류를 던진다. */
    private int addFailure(User user) {
        int limit = settings.getInt(SettingKey.LOGIN_MAX_FAILURES);
        int count = user.addLoginFailure();
        if (count < limit) {
            return limit;
        }
        user.lock(now());
        // 기준 횟수는 나중에 바뀔 수 있으므로 그때 값을 줄에 남긴다
        record(AuditAction.USER_LOCK, user, Map.of("틀린_횟수", count, "기준_횟수", limit), null);
        throw locked();
    }

    private int setTemporaryPassword(User user, String password) {
        int hours = settings.getInt(SettingKey.LOGIN_TEMP_PASSWORD_HOURS);
        user.giveTemporaryPassword(passwordEncoder.encode(password), now().plus(Duration.ofHours(hours)));
        user.clearLoginFailures();
        return hours;
    }

    /** 로그인 중간 단계(비밀번호 바꾸기)에서도 그 사이 사용 중지되거나 잠기지 않았는지 다시 본다. */
    private User requireUsable(Long userId) {
        User user = userRepository.findForLoginById(userId).filter(User::isActive)
                .orElseThrow(() -> unauthorized("EMAIL_NOT_REGISTERED", "등록되지 않았거나 사용 중지된 이메일입니다."));
        requireNotLocked(user);
        return user;
    }

    private User requireTarget(Long id) {
        return userRepository.findForLoginById(id).orElseThrow(() -> ApiException.notFound("사용자"));
    }

    private static void requireNotLocked(User user) {
        if (user.isLocked()) {
            throw locked();
        }
    }

    private void record(AuditAction action, User user, Map<String, Object> detail, Long by) {
        audit.entry(action, AuditTarget.USER, user.getId()).label(user.getName()).detail(detail).by(by).save();
    }

    private Instant now() {
        return Instant.now(clock);
    }

    private static ApiException locked() {
        return new ApiException(HttpStatus.LOCKED, "ACCOUNT_LOCKED",
                "여러 번 틀려 잠긴 계정입니다. 서버 관리자에게 해제를 요청하세요.");
    }

    private static ApiException unauthorized(String code, String message) {
        return new ApiException(HttpStatus.UNAUTHORIZED, code, message);
    }
}
