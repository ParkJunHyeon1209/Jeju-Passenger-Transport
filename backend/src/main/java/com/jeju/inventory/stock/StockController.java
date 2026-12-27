package com.jeju.inventory.stock;

import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.common.TableFiles;
import com.jeju.inventory.common.TimeConfig;
import com.jeju.inventory.common.UploadedFile;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequiredArgsConstructor
public class StockController {

    private final StockQueryService stockQueryService;
    private final StockAdjustService stockAdjustService;
    private final StockImportService stockImportService;
    private final StockAdjustmentQueryService stockAdjustmentQueryService;
    private final Clock clock;

    /** 재고 경고는 정비원도 본다(부족 부품 미리 알기). */
    @GetMapping("/api/stock/alerts")
    public List<StockQueryService.StockRow> alerts() {
        return stockQueryService.alerts();
    }

    /** 부족·음수 품목 하나의 거래처별 마지막 입고와 품번. 정비원이 주문할 곳을 찾는다(M-07). */
    @GetMapping("/api/stock/alerts/{partId}")
    public StockQueryService.AlertDetail alertDetail(@PathVariable Long partId) {
        return stockQueryService.alertDetail(partId);
    }

    /** 화면에 보이는 것과 같은 재고 목록을 엑셀로. */
    @GetMapping("/api/stock/excel")
    public ResponseEntity<byte[]> excel(@RequestParam(required = false) Long vehicleId) {
        List<List<Object>> rows = stockQueryService.list(vehicleId).stream().map(r -> List.<Object>of(r.code(),
                r.name(), r.kindName(), r.unit(), r.opening(), r.confirmedIn(), r.confirmedOut(),
                r.adjusted(), r.onHand(),
                r.safetyStock(), r.statusLabel(), r.active() ? "사용" : "중지")).toList();
        return TableFiles.xlsxResponse("재고현황_" + LocalDate.ofInstant(clock.instant(), TimeConfig.KST) + ".xlsx",
                TableFiles.xlsx(List.of(new TableFiles.SheetData("재고 현황", List.of("표준코드", "품명", "부품종류", "단위",
                        "기초재고", "입고", "출고", "조정", "현재고", "안전재고", "상태", "사용"), rows))));
    }

    @GetMapping("/api/stock")
    public List<StockQueryService.StockRow> list(@RequestParam(required = false) Long vehicleId) {
        return stockQueryService.list(vehicleId);
    }

    /** 재고 수량 고치기(서버 관리자만). 차이만큼 재고 조정 한 줄이 쌓인다. */
    @PostMapping("/api/stock/{partId}/adjustments")
    public StockQueryService.StockRow adjust(@PathVariable Long partId,
                                             @RequestBody StockAdjustService.AdjustRequest request,
                                             @AuthenticationPrincipal LoginUser me) {
        return stockAdjustService.adjust(me, partId, request);
    }

    /** 재고 파일 미리보기(서버 관리자만). 현재고와 다른 품목을 알려 줄 뿐 저장하지 않는다. */
    @PostMapping(value = "/api/stock/import/preview", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public StockImportService.Preview importPreview(@RequestPart("file") MultipartFile file) {
        UploadedFile f = UploadedFile.of(file);
        return stockImportService.preview(f.name(), f.bytes());
    }

    /** 여러 품목 한꺼번에 고치기(서버 관리자만). 하나라도 안 되면 모두 저장하지 않는다. */
    @PostMapping("/api/stock/adjustments")
    public StockAdjustService.BulkResult adjustAll(@RequestBody StockAdjustService.BulkRequest request,
                                                   @AuthenticationPrincipal LoginUser me) {
        return stockAdjustService.adjustAll(me, request);
    }

    /** 재고 수정 이력(모든 품목, 최근 것부터). 기간은 조정일(한국 시간) 기준, page는 0부터. */
    @GetMapping("/api/stock/adjustments")
    public StockAdjustmentQueryService.AdjustmentPage adjustments(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "50") int size) {
        return stockAdjustmentQueryService.find(from, to, keyword, page, size);
    }

    /** 품목 하나의 입출고 내역. 기간은 승인일(한국 시간) 기준, page는 0부터. */
    @GetMapping("/api/stock/{partId}/history")
    public StockQueryService.StockHistory history(
            @PathVariable Long partId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "50") int size) {
        return stockQueryService.history(partId, from, to, page, size);
    }
}
