package com.jeju.inventory.document;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * 문서 업무 번호: D + 등록일 YYMMDD + - + 하루 일련번호 3자리(D261124-003).
 * 날짜 행을 upsert로 잠가 다음 번호를 매기므로 동시에 등록해도 번호가 겹치지 않는다(R-12).
 * (SELECT ... FOR UPDATE와 같은 행 잠금이며, 첫 등록일에 행이 없을 때도 한 문장으로 처리된다.)
 */
@Component
@RequiredArgsConstructor
public class DocNoGenerator {

    private static final DateTimeFormatter YYMMDD = DateTimeFormatter.ofPattern("yyMMdd");

    private final JdbcClient jdbc;

    public String next(LocalDate day) {
        Integer seq = jdbc.sql("""
                        INSERT INTO doc_no_counters (day, last_seq) VALUES (:day, 1)
                        ON CONFLICT (day) DO UPDATE SET last_seq = doc_no_counters.last_seq + 1
                        RETURNING last_seq
                        """)
                .param("day", day)
                .query(Integer.class)
                .single();
        return "D" + day.format(YYMMDD) + "-%03d".formatted(seq);
    }
}
