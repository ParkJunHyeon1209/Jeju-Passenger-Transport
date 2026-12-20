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
 * 초기 데이터 CSV 읽기. 첫 줄은 열 이름이며 빈 칸은 null로 돌려준다.
 * 쉼표가 들어간 값은 큰따옴표로 감싸고, 값 안의 큰따옴표는 두 번 적는다("540 벨트-후왕 8K000,소").
 * 실제 입출고 대장 품명에 쉼표가 있어 글자를 바꾸지 않고 그대로 넣으려는 것이다(DB v4). 한 값이 여러 줄에 걸치는 것은 다루지 않는다.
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
                String[] cells = split(line);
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

    /** 한 줄을 칸으로 나눈다. 큰따옴표 안의 쉼표는 나누지 않는다. */
    static String[] split(String line) {
        List<String> cells = new ArrayList<>();
        StringBuilder cell = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);
            if (quoted) {
                if (c == '"' && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    cell.append('"');
                    i++;
                } else if (c == '"') {
                    quoted = false;
                } else {
                    cell.append(c);
                }
            } else if (c == '"') {
                quoted = true;
            } else if (c == ',') {
                cells.add(cell.toString());
                cell.setLength(0);
            } else {
                cell.append(c);
            }
        }
        cells.add(cell.toString());
        return cells.toArray(String[]::new);
    }
}
