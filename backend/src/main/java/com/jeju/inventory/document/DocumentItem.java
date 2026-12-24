package com.jeju.inventory.document;

import com.jeju.inventory.master.CapacityUnit;
import com.jeju.inventory.master.OutMethod;
import com.jeju.inventory.resolve.MappingMethod;
import com.jeju.inventory.resolve.PartInfo;
import com.jeju.inventory.resolve.ResolveResult;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** 문서품목(한 줄). 원문품명·원문품번은 증빙이므로 고치지 않는다. */
@Entity
@Table(name = "document_items")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class DocumentItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "document_id")
    private Document document;

    private int lineNo;

    private String rawName;

    private String rawPartNo;

    private Long partKindId;

    private Long partId;

    @Enumerated(EnumType.STRING)
    private MappingMethod mappingMethod;

    /** AI 추천 부품종류 이름(최대 3개). 추천은 코드가 아니라 부품종류다(7장 마 3). */
    @JdbcTypeCode(SqlTypes.JSON)
    private List<String> recommendations;

    private BigDecimal quantity;

    private BigDecimal unitPrice;

    private boolean notPart;

    /** 서류에 적힌 단위 글자 그대로(SET, 세트, 개 등). 증빙이라 고치지 않는다 */
    private String rawUnit;

    /** 이 줄의 단위. 모르면 null이고, SET로 관리하거나 용기 소진인 부품이면 관리팀이 고른다(단위 확인 필요) */
    @Enumerated(EnumType.STRING)
    private UnitKind unitKind;

    /**
     * 표준코드를 정한 그때 그 부품의 SET당 개수(비면 SET로 관리하지 않는 부품). 수량·단가는 이 값으로 환산한 낱개 기준이다.
     * 부품의 값이 나중에 바뀌어도 이 줄은 그때 값으로 남는다(규칙 값은 그 줄에 남긴다)
     */
    private Integer unitsPerSet;

    /**
     * 표준코드를 정한 그때 그 부품의 출고 방식(부품이 없으면 null). 부품의 값이 나중에 바뀌어도 승인한 줄의 재고가
     * 달라지지 않게 줄에 남긴다. DB의 stock_applied가 이 값과 단위로 계산된다(V16)
     */
    @Enumerated(EnumType.STRING)
    private OutMethod outMethod;

    /**
     * 입고 줄의 L·KG를 통·드럼 수로 바꿀 때 쓴 용기당 용량(바꾸지 않은 줄은 null). 값이 있으면 수량·단가는 통·드럼 기준이고
     * 수량 × 이 값이 서류에 적힌 양이다(400L, 200L들이 → 수량 2)
     */
    private BigDecimal containerCapacity;

    public DocumentItem(int lineNo, String rawName, String rawPartNo, BigDecimal quantity, BigDecimal unitPrice) {
        this(lineNo, rawName, rawPartNo, quantity, unitPrice, null);
    }

    public DocumentItem(int lineNo, String rawName, String rawPartNo, BigDecimal quantity, BigDecimal unitPrice,
                        String rawUnit) {
        this.lineNo = lineNo;
        this.rawName = rawName;
        this.rawPartNo = rawPartNo;
        this.quantity = quantity;
        this.unitPrice = unitPrice;
        this.rawUnit = rawUnit;
        this.unitKind = UnitKind.fromWritten(rawUnit);
        this.mappingMethod = MappingMethod.UNREGISTERED;
    }

    /** 판독 실패 사유를 담은 줄(매핑방법 판독 실패). 재판독 전까지 승인을 막는다. */
    public static DocumentItem readFailed(String reason) {
        DocumentItem item = new DocumentItem(1, "(판독 실패) " + reason, null, null, null);
        item.mappingMethod = MappingMethod.READ_FAILED;
        return item;
    }

    void attachTo(Document document) {
        this.document = document;
    }

    /**
     * 표준코드를 정한다. 부품이 바뀌면 SET당 개수도 바뀌므로 수량·단가를 그 부품 기준으로 다시 환산한다.
     *
     * @param part 정한 부품(코드를 정하지 못했으면 null)
     */
    public void applyResolution(ResolveResult result, PartInfo part) {
        this.mappingMethod = result.method();
        this.partKindId = result.kindId();
        this.partId = result.partId();
        this.outMethod = part == null ? null : part.outMethod();
        convertToContainers(part);
        convertUnits(unitKind, part == null ? null : part.unitsPerSet());
    }

    /**
     * 입고 서류에 L·KG로 적힌 용기 소진 부품을 통·드럼 수로 바꾼다(400L ÷ 200L = 2드럼, 단가 3,318원 → 663,600원).
     * 이미 바꾼 줄은 적힌 양으로 되돌린 뒤 지금 부품·구분에 맞게 다시 바꾼다. 줄 금액은 어느 쪽이든 같다.
     */
    public void convertToContainers(PartInfo part) {
        BigDecimal capacity = capacityFor(part);
        if (containerCapacity != null) {
            quantity = quantity == null ? null : quantity.multiply(containerCapacity).setScale(2, RoundingMode.HALF_UP);
            unitPrice = unitPrice == null ? null : unitPrice.divide(containerCapacity, 2, RoundingMode.HALF_UP);
            unitKind = UnitKind.AMOUNT;
            containerCapacity = null;
        }
        if (capacity != null) {
            quantity = quantity.divide(capacity, 2, RoundingMode.HALF_UP);
            unitPrice = unitPrice == null ? null : unitPrice.multiply(capacity).setScale(2, RoundingMode.HALF_UP);
            unitKind = UnitKind.CONTAINER;
            containerCapacity = capacity;
        }
    }

    /**
     * 이 부품이면 적힌 양을 나눌 용기당 용량. 바꿀 수 없으면 null이고, 그러면 단위 확인 필요로 승인을 막는다.
     * 나누어떨어지지 않으면(200L들이에 300L) 잘못 읽었거나 용량이 다른 것이라 1.5드럼으로 넣지 않는다.
     */
    public BigDecimal capacityFor(PartInfo part) {
        if (part == null || part.outMethod() != OutMethod.CONTAINER || part.containerCapacity() == null
                || document.getDirection() != Direction.IN || quantity == null || quantity.signum() <= 0
                || unitKind != UnitKind.AMOUNT && containerCapacity == null
                || CapacityUnit.fromWritten(rawUnit) != part.capacityUnit()) {
            return null;
        }
        BigDecimal written = containerCapacity == null ? quantity : quantity.multiply(containerCapacity);
        return written.remainder(part.containerCapacity()).signum() == 0 ? part.containerCapacity() : null;
    }

    /** 관리팀이 단위를 고른다(단위 확인 필요). 수량·단가를 고른 단위 기준으로 다시 환산한다 */
    public void chooseUnit(UnitKind kind) {
        convertUnits(kind, unitsPerSet);
    }

    /**
     * 관리팀이 이 줄에서 고를 수 있는 단위. 비어 있으면 단위를 고르지 않는 부품이다.
     * 용기 소진 부품의 입고는 "200L"처럼 적혀 있어도 몇 통인지 알아야 재고에 더할 수 있어 쓴 양을 고를 수 없다
     * (용기당 용량이 있고 나누어떨어지면 {@link #convertToContainers}가 이미 통으로 바꿔 놓는다).
     */
    public List<UnitKind> unitChoices() {
        if (outMethod == OutMethod.CONTAINER) {
            return document.getDirection() == Direction.IN ? List.of(UnitKind.CONTAINER)
                    : List.of(UnitKind.CONTAINER, UnitKind.AMOUNT);
        }
        return unitsPerSet == null ? List.of() : List.of(UnitKind.SET, UnitKind.EA);
    }

    /** 단위에 따라 재고가 달라지는 부품인데 단위를 모르는 줄. 승인을 막는다 */
    public boolean unitCheckRequired() {
        List<UnitKind> choices = unitChoices();
        // 통으로 세는 부품의 "1개"는 한 통이다
        boolean oneContainer = outMethod == OutMethod.CONTAINER && unitKind == UnitKind.EA;
        return !choices.isEmpty() && !oneContainer && (unitKind == null || !choices.contains(unitKind));
    }

    /** 승인하면 재고에 반영하는 줄인지. 용기 소진 부품의 쓴 양이면 false(기록만). DB의 stock_applied와 같은 규칙 */
    public boolean stockApplied() {
        return !(outMethod == OutMethod.CONTAINER && unitKind == UnitKind.AMOUNT);
    }

    /** 지금 수량·단가에 곱해진 개수(SET 줄이면 SET당 개수, 아니면 1) */
    public int unitFactor() {
        return unitKind == UnitKind.SET && unitsPerSet != null ? unitsPerSet : 1;
    }

    /**
     * 단위나 SET당 개수가 바뀌면 지금 값에서 비율로 바꾼다(2SET → 20개, 단가 30,000 → 3,000).
     * 적힌 값에서 다시 계산하지 않고 지금 값에서 바꾸어, 관리팀이 고친 수량·단가가 사라지지 않게 한다.
     */
    private void convertUnits(UnitKind kind, Integer newUnitsPerSet) {
        int before = unitFactor();
        this.unitKind = kind;
        this.unitsPerSet = newUnitsPerSet;
        int after = unitFactor();
        if (before == after) {
            return;
        }
        if (quantity != null) {
            quantity = quantity.multiply(BigDecimal.valueOf(after))
                    .divide(BigDecimal.valueOf(before), 2, RoundingMode.HALF_UP);
        }
        if (unitPrice != null) {
            unitPrice = perSet(unitPrice, before).divide(BigDecimal.valueOf(after), 2, RoundingMode.HALF_UP);
        }
    }

    /**
     * 줄 금액(서류에 적힌 금액). 수량이나 단가가 없으면 null.
     * SET 줄은 개당 단가가 나누어떨어지지 않으면(대메달 330,000원 ÷ 7 = 47,142.86원) 그대로 곱했을 때 330,000.02원이 되므로,
     * SET 단가로 되돌려 계산하고 원 단위로 맞춘다. SQL로 더하는 {@link DocumentAmounts#WRITTEN}과 같은 규칙
     */
    public BigDecimal amount() {
        if (quantity == null || unitPrice == null) {
            return null;
        }
        int factor = unitFactor();
        return factor == 1 ? quantity.multiply(unitPrice)
                : quantity.multiply(perSet(unitPrice, factor)).divide(BigDecimal.valueOf(factor), 0, RoundingMode.HALF_UP);
    }

    /** 개당 단가 → SET 단가. 개당으로 나눌 때 소수 둘째 자리에서 반올림한 차이를 원 단위로 맞춰 없앤다 */
    private static BigDecimal perSet(BigDecimal unitPrice, int factor) {
        return factor == 1 ? unitPrice
                : unitPrice.multiply(BigDecimal.valueOf(factor)).setScale(0, RoundingMode.HALF_UP);
    }

    public void applyRecommendations(List<String> kindNames) {
        this.recommendations = kindNames;
        this.mappingMethod = kindNames.isEmpty() ? MappingMethod.NO_RECOMMENDATION : MappingMethod.AI_RECOMMENDED;
    }

    public void changeQuantity(BigDecimal quantity) {
        this.quantity = quantity;
    }

    public void changeUnitPrice(BigDecimal unitPrice) {
        this.unitPrice = unitPrice;
    }

    public void changeNotPart(boolean notPart) {
        this.notPart = notPart;
    }

    /** 화면 표시용 품목 번호: 문서번호-줄번호 2자리(D261124-003-02). */
    public String itemNo() {
        return document.getDocNo() + "-%02d".formatted(lineNo);
    }
}
