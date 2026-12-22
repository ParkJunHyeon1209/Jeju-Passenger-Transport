package com.jeju.inventory.auth;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import com.jeju.inventory.user.User;
import com.jeju.inventory.user.UserRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.OptionalLong;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 로그인 규칙(BE-1). 비밀번호 + 관리팀만 인증 앱, 여러 번 틀리면 잠금, 관리팀이 풀기, 임시 비밀번호, 복구 코드.
 *
 * <p>틀린 횟수와 잠금은 요청이 거절되어도 남아야 하므로 ApiException에서는 되돌리지 않는다(noRollbackFor).
 * 여러 요청이 한꺼번에 와도 횟수를 빠뜨리지 않게 사용자 줄을 잠그고 읽는다(findForLogin…).</p>
 */
@Service
@RequiredArgsConstructor
@Transactional(noRollbackFor = ApiException.class)
public class LoginService {

    private static final String ISSUER = "제주여객 부품재고";
    private static final int RECOVERY_CODE_COUNT = 10;
    /** 헷갈리는 글자(0·O, 1·l·I)를 뺀 글자. 관리팀이 말이나 종이로 전달하기 때문. */
    private static final String TEMP_PASSWORD_LETTERS = "abcdefghjkmnpqrstuvwxyz";
    private static final String TEMP_PASSWORD_DIGITS = "23456789";

    private final UserRepository userRepository;
    private final RecoveryCodeRepository recoveryCodeRepository;
    private final PasswordEncoder passwordEncoder;
    private final OtpSecretCipher otpSecretCipher;
    private final SettingService settings;
    private final AuditService audit;
    private final AppProperties properties;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    /** recoveryCodes는 인증 앱 등록을 마친 순간에만 들어 있고, 다시 볼 수 없다. */
    public record Result(LoginUser user, LoginStep next, List<String> recoveryCodes) {

        Result(LoginUser user, LoginStep next) {
            this(user, next, List.of());
        }
    }

    public record OtpSetup(String secret, String uri) {
    }

    public record TemporaryPassword(String temporaryPassword, Instant expiresAt) {
    }

    // ───────────── 로그인 ─────────────

