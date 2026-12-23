package com.jeju.inventory.stock;

import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.TableFiles;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * 재고 파일 불러오기(서버 관리자만, SecurityConfig). 파일의 수량을 지금 현재고와 견주어 달라질 품목을 보여 주기만 한다.
 * 반영은 화면이 확인한 품목과 사유를 {@link StockAdjustService#adjustAll}로 보내 재고 조정으로 쌓는다(기초재고는 바꾸지 않음).
 */
@Service
@RequiredArgsConstructor
public class StockImportService {

    private static final String CODE = "표준코드";
    /** 앞의 것을 먼저 쓴다. 재고 현황을 내보낸 파일에는 "현재고"가 있어 그 숫자만 고쳐 다시 올릴 수 있다. */
    private static final List<String> QUANTITIES = List.of("수량", "현재고");
    private static final String REASON = "사유";
    /** 엑셀이 "#,##0.##" 서식을 CSV로 저장하면 "22."처럼 점만 남는다. */
    private static final Pattern NUMBER = Pattern.compile("[+-]?\\d+(\\.\\d*)?");

    private final StockQueryService stockQueryService;
    private final SettingService settings;

    public enum RowStatus {
        CHANGE, SAME, ERROR
    }

    /**
     * @param lineNo 엑셀에서 보이는 줄 번호(열 이름이 1번 줄)
     * @param before 지금 현재고. 표준코드를 찾지 못하면 null
     * @param after  파일의 수량. 읽지 못하면 null
     * @param reason 파일의 사유. 열이 없거나 비었으면 null
     */
    public record Row(int lineNo, String code, Long partId, String name, String unit, BigDecimal before,
                      BigDecimal after, String reason, RowStatus status, String error) {
    }

    public record Preview(String fileName, int changed, int same, int errors, List<Row> rows) {
    }

    /** 저장하지 않고, 파일도 보관하지 않는다. */
    public Preview preview(String fileName, byte[] bytes) {
        TableFiles.Table table = TableFiles.read(fileName, bytes, settings.getInt(SettingKey.IMPORT_MAX_ROWS));
        int codeAt = table.columns().indexOf(CODE);
        int quantityAt = QUANTITIES.stream().mapToInt(table.columns()::indexOf).filter(i -> i >= 0).findFirst()
                .orElse(-1);
        int reasonAt = table.columns().indexOf(REASON);
        if (codeAt < 0 || quantityAt < 0) {
            throw ApiException.badRequest("COLUMNS_MISSING", "첫 줄에 '표준코드' 열과 '수량'(또는 '현재고') 열이 있어야 합니다.");
        }
        Map<String, StockQueryService.StockRow> stocks = stockQueryService.list(null).stream()
                .collect(Collectors.toMap(s -> Texts.normalize(s.code()), Function.identity()));
        Map<String, Integer> seen = new HashMap<>();
        List<Row> rows = new ArrayList<>();
        for (int i = 0; i < table.rows().size(); i++) {
            List<String> cells = table.rows().get(i);
            int lineNo = i + 2;
            String code = cell(cells, codeAt);
            String key = Texts.normalize(code);
            StockQueryService.StockRow stock = stocks.get(key);
            BigDecimal after = null;
            RowStatus status;
            String error = null;
            try {
                if (code == null) {
                    throw ApiException.badRequest("CODE_REQUIRED", "표준코드가 비어 있습니다.");
                }
                Integer before = seen.putIfAbsent(key, lineNo);
                if (before != null) {
                    throw ApiException.badRequest("DUPLICATE_ROW", before + "번 줄과 같은 표준코드입니다.");
                }
                if (stock == null) {
                    throw ApiException.badRequest("CODE_NOT_FOUND", "등록되지 않은 표준코드입니다.");
                }
                after = quantity(cell(cells, quantityAt));
                if (after.compareTo(stock.onHand()) == 0) {
                    status = RowStatus.SAME; // 음수 재고도 그대로 둔 줄은 오류가 아니다
                } else {
                    StockAdjustService.checkQuantity(after);
                    status = RowStatus.CHANGE;
                }
            } catch (ApiException e) {
                status = RowStatus.ERROR;
                error = e.getMessage();
            }
            rows.add(new Row(lineNo, stock == null ? code : stock.code(), stock == null ? null : stock.partId(),
                    stock == null ? null : stock.name(), stock == null ? null : stock.unit(),
                    stock == null ? null : stock.onHand(), after, reasonAt < 0 ? null : cell(cells, reasonAt),
                    status, error));
        }
        return new Preview(fileName, count(rows, RowStatus.CHANGE), count(rows, RowStatus.SAME),
                count(rows, RowStatus.ERROR), rows);
    }

    private static BigDecimal quantity(String text) {
        if (text == null) {
            throw ApiException.badRequest("QUANTITY_REQUIRED", "수량이 비어 있습니다. 바꾸지 않을 품목은 줄을 지워 주세요.");
        }
        String number = text.replace(",", "");
        if (!NUMBER.matcher(number).matches()) {
            throw ApiException.badRequest("INVALID_INPUT", "수량이 숫자가 아닙니다: " + text);
        }
        return new BigDecimal(number);
    }

    private static String cell(List<String> cells, int at) {
        return at < cells.size() ? Texts.trimToNull(cells.get(at)) : null;
    }

    private static int count(List<Row> rows, RowStatus status) {
        return (int) rows.stream().filter(r -> r.status() == status).count();
    }
}
