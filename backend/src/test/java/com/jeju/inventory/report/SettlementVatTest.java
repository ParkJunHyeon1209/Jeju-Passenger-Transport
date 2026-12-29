package com.jeju.inventory.report;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import com.fasterxml.jackson.databind.JsonNode;
import com.jeju.inventory.support.ApiTest;
import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

/**
 * 결산 · 대시보드 · 문서 목록의 부가세(PRD 7장 마): 거래명세서 단가는 부가세 별도, 영수증 금액은 부가세 포함.
 * 문서마다 61,200원과 1,000원 두 줄(62,200원)을 넣고, 다른 시험의 문서와 섞이지 않게 날짜를 멀리 떨어뜨린다.
 */
class SettlementVatTest extends ApiTest {

    @Test
    void 영수증은_적힌_금액에_부가세를_또_더하지_않는다() throws Exception {
        MockHttpSession admin = admin();
        String receipt = confirmed(admin, "간이영수증", "2001-01-05");

        JsonNode s = settlement(admin, "2001-01-05");
        assertThat(won(s.get("totalInAmountWithVat"))).isEqualByComparingTo("62200"); // 영수증에 적힌 그대로
        assertThat(won(s.get("totalInAmount"))).isEqualByComparingTo("56546"); // 62,200 - 부가세 5,654
        assertThat(partSum(s)).isEqualByComparingTo("56546"); // 코드별로 더해도 같다

        try (Workbook book = excel(admin, "2001-01-05")) {
            assertAmounts(book, 56546, 5654, 62200);
            Row doc = rowOf(book.getSheet("증빙 문서"), receipt);
            assertThat(doc.getCell(2).getStringCellValue()).isEqualTo("간이영수증");
            assertThat(number(doc, 9)).isEqualTo(56546);
            assertThat(number(doc, 10)).isEqualTo(5654);
            assertThat(number(doc, 11)).isEqualTo(62200);
            // 품목은 사진과 견줄 수 있게 적힌 단가 그대로
            Row item = rowOf(book.getSheet("품목"), receipt);
            assertThat(number(item, 8)).isEqualTo(61200);
            assertThat(item.getCell(10).getStringCellValue()).isEqualTo("포함");
        }
    }

    @Test
    void 거래명세서는_예전처럼_부가세를_더한다() throws Exception {
        MockHttpSession admin = admin();
        String statement = confirmed(admin, "거래명세서", "2001-02-05");

        JsonNode s = settlement(admin, "2001-02-05");
        assertThat(won(s.get("totalInAmount"))).isEqualByComparingTo("62200");
        assertThat(won(s.get("totalInAmountWithVat"))).isEqualByComparingTo("68420");
        try (Workbook book = excel(admin, "2001-02-05")) {
            assertAmounts(book, 62200, 6220, 68420);
            assertThat(number(rowOf(book.getSheet("증빙 문서"), statement), 11)).isEqualTo(68420);
            assertThat(rowOf(book.getSheet("품목"), statement).getCell(10).getStringCellValue()).isEqualTo("별도");
        }
    }

    @Test
    void 같은_거래처에_두_서류가_섞여도_각자의_방식으로_더한다() throws Exception {
        MockHttpSession admin = admin();
        confirmed(admin, "영수증", "2001-03-05");
        confirmed(admin, "거래명세서", "2001-03-05");

        JsonNode s = settlement(admin, "2001-03-05");
        assertThat(won(s.get("totalInAmountWithVat"))).isEqualByComparingTo("130620"); // 62,200 + 68,420
        assertThat(partSum(s)).isEqualByComparingTo(won(s.get("totalInAmount")));
        try (Workbook book = excel(admin, "2001-03-05")) {
            assertAmounts(book, 118746, 11874, 130620);
        }
    }

    @Test
    void 대시보드와_문서_목록도_영수증에_부가세를_또_더하지_않는다() throws Exception {
        MockHttpSession admin = admin();
        JsonNode before = read(admin, "/api/report/dashboard").get("today");
        String receipt = confirmed(admin, "영수증", "2001-04-05");
        JsonNode after = read(admin, "/api/report/dashboard").get("today");
        // 다른 시험이 오늘 승인한 거래명세서 금액은 그대로이므로 늘어난 만큼이 이 영수증이다
        assertThat(won(after.get("inAmount")).subtract(won(before.get("inAmount")))).isEqualByComparingTo("56546");
        assertThat(won(after.get("inAmountWithVat")).subtract(won(before.get("inAmountWithVat"))))
                .isEqualByComparingTo("62200");

        JsonNode row = listed(admin, receipt);
        assertThat(won(row.get("totalAmount"))).isEqualByComparingTo("56546");
        assertThat(won(row.get("totalAmountWithVat"))).isEqualByComparingTo("62200");

        // 상세도 합계는 목록과 같고, 줄의 단가는 사진과 견줄 수 있게 적힌 그대로
        JsonNode detail = read(admin, "/api/documents/" + row.get("id").asLong());
        assertThat(won(detail.get("totalAmount"))).isEqualByComparingTo("56546");
        assertThat(detail.get("vatIncluded").asBoolean()).isTrue();
        assertThat(won(detail.at("/items/0/unitPrice"))).isEqualByComparingTo("61200");

        // 거래명세서와 문서종류를 못 읽은 서류는 예전처럼 부가세를 더한다
        JsonNode statement = listed(admin, confirmed(admin, "거래명세서", "2001-04-05"));
        assertThat(won(statement.get("totalAmount"))).isEqualByComparingTo("62200");
        assertThat(won(statement.get("totalAmountWithVat"))).isEqualByComparingTo("68420");
        JsonNode unknown = listed(admin, confirmed(admin, null, "2001-04-05"));
        assertThat(won(unknown.get("totalAmountWithVat"))).isEqualByComparingTo("68420");
    }

