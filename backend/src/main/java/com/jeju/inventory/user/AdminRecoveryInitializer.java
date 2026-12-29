package com.jeju.inventory.user;

import com.jeju.inventory.auth.LoginPasswordEncoder;
import com.jeju.inventory.auth.LoginService;
import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.common.Texts;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 서버 관리자는 한 명뿐이라 본인이 잠기면 화면에서 풀어 줄 사람이 없다. 서버 도우미가 임시 비밀번호를 바꾼 값을 환경변수로 넣고
 * 서버를 다시 켜면, 여기서 잠금을 풀고 그 임시 비밀번호로 들어오게 한다. 첫 로그인 때 새 비밀번호를 정한다.
 *
 * <p>환경변수는 지우지 않아도 되게 만든다(지우려면 서버를 한 번 더 껐다 켜야 한다). 요청한 지 2시간이 지났거나
 * 그 뒤에 본인이 비밀번호를 정했으면 아무것도 하지 않는다. 값이 잘못돼도 서버는 켜져야 하므로 오류를 던지지 않고 기록만 한다.</p>
 */
@Slf4j
@Component
@Order(30)
@RequiredArgsConstructor
public class AdminRecoveryInitializer implements ApplicationRunner {

    /** 서버가 늦게 켜지거나 한 번 더 껐다 켜도 넉넉한 시간 */
    static final Duration VALID = Duration.ofHours(2);
    /** PC 시계가 조금 빨라도 받아 준다 */
    private static final Duration CLOCK_GAP = Duration.ofMinutes(10);
    /** 소금 16바이트 + 결과 32바이트 = 48바이트 = base64 64글자 */
    private static final Pattern HASH = Pattern.compile(
            Pattern.quote(LoginPasswordEncoder.RECOVERY_PREFIX) + "[A-Za-z0-9+/]{64}");

    private final AppProperties properties;
    private final UserRepository userRepository;
    private final LoginService loginService;
    private final Clock clock;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        AppProperties.AdminRecovery recovery = properties.adminRecovery();
        if (recovery == null || Texts.isBlank(recovery.hash())) {
            return;
        }
        Instant requestedAt = parse(recovery.requestedAt());
        if (requestedAt == null || !HASH.matcher(recovery.hash()).matches()) {
            log.warn("관리자 로그인 되살리기 값이 잘못되어 쓰지 않았습니다. 서버 도우미에서 다시 해 주세요.");
            return;
        }
        Instant now = Instant.now(clock);
        if (now.isAfter(requestedAt.plus(VALID)) || requestedAt.isAfter(now.plus(CLOCK_GAP))) {
            return;
        }
        List<User> admins = userRepository.findByRole(Role.SERVER_ADMIN).stream().filter(User::isActive).toList();
        if (admins.size() != 1) {
            log.warn("사용 중인 서버 관리자가 {}명이라 로그인을 되살리지 않았습니다.", admins.size());
            return;
        }
        User admin = admins.get(0);
        boolean alreadyUsed = admin.getPasswordChangedAt() != null
                && admin.getPasswordChangedAt().isAfter(requestedAt);
        // 같은 요청으로 서버가 두 번 켜져도 수정이력이 두 줄 남지 않게 한다
        if (alreadyUsed || (recovery.hash().equals(admin.getPasswordHash()) && !admin.isLocked())) {
            return;
        }
        loginService.recoverServerAdmin(admin, recovery.hash());
        log.info("서버 관리자 로그인을 되살렸습니다.");
    }

    private static Instant parse(String text) {
        try {
            return Texts.isBlank(text) ? null : Instant.parse(text.trim());
        } catch (DateTimeParseException e) {
            return null;
        }
    }
}
