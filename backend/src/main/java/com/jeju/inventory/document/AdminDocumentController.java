package com.jeju.inventory.document;

import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.document.DocumentQueryService.AdminListFilter;
import com.jeju.inventory.document.DocumentViews.AdminDocumentDetail;
import com.jeju.inventory.document.DocumentViews.AuditLogView;
import com.jeju.inventory.document.DocumentViews.DocumentPage;
import com.jeju.inventory.document.DocumentViews.DocumentSummary;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.EnumSet;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 관리팀 문서 검토 API(A-01~A-06). 바꾸는 요청은 모두 화면이 가진 version을 함께 보낸다.
 * 응답은 바뀐 뒤의 문서 상세 전체라 화면은 받은 값으로 다시 그리면 된다.
 */
@RestController
@RequestMapping("/api/documents")
@RequiredArgsConstructor
@Validated
public class AdminDocumentController {

    private final DocumentQueryService queryService;
    private final ReviewService reviewService;

    /**
     * 목록. status 생략 시 검토 대기. 쉼표로 여러 개(REVIEW_PENDING,CONFIRMED).
     * registeredBy(정비원 id)와 from·to(등록일, 한국 시간)는 정비원별 문서 내역(A-06)에서 쓴다.
     */
    @GetMapping
    public List<DocumentSummary> list(@RequestParam(required = false) List<DocumentStatus> status,
                                      @RequestParam(required = false) Direction direction,
                                      @RequestParam(required = false) Long registeredBy,
                                      @RequestParam(required = false)
                                      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                      @RequestParam(required = false)
                                      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                      @RequestParam(defaultValue = "200") int limit) {
        var statuses = status == null || status.isEmpty()
                ? EnumSet.of(DocumentStatus.REVIEW_PENDING) : EnumSet.copyOf(status);
        return queryService.adminList(new AdminListFilter(statuses, direction, registeredBy, from, to),
                Math.min(Math.max(limit, 1), 500));
    }

    /** 검토 목록의 한 페이지(page는 0부터). status 생략 시 검토 대기. 목록과 달리 건수 제한 없이 끝까지 넘겨 볼 수 있다. */
    @GetMapping("/page")
    public DocumentPage page(@RequestParam(required = false) List<DocumentStatus> status,
                             @RequestParam(required = false) Direction direction,
                             @RequestParam(defaultValue = "") String keyword,
                             @RequestParam(defaultValue = "0") int page,
                             @RequestParam(defaultValue = "20") int size) {
        var statuses = status == null || status.isEmpty()
                ? EnumSet.of(DocumentStatus.REVIEW_PENDING) : EnumSet.copyOf(status);
        return queryService.adminPage(statuses, direction, keyword, page, size);
    }

    @GetMapping("/{id}")
    public AdminDocumentDetail detail(@PathVariable Long id) {
        return queryService.adminDetail(id);
    }

    @GetMapping("/{id}/audit-logs")
    public List<AuditLogView> auditLogs(@PathVariable Long id) {
        return queryService.documentAuditLogs(id);
    }

    // 줄

    public record KindRequest(long version, @NotNull(message = "부품종류를 골라 주세요.") Long partKindId, boolean remember) {
    }

    @PutMapping("/{id}/items/{itemId}/kind")
    public AdminDocumentDetail selectKind(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                          @PathVariable Long itemId, @Valid @RequestBody KindRequest body) {
        return reviewService.selectKind(me, id, itemId, body.version(), body.partKindId(), body.remember());
    }

    public record PartRequest(long version, @NotNull(message = "표준코드를 골라 주세요.") Long partId, boolean remember) {
    }

    @PutMapping("/{id}/items/{itemId}/part")
    public AdminDocumentDetail selectPart(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                          @PathVariable Long itemId, @Valid @RequestBody PartRequest body) {
        return reviewService.selectPart(me, id, itemId, body.version(), body.partId(), body.remember());
    }

    public record RecommendationRequest(long version, @NotNull(message = "추천 부품종류를 골라 주세요.") String kindName) {
    }

    @PostMapping("/{id}/items/{itemId}/recommendation")
    public AdminDocumentDetail approveRecommendation(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                                     @PathVariable Long itemId,
                                                     @Valid @RequestBody RecommendationRequest body) {
        return reviewService.approveRecommendation(me, id, itemId, body.version(), body.kindName());
    }

