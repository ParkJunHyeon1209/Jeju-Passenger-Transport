package com.jeju.inventory.support;

import com.jeju.inventory.common.TimeConfig;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.io.IOException;
import java.io.UncheckedIOException;
import javax.sql.DataSource;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 시험용 내장 PostgreSQL 16(Docker 없이). 운영과 같은 Flyway 스크립트·stock_view를 그대로 쓴다.
 * 시험 클래스가 여럿이어도 DB는 한 번만 띄운다. 재고 합계처럼 다른 시험의 문서가 섞이면 안 되는 시험은
 * test.own-database에 이름을 적어 그 서버 안에 빈 데이터베이스를 따로 쓴다.
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestDatabaseConfig {

    private static EmbeddedPostgres postgres;

    private static synchronized EmbeddedPostgres postgres() {
        if (postgres == null) {
            try {
                postgres = EmbeddedPostgres.builder().start();
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }
        return postgres;
    }

    @Bean
    @Primary
    public DataSource dataSource(@Value("${test.own-database:}") String ownDatabase) {
        if (ownDatabase.isEmpty()) {
            return postgres().getPostgresDatabase();
        }
        JdbcClient.create(postgres().getPostgresDatabase()).sql("CREATE DATABASE " + ownDatabase).update();
        return postgres().getDatabase("postgres", ownDatabase);
    }

    @Bean
    @Primary
    public MutableClock testClock() {
        return new MutableClock(TimeConfig.KST);
    }
}
