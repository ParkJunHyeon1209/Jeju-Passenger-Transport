package com.jeju.inventory.user;

import com.jeju.inventory.auth.LoginService;
import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.common.Texts;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 운영 DB에는 가상 사용자를 넣지 않으므로, 첫 배포 때 서버 관리자 한 명을 만들 길이 필요하다.
 * 환경변수 APP_BOOTSTRAP_ADMIN_EMAIL 이 있고 관리팀·서버 관리자가 한 명도 없을 때만 만든다. 이후 사용자는 A-14 화면에서 등록한다.
 * 임시 비밀번호는 APP_BOOTSTRAP_ADMIN_PASSWORD 로 받는다. 본인이 한 번이라도 비밀번호를 정했으면 다시 건드리지 않으므로,
 * 환경변수가 남아 있어도 서버를 다시 켤 때 예전 임시 비밀번호로 돌아가지 않는다.
 */
@Slf4j
@Component
@Order(20)
@RequiredArgsConstructor
public class BootstrapAdminInitializer implements ApplicationRunner {

    private final AppProperties properties;
    private final UserRepository userRepository;
    private final LoginService loginService;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        AppProperties.BootstrapAdmin bootstrap = properties.bootstrapAdmin();
        if (bootstrap == null || Texts.isBlank(bootstrap.email())) {
            return;
        }
        if (userRepository.existsByRoleIn(List.of(Role.ADMIN, Role.SERVER_ADMIN))) {
            userRepository.findByEmail(User.normalizeEmail(bootstrap.email()))
                    .filter(user -> user.getRole().isManager() && user.getPasswordChangedAt() == null)
                    .ifPresent(user -> giveTemporaryPassword(user, bootstrap.password()));
            return;
        }
        String name = Texts.isBlank(bootstrap.name()) ? "관리팀" : bootstrap.name();
        User admin = userRepository.save(new User(name, bootstrap.email(), Role.SERVER_ADMIN, null));
        log.info("첫 관리팀 계정을 만들었습니다: {}", admin.getEmail());
        giveTemporaryPassword(admin, bootstrap.password());
    }

    private void giveTemporaryPassword(User admin, String password) {
        if (Texts.isBlank(password)) {
            log.warn("첫 관리팀 계정에 비밀번호가 없어 로그인할 수 없습니다. "
                    + "환경변수 APP_BOOTSTRAP_ADMIN_PASSWORD 를 넣고 다시 켜 주세요.");
            return;
        }
        loginService.initializeTemporaryPassword(admin, password);
    }
}
