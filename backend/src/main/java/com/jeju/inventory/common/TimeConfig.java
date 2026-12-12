package com.jeju.inventory.common;

import java.time.Clock;
import java.time.ZoneId;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * 업무 시간대는 Asia/Seoul로 고정한다(PRD 8장 환경).
 * 시각을 직접 now()로 읽지 않고 Clock을 주입받아, 시험에서 근무조 경계(새벽 2시 등)를 재현할 수 있게 한다.
 */
@Configuration
public class TimeConfig {

    public static final ZoneId KST = ZoneId.of("Asia/Seoul");

    @Bean
    public Clock clock() {
        return Clock.system(KST);
    }
}
