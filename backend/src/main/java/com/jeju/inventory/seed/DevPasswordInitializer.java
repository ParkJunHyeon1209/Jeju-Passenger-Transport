package com.jeju.inventory.seed;

import com.jeju.inventory.auth.LoginService;
import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.user.User;
import com.jeju.inventory.user.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 개발 DB의 가상 계정(users.csv)에 개발용 비밀번호를 넣는다. 개발할 때도 운영처럼 비밀번호로 들어오게 하기 위해서다.
 * 이미 쓰던 개발 DB도 바뀌도록 켤 때마다 보되, 비밀번호가 없는 계정만 채워 본인이 바꾼 비밀번호는 건드리지 않는다.
 * 화면에서 새로 등록한 사용자는 운영처럼 등록할 때 정한 비밀번호를 쓰도록 채우지 않는다.
 */
@Slf4j
@Component
@Order(16)
@RequiredArgsConstructor
public class DevPasswordInitializer implements ApplicationRunner {

    private final AppProperties properties;
    private final UserRepository userRepository;
    private final LoginService loginService;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        AppProperties.Auth auth = properties.auth();
        if (!auth.devLoginEnabled()) {
            return;
        }
        if (Texts.isBlank(auth.devPassword())) {
            log.warn("개발용 비밀번호가 없어 비밀번호를 받지 않은 가상 계정은 로그인할 수 없습니다. "
                    + "npm run db:setup 을 다시 실행한 뒤 켜 주세요(데이터는 그대로입니다).");
            return;
        }
        int count = 0;
        for (var row : CsvReader.read("seed/users.csv")) {
            User user = userRepository.findByEmail(User.normalizeEmail(row.get("email"))).orElse(null);
            if (user != null && user.getPasswordHash() == null) {
                loginService.initializeDevPassword(user, auth.devPassword());
                count++;
            }
        }
        if (count > 0) {
            log.info("가상 계정 {}개에 개발용 비밀번호를 넣었습니다.", count);
        }
    }
}