    public Result login(String email, String password) {
        User user = userRepository.findForLoginByEmail(User.normalizeEmail(email))
                .filter(User::isActive)
                .orElseThrow(() -> unauthorized("EMAIL_NOT_REGISTERED",
                        "등록되지 않았거나 사용 중지된 이메일입니다. 관리팀에 등록을 요청하세요."));
        if (Texts.isBlank(password)) {
            throw ApiException.badRequest("INVALID_INPUT", "비밀번호를 넣어 주세요.");
        }
        requireNotLocked(user);
        if (user.getPasswordHash() == null) {
            throw unauthorized("PASSWORD_NOT_SET", "아직 비밀번호가 없습니다. 관리팀에 임시 비밀번호를 요청하세요.");
        }
        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            throw failed(user, "LOGIN_FAILED", "비밀번호가 맞지 않습니다.");
        }
        if (user.isPasswordTemporary()) {
            if (!now().isBefore(user.getTempPasswordExpiresAt())) {
                throw unauthorized("TEMP_PASSWORD_EXPIRED", "임시 비밀번호의 사용 기간이 지났습니다. 관리팀에 다시 요청하세요.");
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
            throw failed(user, "LOGIN_FAILED", "지금 비밀번호가 맞지 않습니다.");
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

    public OtpSetup startOtpSetup(Long userId) {
        User user = requireUsable(userId);
        requireOtpNotRegistered(user);
        String secret = Totp.newSecret(random);
        user.prepareOtp(otpSecretCipher.encrypt(secret));
        return new OtpSetup(secret, Totp.uri(ISSUER, user.getEmail(), secret));
    }

    /** 앱에 뜬 번호를 한 번 맞혀야 등록된다. 잘못 등록된 채로 다음 로그인에서 막히지 않게 하려는 것. */
    public Result confirmOtpSetup(Long userId, String code) {
        User user = requireUsable(userId);
        requireOtpNotRegistered(user);
        if (user.getOtpSecret() == null) {
            throw ApiException.conflict("OTP_SETUP_NOT_STARTED", "인증 앱 등록을 처음부터 다시 해 주세요.");
        }
        OptionalLong step = Totp.match(otpSecretCipher.decrypt(user.getOtpSecret()), code, now(), null);
        if (step.isEmpty()) {
            throw unauthorized("OTP_INVALID", "인증 앱의 번호가 맞지 않습니다. 지금 보이는 6자리를 넣어 주세요.");
        }
        user.confirmOtp(step.getAsLong(), now());
        user.clearLoginFailures();
        List<String> codes = issueRecoveryCodes(user);
        record(AuditAction.USER_OTP_REGISTER, user, Map.of("복구코드_개수", codes.size()), user.getId());
        return new Result(LoginUser.from(user), LoginStep.DONE, codes);
    }

    public Result verifyOtp(Long userId, String code) {
        User user = requireUsable(userId);
        if (!user.isOtpRegistered()) {
            throw ApiException.conflict("OTP_NOT_REGISTERED", "등록된 인증 앱이 없습니다. 다시 로그인해 주세요.");
        }
        OptionalLong step = Totp.match(otpSecretCipher.decrypt(user.getOtpSecret()), code, now(),
                user.getOtpLastStep());
        if (step.isEmpty()) {
            throw failed(user, "OTP_INVALID", "인증 앱의 번호가 맞지 않습니다.");
        }
        user.useOtp(step.getAsLong());
        user.clearLoginFailures();
        return new Result(LoginUser.from(user), LoginStep.DONE);
    }

    /**
     * 관리팀 한 명이 혼자 운영해도 개발자 없이 다시 들어올 수 있는 길: 휴대폰 분실, 잠금, 비밀번호 분실을 모두 푼다.
     * 코드는 본인만 보관하는 80비트 무작위 값이라 본인 확인으로 본다. 새 비밀번호를 같은 요청에서 받아,
     * 인증 앱만 풀린 채 예전 비밀번호가 살아 있는 순간을 만들지 않는다.
     */
    public Result recover(String email, String recoveryCode, String newPassword) {
        User user = userRepository.findForLoginByEmail(User.normalizeEmail(email))
                .filter(User::isActive)
                .filter(u -> u.getRole().isManager())
                .orElseThrow(LoginService::invalidRecoveryCode);
        RecoveryCode found = recoveryCodeRepository
                .findByUserIdAndCodeHashAndUsedAtIsNull(user.getId(), hash(recoveryCode))
                .orElseThrow(LoginService::invalidRecoveryCode);
        PasswordPolicy.check(newPassword, user.getEmail());

        boolean wasLocked = user.isLocked();
        found.use(now());
        user.changePassword(passwordEncoder.encode(newPassword), now());
        user.clearOtp();
        user.clearLoginFailures();
        long left = recoveryCodeRepository.countByUserIdAndUsedAtIsNull(user.getId());
        record(AuditAction.USER_RECOVERY, user, Map.of("잠금_해제", wasLocked, "남은_복구코드", left), user.getId());
        return new Result(LoginUser.from(user), LoginStep.OTP_SETUP);
    }

    // ───────────── 관리팀이 하는 일(A-14) ─────────────

    /** 시간이 지나도 저절로 풀리지 않는다. 관리팀이 본인인지 확인한 뒤 누른다(안내서 65쪽). */
    public User unlock(Long targetId, LoginUser me) {
        User user = requireTarget(targetId);
        requireCanHelp(user, me);
        if (!user.isLocked()) {
            throw ApiException.conflict("NOT_LOCKED", "잠긴 계정이 아닙니다.");
        }
        Map<String, Object> detail = Map.of("틀린_횟수", user.getLoginFailCount(),
                "잠긴_시각", user.getLockedAt().toString());
        user.clearLoginFailures();
        record(AuditAction.USER_UNLOCK, user, detail, me.id());
        return user;
    }

    public TemporaryPassword issueTemporaryPassword(Long targetId, LoginUser me) {
        requireNotSelf(targetId, me);
        User user = requireTarget(targetId);
        requireCanHelp(user, me);
        boolean wasLocked = user.isLocked();
        String password = newTemporaryPassword();
        int hours = setTemporaryPassword(user, password);
        record(AuditAction.USER_TEMP_PASSWORD, user, Map.of("사용기간_시간", hours, "잠금_해제", wasLocked), me.id());
        return new TemporaryPassword(password, user.getTempPasswordExpiresAt());
    }

    /** 휴대폰을 잃어버린 관리팀의 인증 앱을 서버 관리자가 푼다(SecurityConfig). 다음 로그인에서 다시 등록한다. */
    public User resetOtp(Long targetId, LoginUser me) {
        requireNotSelf(targetId, me);
        User user = requireTarget(targetId);
        if (!user.isOtpRegistered()) {
            throw ApiException.conflict("OTP_NOT_REGISTERED", "등록된 인증 앱이 없습니다.");
        }
        user.clearOtp();
        recoveryCodeRepository.deleteAllOf(user.getId());
        record(AuditAction.USER_OTP_RESET, user, null, me.id());
        return user;
    }

    /** 첫 관리팀 계정용. 임시 비밀번호를 건네줄 관리팀이 아직 없어서 배포하는 사람이 환경변수로 정한다. */
    public void initializeTemporaryPassword(User user, String password) {
        PasswordPolicy.check(password, user.getEmail());
        setTemporaryPassword(user, password);
    }

    /** 개발 DB의 가상 계정용. 바로 들어올 수 있게 임시가 아닌 비밀번호로 정한다. */
    public void initializeDevPassword(User user, String password) {
        PasswordPolicy.check(password, user.getEmail());
        user.changePassword(passwordEncoder.encode(password), now());
    }

    // ───────────── 안에서 쓰는 것 ─────────────

    private Result afterPassword(User user) {
        // 개발 DB의 가상 계정은 휴대폰 주인이 없어 인증 앱만 생략한다. 운영은 꺼져 있어 관리팀은 아래로 내려간다
        if (!user.getRole().isManager() || properties.auth().devLoginEnabled()) {
            user.clearLoginFailures();
            return new Result(LoginUser.from(user), LoginStep.DONE);
        }
        // 틀린 횟수는 여기서 지우지 않는다. 비밀번호만 아는 사람이 6자리 번호를 끝없이 넣어 볼 수 있기 때문
        return new Result(LoginUser.from(user), user.isOtpRegistered() ? LoginStep.OTP : LoginStep.OTP_SETUP);
    }

    private ApiException failed(User user, String code, String message) {
        int limit = settings.getInt(SettingKey.LOGIN_MAX_FAILURES);
        int count = user.addLoginFailure();
        if (count < limit) {
            return unauthorized(code, message + " " + count + "번 틀렸고, " + limit + "번 틀리면 잠깁니다.");
        }
        user.lock(now());
        // 기준 횟수는 나중에 바뀔 수 있으므로 그때 값을 줄에 남긴다
        record(AuditAction.USER_LOCK, user, Map.of("틀린_횟수", count, "기준_횟수", limit,
                "마지막에_틀린_것", code.equals("OTP_INVALID") ? "인증 앱 번호" : "비밀번호"), null);
        return locked();
    }

    private int setTemporaryPassword(User user, String password) {
        int hours = settings.getInt(SettingKey.LOGIN_TEMP_PASSWORD_HOURS);
        user.giveTemporaryPassword(passwordEncoder.encode(password), now().plus(Duration.ofHours(hours)));
        user.clearLoginFailures();
        return hours;
    }

    private List<String> issueRecoveryCodes(User user) {
        recoveryCodeRepository.deleteAllOf(user.getId());
        List<String> codes = new ArrayList<>();
        for (int i = 0; i < RECOVERY_CODE_COUNT; i++) {
            byte[] bytes = new byte[10];
            random.nextBytes(bytes);
            String code = Totp.encodeBase32(bytes).replaceAll("(.{4})(?!$)", "$1-");
            codes.add(code);
            recoveryCodeRepository.save(new RecoveryCode(user.getId(), hash(code)));
        }
        return codes;
    }

    /** 예: kmwt-5827-hpqd. 글자와 숫자를 묶음으로 나눠 불러 주기 쉽게 한다. */
    private String newTemporaryPassword() {
        return pick(TEMP_PASSWORD_LETTERS) + "-" + pick(TEMP_PASSWORD_DIGITS) + "-" + pick(TEMP_PASSWORD_LETTERS);
    }

    private String pick(String letters) {
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < 4; i++) {
            out.append(letters.charAt(random.nextInt(letters.length())));
        }
        return out.toString();
    }

    /** 로그인 중간 단계(비밀번호 바꾸기·인증 앱)에서도 그 사이 사용 중지되거나 잠기지 않았는지 다시 본다. */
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

    private static void requireOtpNotRegistered(User user) {
        if (user.isOtpRegistered()) {
            throw ApiException.conflict("OTP_ALREADY_REGISTERED", "이미 등록된 인증 앱이 있습니다. 다시 로그인해 주세요.");
        }
    }

    /** 관리팀은 정비원만 돕는다. 서버 관리자의 비밀번호를 새로 발급해 그 계정으로 들어가는 길을 막는다. */
    private static void requireCanHelp(User target, LoginUser me) {
        if (target.getRole().isManager() && !me.isServerAdmin()) {
            throw ApiException.forbidden("관리팀 계정은 서버 관리자만 도울 수 있습니다.");
        }
    }

    private static void requireNotSelf(Long targetId, LoginUser me) {
        if (targetId.equals(me.id())) {
            throw ApiException.badRequest("SELF_NOT_ALLOWED", "자기 계정은 복구 코드로 다시 설정해 주세요.");
        }
    }

    private void record(AuditAction action, User user, Map<String, Object> detail, Long by) {
        audit.entry(action, AuditTarget.USER, user.getId()).label(user.getName()).detail(detail).by(by).save();
    }

    private Instant now() {
        return Instant.now(clock);
    }

    /** 복구 코드는 무작위 80비트라 빠른 해시로도 되짚을 수 없다. 띄어쓰기·줄표·대소문자는 무시한다. */
    private static String hash(String code) {
        try {
            String normalized = Texts.normalize(code).replace("-", "");
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(normalized.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static ApiException locked() {
        return new ApiException(HttpStatus.LOCKED, "ACCOUNT_LOCKED",
                "여러 번 틀려 잠긴 계정입니다. 관리팀에 해제를 요청하세요. 관리팀은 복구 코드로 풀 수 있습니다.");
    }

    private static ApiException invalidRecoveryCode() {
        return unauthorized("RECOVERY_CODE_INVALID", "이메일 또는 복구 코드가 맞지 않거나 이미 쓴 코드입니다.");
    }

    private static ApiException unauthorized(String code, String message) {
        return new ApiException(HttpStatus.UNAUTHORIZED, code, message);
    }
}