    public record ValuesRequest(long version, BigDecimal quantity, BigDecimal unitPrice) {
    }

    @PutMapping("/{id}/items/{itemId}/values")
    public AdminDocumentDetail updateValues(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                            @PathVariable Long itemId, @RequestBody ValuesRequest body) {
        return reviewService.updateValues(me, id, itemId, body.version(), body.quantity(), body.unitPrice());
    }

    public record UnitRequest(long version, @NotNull(message = "단위를 골라 주세요.") UnitKind unit) {
    }

    /** 단위 고르기(단위 확인 필요). SET를 고르면 수량·단가가 SET당 개수로 환산된다(DB v4.2) */
    @PutMapping("/{id}/items/{itemId}/unit")
    public AdminDocumentDetail chooseUnit(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                          @PathVariable Long itemId, @Valid @RequestBody UnitRequest body) {
        return reviewService.chooseUnit(me, id, itemId, body.version(), body.unit());
    }

    public record NotPartRequest(long version, boolean notPart) {
    }

    @PutMapping("/{id}/items/{itemId}/not-part")
    public AdminDocumentDetail setNotPart(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                          @PathVariable Long itemId, @RequestBody NotPartRequest body) {
        return reviewService.setNotPart(me, id, itemId, body.version(), body.notPart());
    }

    public record AddItemRequest(long version, String rawName, String rawPartNo, BigDecimal quantity,
                                 BigDecimal unitPrice) {
    }

    @PostMapping("/{id}/items")
    public AdminDocumentDetail addItem(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                       @RequestBody AddItemRequest body) {
        return reviewService.addItem(me, id, body.version(), body.rawName(), body.rawPartNo(), body.quantity(),
                body.unitPrice());
    }

    /** 삭제 사유를 본문으로 받아야 해서 DELETE 대신 POST를 쓴다. */
    @PostMapping("/{id}/items/{itemId}/remove")
    public AdminDocumentDetail removeItem(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                          @PathVariable Long itemId, @RequestBody ReasonRequest body) {
        return reviewService.removeItem(me, id, itemId, body.version(), body.reason());
    }

    // 머리 정보

    public record VehicleRequest(long version, @NotNull(message = "차량을 골라 주세요.") Long vehicleId) {
    }

    @PutMapping("/{id}/vehicle")
    public AdminDocumentDetail changeVehicle(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                             @Valid @RequestBody VehicleRequest body) {
        return reviewService.changeVehicle(me, id, body.version(), body.vehicleId());
    }

    public record HeaderRequest(long version, LocalDate docDate, Long vendorId) {
    }

    @PutMapping("/{id}/header")
    public AdminDocumentDetail changeHeader(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                            @RequestBody HeaderRequest body) {
        return reviewService.changeHeader(me, id, body.version(), body.docDate(), body.vendorId());
    }

    public record DirectionRequest(long version, @NotNull(message = "입고·출고를 골라 주세요.") Direction direction) {
    }

    @PutMapping("/{id}/direction")
    public AdminDocumentDetail changeDirection(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                               @Valid @RequestBody DirectionRequest body) {
        return reviewService.changeDirection(me, id, body.version(), body.direction());
    }

    public record VersionRequest(long version) {
    }

    @PostMapping("/{id}/reresolve")
    public AdminDocumentDetail reresolve(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                         @RequestBody VersionRequest body) {
        return reviewService.reresolve(me, id, body.version());
    }

    @PostMapping("/{id}/reread")
    public AdminDocumentDetail reread(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                      @RequestBody VersionRequest body) {
        return reviewService.reread(me, id, body.version());
    }

    @PostMapping("/{id}/approve")
    public AdminDocumentDetail approve(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                       @RequestBody VersionRequest body) {
        return reviewService.approve(me, id, body.version());
    }

    public record ReasonRequest(long version, String reason) {
    }

    @PostMapping("/{id}/reject")
    public AdminDocumentDetail reject(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                      @RequestBody ReasonRequest body) {
        return reviewService.reject(me, id, body.version(), body.reason());
    }

    @PostMapping("/{id}/unapprove")
    public AdminDocumentDetail unapprove(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                         @RequestBody ReasonRequest body) {
        return reviewService.unapprove(me, id, body.version(), body.reason());
    }
}
