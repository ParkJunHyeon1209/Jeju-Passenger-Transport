package com.jeju.inventory.document;

import com.jeju.inventory.common.TimeConfig;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** 확인 항목 계산에 필요한 그때의 설정값·직전단가를 모아 DocumentChecker를 부른다. 조회와 승인이 같은 계산을 쓴다. */
@Component
@RequiredArgsConstructor
public class DocumentChecks {

    private final SettingService settings;
    private final ReferencePriceQuery referencePrices;

    public record Evaluation(DocumentChecker.Context context, DocumentChecker.Result result,
                             Map<Long, ReferencePriceQuery.Reference> references) {
    }

    public Evaluation evaluate(Document doc) {
        var partIds = doc.getItems().stream().map(DocumentItem::getPartId).filter(Objects::nonNull)
                .distinct().toList();
        Map<Long, ReferencePriceQuery.Reference> refs = doc.getDirection() == Direction.IN
                ? referencePrices.find(partIds, doc.getId()) : Map.of();
        Map<Long, BigDecimal> prices = new HashMap<>();
        refs.forEach((k, v) -> prices.put(k, v.price()));
        DocumentChecker.Context ctx = new DocumentChecker.Context(
                settings.getInt(SettingKey.PRICE_TOLERANCE_PERCENT),
                settings.getInt(SettingKey.DATE_CHECK_DAYS),
                settings.getList(SettingKey.IN_DOC_NAMES),
                settings.getList(SettingKey.OUT_DOC_NAMES),
                prices,
                LocalDate.ofInstant(doc.getRegisteredAt(), TimeConfig.KST));
        return new Evaluation(ctx, DocumentChecker.check(doc, ctx), refs);
    }

    /** 서류에 적힌 금액에 부가세가 이미 들어 있는지(영수증). 문서종류를 모르면 거래명세서처럼 별도로 본다. */
    public boolean vatIncluded(Document doc) {
        return doc.getDocType() != null && settings.getList(SettingKey.VAT_INCLUDED_DOC_NAMES).stream()
                .anyMatch(doc.getDocType()::contains);
    }

    /** 목록용 가벼운 계산: 직전단가는 보지 않는다(단가 오차는 상세에서만). 승인 가능 여부는 같다. */
    public DocumentChecker.Result evaluateLight(Document doc) {
        DocumentChecker.Context ctx = new DocumentChecker.Context(
                settings.getInt(SettingKey.PRICE_TOLERANCE_PERCENT),
                settings.getInt(SettingKey.DATE_CHECK_DAYS),
                settings.getList(SettingKey.IN_DOC_NAMES),
                settings.getList(SettingKey.OUT_DOC_NAMES),
                Map.of(),
                LocalDate.ofInstant(doc.getRegisteredAt(), TimeConfig.KST));
        return DocumentChecker.check(doc, ctx);
    }
}
