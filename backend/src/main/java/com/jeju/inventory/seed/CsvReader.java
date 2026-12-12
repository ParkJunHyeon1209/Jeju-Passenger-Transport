package com.jeju.inventory.seed;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;

/**
 * 초기 데이터 CSV 읽기. 값에 쉼표가 없는 단순 CSV만 다룬다(따옴표 처리 없음).
 * 첫 줄은 열 이름이며 빈 칸은 null로 돌려준다.
 */
final class CsvReader {

    private CsvReader() {
    }

    static List<Map<String, String>> read(String classpathFile) {
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
                new ClassPathResource(classpathFile).getInputStream(), StandardCharsets.UTF_8))) {
            String headerLine = reader.readLine();
            if (headerLine == null) {
                return List.of();
            }
            String[] headers = headerLine.replace("﻿", "").split(",", -1);
            List<Map<String, String>> rows = new ArrayList<>();
            String line;
            while ((line = reader.readLine()) != null) {
                if (line.isBlank()) {
                    continue;
                }
                String[] cells = line.split(",", -1);
                Map<String, String> row = new HashMap<>();
                for (int i = 0; i < headers.length; i++) {
                    String value = i < cells.length ? cells[i].trim() : "";
                    row.put(headers[i].trim(), value.isEmpty() ? null : value);
                }
                rows.add(row);
            }
            return rows;
        } catch (IOException e) {
            throw new UncheckedIOException("초기 데이터 파일을 읽지 못했습니다: " + classpathFile, e);
        }
    }
}
