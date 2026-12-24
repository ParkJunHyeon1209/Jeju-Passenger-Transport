package com.jeju.inventory.document;

import com.jeju.inventory.common.TimeConfig;
import com.jeju.inventory.master.Part;
import com.jeju.inventory.master.PartRepository;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** 확인 항목 계산에 필요한 그때의 설정값·직전단가를 모아 DocumentChecker를 부른다. 조회와 승인이 같은 계산을 쓴다. */
@Component
@RequiredArgsConstructor
public class DocumentChecks {

    private final SettingService settings;
    private final ReferencePriceQuery referencePrices;
    private final PartRepository partRepository;

    public record Evaluation(DocumentChecker.Context context, DocumentChecker.Result result,
                             Map<Long, ReferencePriceQuery.Reference> references) {
    }

    public Evaluation evaluate(Document doc) {
        var partIds = doc.getItems().stream().map(DocumentItem::getPartId).filter(Objects::nonNull)
                .distinct().toList();
        Map<Long, ReferencePriceQuery.Reference> refs = doc.getDirection() == Direction.IN
                ? referencePrices.find(partIds, doc.getId()) : Map.of();
        // 직전단가는 공급가(부가세 뺀 값)다. 이 서류의 단가에 부가세가 들어 있으면 직전단가에도 부가세를 더해 같은 기준으로 비교한다
        // (DB v4.2 "부가세 포함이면 1.1로 나눠 비교"와 차이 % 판단이 같다). 화면의 직전단가도 이 서류 단가와 나란히 볼 수 있다
        if (!refs.isEmpty() && vatIncluded(doc)) {
            Map<Long, ReferencePriceQuery.Reference> withVat = new HashMap<>();
            refs.forEach((k, v) -> withVat.put(k, new ReferencePriceQuery.Reference(Vat.add(v.price()), v.source())));
            refs = withVat;
        }
        Map<Long, BigDecimal> prices = new HashMap<>();
        refs.forEach((k, v) -> prices.put(k, v.price()));
        DocumentChecker.Context ctx = new DocumentChecker.Context(
                settings.getInt(SettingKey.PRICE_TOLERANCE_PERCENT),
                settings.getInt(SettingKey.DATE_CHECK_DAYS),
                settings.getList(SettingKey.IN_DOC_NAMES),
                settings.getList(SettingKey.OUT_DOC_NAMES),
                prices,
                LocalDate.ofInstant(doc.getRegisteredAt(), TimeConfig.KST), sharedPartIds(doc));
        return new Evaluation(ctx, DocumentChecker.check(doc, ctx), refs);
    }

    /**
     * 서류에 적힌 금액에 부가세가 이미 들어 있는지. 부가세 포함 거래처(DB v4.2 거래처 탭, 예: 조양상사)의 서류이거나
     * 영수증이면 포함. 거래처가 공급가액·모름이거나 거래처를 못 알아봤으면 서류 이름으로만 판단하고,
     * 문서종류도 모르면 거래명세서처럼 별도로 본다. 결산 SQL은 같은 규칙의 DocumentAmounts.VAT_INCLUDED를 쓴다.
     */
    public boolean vatIncluded(Document doc) {
        if (doc.getVendor() != null && Boolean.TRUE.equals(doc.getVendor().getVatIncluded())) {
            return true;
        }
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
                LocalDate.ofInstant(doc.getRegisteredAt(), TimeConfig.KST), sharedPartIds(doc));
        return DocumentChecker.check(doc, ctx);
    }

    /** 이 서류의 부품 중 공용소모품. 차량 없는 출고에서만 쓰므로 그때만 찾는다(목록에서 문서마다 조회하지 않게) */
    private Set<Long> sharedPartIds(Document doc) {
        if (doc.getDirection() != Direction.OUT || doc.getVehicle() != null) {
            return Set.of();
        }
        var partIds = doc.getItems().stream().map(DocumentItem::getPartId).filter(Objects::nonNull).distinct().toList();
        return partRepository.findAllById(partIds).stream().filter(Part::isSharedConsumable).map(Part::getId)
                .collect(Collectors.toSet());
    }
}
