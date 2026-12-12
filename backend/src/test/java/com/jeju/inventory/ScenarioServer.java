package com.jeju.inventory;

import com.jeju.inventory.support.TestDatabaseConfig;
import org.springframework.boot.SpringApplication;

/**
 * 브라우저로 처음부터 끝까지 눌러 보는 시험용 서버. 켤 때마다 빈 임시 DB로 시작하고 끄면 사라져서
 * 개발 DB(npm run db:setup)를 건드리지 않는다. 켜는 법: ./mvnw spring-boot:test-run (docs/local-dev.md)
 */
public final class ScenarioServer {

    private ScenarioServer() {
    }

    public static void main(String[] args) {
        SpringApplication.from(InventoryApplication::main).with(TestDatabaseConfig.class).run(args);
    }
}
