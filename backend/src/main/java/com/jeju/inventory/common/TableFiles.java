package com.jeju.inventory.common;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/** 엑셀·CSV 파일을 읽고 만드는 도구. 결산 엑셀, 기존 기록 정리, 기준 정보 CSV가 함께 쓴다. */
public final class TableFiles {

    /** 한국어 엑셀이 "CSV로 저장"할 때 쓰는 글자 형식. */
    private static final Charset KOREAN_EXCEL = Charset.forName("MS949");
    private static final MediaType XLSX =
            MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    private static final int MAX_COLUMN_WIDTH = 60 * 256;

    private TableFiles() {
    }

    /** 표 한 장. 첫 줄은 열 이름이고 rows에는 빈 줄이 없다. */
    public record Table(List<String> columns, List<List<String>> rows) {
    }

    public record SheetData(String name, List<String> columns, List<List<Object>> rows) {
    }

    // ───────────── 읽기 ─────────────

    /** 확장자로 엑셀·CSV를 가려 첫 번째 시트를 읽는다. 줄이 maxRows보다 많으면 거절한다(일부만 읽고 다 읽은 척하지 않게). */
    public static Table read(String fileName, byte[] bytes, int maxRows) {
        String name = fileName == null ? "" : fileName.toLowerCase(Locale.ROOT);
        List<List<String>> lines;
        if (name.endsWith(".csv")) {
            lines = parseCsv(decode(bytes));
        } else if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
            lines = readExcel(bytes);
        } else {
            throw ApiException.badRequest("FILE_TYPE", "엑셀(.xlsx, .xls)이나 CSV 파일만 올릴 수 있습니다.");
        }
        lines = lines.stream().filter(l -> l.stream().anyMatch(c -> !c.isBlank())).toList();
        if (lines.size() < 2) {
            throw ApiException.badRequest("FILE_EMPTY", "파일에 내용이 없습니다. 첫 줄은 열 이름, 둘째 줄부터 내용이어야 합니다.");
        }
        if (lines.size() - 1 > maxRows) {
            throw ApiException.badRequest("TOO_MANY_ROWS", "한 번에 " + maxRows + "줄까지 올릴 수 있습니다. 이 파일은 "
                    + (lines.size() - 1) + "줄입니다. 나눠서 올려 주세요.");
        }
        List<String> columns = lines.get(0).stream().map(String::trim).toList();
        return new Table(columns, lines.subList(1, lines.size()));
    }

    private static List<List<String>> readExcel(byte[] bytes) {
        DataFormatter formatter = new DataFormatter(Locale.KOREA);
        formatter.setUseCachedValuesForFormulaCells(true);
        try (Workbook book = WorkbookFactory.create(new ByteArrayInputStream(bytes))) {
            Sheet sheet = book.getSheetAt(0);
            List<List<String>> lines = new ArrayList<>();
            for (Row row : sheet) {
                List<String> cells = new ArrayList<>();
                for (int i = 0; i < row.getLastCellNum(); i++) {
                    cells.add(formatter.formatCellValue(row.getCell(i)).trim());
                }
                lines.add(cells);
            }
            return lines;
        } catch (IOException | RuntimeException e) {
            throw ApiException.badRequest("FILE_UNREADABLE", "엑셀 파일을 읽지 못했습니다. 암호가 걸려 있거나 깨진 파일인지 확인하세요.");
        }
    }

    /** UTF-8로 읽히면 UTF-8, 아니면 한국어 엑셀 형식으로 본다. */
    private static String decode(byte[] bytes) {
        try {
            String text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
            return text.startsWith("﻿") ? text.substring(1) : text;
        } catch (CharacterCodingException e) {
            return new String(bytes, KOREAN_EXCEL);
        }
    }

    /** 따옴표로 묶인 칸(쉼표·줄바꿈 포함)까지 다루는 CSV 읽기. */
    static List<List<String>> parseCsv(String text) {
        List<List<String>> lines = new ArrayList<>();
        List<String> line = new ArrayList<>();
        StringBuilder cell = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (quoted) {
                if (c == '"' && i + 1 < text.length() && text.charAt(i + 1) == '"') {
                    cell.append('"');
                    i++;
                } else if (c == '"') {
                    quoted = false;
                } else {
                    cell.append(c);
                }
            } else if (c == '"' && cell.isEmpty()) {
                quoted = true;
            } else if (c == ',') {
                line.add(unguard(cell.toString().trim()));
                cell.setLength(0);
            } else if (c == '\n') {
                line.add(unguard(cell.toString().trim()));
                cell.setLength(0);
                lines.add(line);
                line = new ArrayList<>();
            } else if (c != '\r') {
                cell.append(c);
            }
        }
        if (!cell.isEmpty() || !line.isEmpty()) {
            line.add(unguard(cell.toString().trim()));
            lines.add(line);
        }
        return lines;
    }

    // ───────────── 만들기 ─────────────

    /** 엑셀로 바로 열어도 한글이 깨지지 않게 UTF-8 표시(BOM)를 붙인다. */
    public static byte[] csv(List<String> columns, List<List<Object>> rows) {
        StringBuilder out = new StringBuilder("﻿");
        appendLine(out, new ArrayList<>(columns));
        rows.forEach(r -> appendLine(out, r));
        return out.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static void appendLine(StringBuilder out, List<?> cells) {
        for (int i = 0; i < cells.size(); i++) {
            if (i > 0) {
                out.append(',');
            }
            String text = guard(toText(cells.get(i)));
            if (text.contains(",") || text.contains("\"") || text.contains("\n") || text.contains("\r")) {
                text = '"' + text.replace("\"", "\"\"") + '"';
            }
            out.append(text);
        }
        out.append("\r\n");
    }

    /** 엑셀이 =, +, -, @로 시작하는 글자를 수식으로 실행하지 않게 앞에 '를 붙인다(PRD 8장). 숫자는 그대로 둔다. */
    static String guard(String text) {
        if (text.isEmpty() || "=+-@\t".indexOf(text.charAt(0)) < 0 || text.matches("[+-]?\\d+(\\.\\d+)?")) {
            return text;
        }
        return "'" + text;
    }

    private static String unguard(String text) {
        return text.length() > 1 && text.charAt(0) == '\'' && "=+-@".indexOf(text.charAt(1)) >= 0
                ? text.substring(1) : text;
    }

    /** 글자는 늘 글자 칸으로 넣으므로 수식으로 실행되지 않는다. 숫자는 숫자 칸으로 넣어 합계를 낼 수 있게 한다. */
    public static byte[] xlsx(List<SheetData> sheets) {
        try (Workbook book = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Font bold = book.createFont();
            bold.setBold(true);
            CellStyle header = book.createCellStyle();
            header.setFont(bold);
            CellStyle number = book.createCellStyle();
            number.setDataFormat(book.createDataFormat().getFormat("#,##0.##"));
            for (SheetData data : sheets) {
                Sheet sheet = book.createSheet(data.name());
                int[] widths = new int[data.columns().size()];
                Row first = sheet.createRow(0);
                for (int i = 0; i < data.columns().size(); i++) {
                    Cell cell = first.createCell(i);
                    cell.setCellValue(data.columns().get(i));
                    cell.setCellStyle(header);
                    widths[i] = width(data.columns().get(i));
                }
                int rowNo = 1;
                for (List<Object> values : data.rows()) {
                    Row row = sheet.createRow(rowNo++);
                    for (int i = 0; i < values.size(); i++) {
                        Object value = values.get(i);
                        Cell cell = row.createCell(i);
                        if (value instanceof Number n) {
                            cell.setCellValue(n.doubleValue());
                            cell.setCellStyle(number);
                        } else {
                            cell.setCellValue(toText(value));
                        }
                        widths[i] = Math.max(widths[i], width(toText(value)));
                    }
                }
                for (int i = 0; i < widths.length; i++) {
                    sheet.setColumnWidth(i, Math.min(MAX_COLUMN_WIDTH, (widths[i] + 2) * 256));
                }
                sheet.createFreezePane(0, 1);
            }
            book.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("엑셀 파일을 만들지 못했습니다.", e);
        }
    }

    /** 한글은 두 칸 너비로 센다. */
    private static int width(String text) {
        return text.chars().map(c -> c > 0x7F ? 2 : 1).sum();
    }

    private static String toText(Object value) {
        if (value == null) {
            return "";
        }
        return value instanceof BigDecimal d ? d.stripTrailingZeros().toPlainString() : value.toString();
    }

    // ───────────── 내려받기 응답 ─────────────

    public static ResponseEntity<byte[]> xlsxResponse(String fileName, byte[] body) {
        return download(fileName, XLSX, body);
    }

    public static ResponseEntity<byte[]> csvResponse(String fileName, byte[] body) {
        return download(fileName, new MediaType("text", "csv", StandardCharsets.UTF_8), body);
    }

    private static ResponseEntity<byte[]> download(String fileName, MediaType type, byte[] body) {
        return ResponseEntity.ok().contentType(type)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(fileName, StandardCharsets.UTF_8).build().toString())
                .body(body);
    }
}
