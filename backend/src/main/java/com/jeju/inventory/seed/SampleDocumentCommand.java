package com.jeju.inventory.seed;

import com.jeju.inventory.common.AppProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * npm run db:sample: 가상 입출고 기록을 넣고 서버를 바로 끈다. 평소 서버를 켤 때는 아무 일도 하지 않는다.
 * 빈 DB에서도 되도록 기준 정보(SeedLoader, 15)를 넣은 다음에 돈다.
 * 서버가 다 켜지기 전에 끝내므로, 이미 켜 둔 서버가 하던 판독 작업을 건드리지 않는다(ReadingJobRunner.resetStuckJobs).
 */
@Component
@Order(17)
@RequiredArgsConstructor
public class SampleDocumentCommand implements ApplicationRunner {

    private final AppProperties props;
    private final SampleDocumentLoader loader;
    private final ConfigurableApplicationContext context;

    @Override
    public void run(ApplicationArguments args) {
        if (!props.seed().documents()) {
            return;
        }
        loader.load();
        System.exit(SpringApplication.exit(context));
    }
}