    private JsonNode listed(MockHttpSession admin, String docNo) throws Exception {
        for (JsonNode d : read(admin, "/api/documents?status=CONFIRMED&direction=IN&limit=500")) {
            if (d.get("docNo").asText().equals(docNo)) {
                return d;
            }
        }
        throw new AssertionError("목록에 " + docNo + "이(가) 없음");
    }

    /** 부품 두 줄짜리 확정 입고 문서를 만들고 문서번호를 돌려준다. */
    private String confirmed(MockHttpSession admin, String docType, String day) throws Exception {
        MockHttpSession mech = mechanic();
        long id = register(mech, "IN");
        call(post("/api/documents/mine/" + id + "/confirm"), mech, Map.of(), 200);
        JsonNode doc = read(admin, "/api/documents/" + id);
        for (int line : new int[]{2, 3}) { // 코드가 정해지지 않은 두 줄은 부품 아님으로
            doc = call(put("/api/documents/" + id + "/items/" + doc.get("items").get(line).get("id").asLong()
                    + "/not-part"), admin, Map.of("version", doc.get("version").asLong(), "notPart", true), 200);
        }
        int[] prices = {61200, 1000};
        for (int line = 0; line < prices.length; line++) {
            Map<String, Object> values = new HashMap<>();
            values.put("version", doc.get("version").asLong());
            values.put("quantity", 1);
            values.put("unitPrice", prices[line]);
            doc = call(put("/api/documents/" + id + "/items/" + doc.get("items").get(line).get("id").asLong()
                    + "/values"), admin, values, 200);
        }
        call(post("/api/documents/" + id + "/approve"), admin, Map.of("version", doc.get("version").asLong()), 200);
        jdbc.sql("UPDATE documents SET doc_type = :type, doc_date = CAST(:day AS date) WHERE id = :id")
                .param("type", docType).param("day", day).param("id", id).update();
        return doc.get("docNo").asText();
    }

    private JsonNode settlement(MockHttpSession admin, String day) throws Exception {
        return read(admin, "/api/report/settlement?from=" + day + "&to=" + day);
    }

    private Workbook excel(MockHttpSession admin, String day) throws Exception {
        return WorkbookFactory.create(new ByteArrayInputStream(
                download(admin, "/api/report/settlement/excel?from=" + day + "&to=" + day)));
    }

    /** 요약, 거래처별(거래처 하나), 코드별 합계의 부가세 별도 · 부가세 · 포함 금액. */
    private static void assertAmounts(Workbook book, double supply, double vat, double total) {
        Sheet summary = book.getSheet("요약");
        assertThat(number(summary.getRow(4), 1)).isEqualTo(supply);
        assertThat(number(summary.getRow(5), 1)).isEqualTo(vat);
        assertThat(number(summary.getRow(6), 1)).isEqualTo(total);
        Sheet vendors = book.getSheet("거래처별");
        assertThat(vendors.getLastRowNum()).isEqualTo(1);
        assertThat(number(vendors.getRow(1), 2)).isEqualTo(supply);
        assertThat(number(vendors.getRow(1), 3)).isEqualTo(vat);
        assertThat(number(vendors.getRow(1), 4)).isEqualTo(total);
        Sheet parts = book.getSheet("코드별");
        assertThat(parts.getRow(0).getCell(4).getStringCellValue()).isEqualTo("기간 시작 재고");
        assertThat(parts.getRow(0).getCell(8).getStringCellValue()).isEqualTo("기간 끝 재고");
        for (int i = 1; i <= parts.getLastRowNum(); i++) { // 시작 + 입고 - 출고 + 조정 = 끝
            Row r = parts.getRow(i);
            assertThat(number(r, 4) + number(r, 5) - number(r, 6) + number(r, 7)).isCloseTo(number(r, 8), within(0.001));
        }
        assertThat(parts.getRow(0).getCell(9).getStringCellValue()).isEqualTo("입고금액(부가세 별도)");
        assertThat(parts.getRow(0).getCell(10).getStringCellValue()).isEqualTo("부가세(10%)");
        assertThat(parts.getRow(0).getCell(11).getStringCellValue()).isEqualTo("입고금액(부가세 포함)");
        assertThat(columnSum(parts, 9)).isEqualTo(supply);
        assertThat(columnSum(parts, 10)).isEqualTo(vat);
        assertThat(columnSum(parts, 11)).isEqualTo(total);
    }

    private static double columnSum(Sheet sheet, int column) {
        double sum = 0;
        for (int i = 1; i <= sheet.getLastRowNum(); i++) {
            sum += number(sheet.getRow(i), column);
        }
        return sum;
    }

    private static Row rowOf(Sheet sheet, String docNo) {
        for (Row row : sheet) {
            if (row.getCell(0).getStringCellValue().equals(docNo)) {
                return row;
            }
        }
        throw new AssertionError(sheet.getSheetName() + "에 " + docNo + "이(가) 없음");
    }

    private static double number(Row row, int column) {
        return row.getCell(column).getNumericCellValue();
    }

    private static BigDecimal partSum(JsonNode settlement) {
        BigDecimal sum = BigDecimal.ZERO;
        for (JsonNode p : settlement.get("byPart")) {
            sum = sum.add(won(p.get("inAmount")));
        }
        return sum;
    }

    private static BigDecimal won(JsonNode amount) {
        return amount.decimalValue();
    }
}
