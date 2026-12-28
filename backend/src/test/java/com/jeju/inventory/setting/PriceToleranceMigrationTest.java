package com.jeju.inventory.setting;

import static org.assertj.core.api.Assertions.assertThat;

import com.jeju.inventory.support.ApiTest;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** 이미 쓰던 DB의 단가 오차 기준(V18). 빈 스키마에 V17까지 만들고 예전 설정값을 넣어 본다. */
class PriceToleranceMigrationTest extends ApiTest {

    @Autowired
    DataSource dataSource;

    @Test
    void 처음_값_그대로인_30은_11로_바뀌고_관리자가_정한_값은_그대로다() {
        assertThat(migrated("tolerance_default", "30", "NULL")).isEqualTo("11");
        assertThat(migrated("tolerance_admin_30", "30", "1")).isEqualTo("30");
        assertThat(migrated("tolerance_admin_20", "20", "1")).isEqualTo("20");
    }

    private String migrated(String schema, String value, String updatedBy) {
        Flyway.configure().dataSource(dataSource).schemas(schema).target("17").load().migrate();
        jdbc.sql("""
                INSERT INTO %1$s.users (id, email, name, role)
                OVERRIDING SYSTEM VALUE VALUES (1, 'a@example.com', '가', 'ADMIN');
                INSERT INTO %1$s.settings (key, value, updated_by) VALUES ('price.tolerance_percent', '%2$s', %3$s),
                    ('date_check.days', '30', NULL);
                """.formatted(schema, value, updatedBy)).update();
        Flyway.configure().dataSource(dataSource).schemas(schema).load().migrate();
        assertThat(setting(schema, "date_check.days")).isEqualTo("30"); // 다른 설정의 30은 그대로
        return setting(schema, "price.tolerance_percent");
    }

    private String setting(String schema, String key) {
        return jdbc.sql("SELECT value FROM " + schema + ".settings WHERE key = :key").param("key", key)
                .query(String.class).single();
    }
}
