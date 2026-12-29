package com.jeju.inventory.document;

import com.jeju.inventory.common.Texts;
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

/**
 * 문서품목(한 줄). 원문품명·원문품번은 증빙이므로 사람이 고치지 않는다.
 * 출고 판독에서 서버가 등록된 이름으로 고쳤거나 다른 크기로 다시 읽은 글자를 쓴 품명만 예외이고, 그때는 처음 읽은 글자를 readName에 남긴다.
 */
@Entity
@Table(name = "document_items")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class DocumentItem {

    private static final int RAW_NAME_MAX = 300;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "document_id")
    private Document document;

    private int lineNo;

    private String rawName;

    /** 사진에서 읽은 품명 글자 그대로(챙바). rawName을 등록된 이름(챔바)으로 고친 줄에만 있다 */
    private String readName;

    private String rawPartNo;

    private Long partKindId;

    private Long partId;

    @Enumerated(EnumType.STRING)
    private MappingMethod mappingMethod;

    /** AI 추천 부품종류 이름(최대 3개). 추천은 코드가 아니라 부품종류다(7장 마 3). */
    @JdbcTypeCode(SqlTypes.JSON)
    private List<String> recommendations;

    private BigDecimal quantity;

    /** 수량을 OCR이 못 읽어 AI가 읽은 값만 있는지. 관리팀이 수량을 저장하면 확인한 것이다 */
    private boolean quantityGuessed;

    private BigDecimal unitPrice;

    private boolean notPart;

    /** 서류에 적힌 단위 글자 그대로(SET, 세트, 개 등). 증빙이라 고치지 않는다 */
    private String rawUnit;

    /** 이 줄의 단위. 모르면 null이고, 단위에 따라 재고가 달라지는 부품이면 관리팀이 고른다(단위 확인 필요) */
    @Enumerated(EnumType.STRING)
    private UnitKind unitKind;

    /** 관리팀이 단위를 직접 골랐는지. 골랐으면 코드를 다시 정해도 적힌 단위로 되돌리지 않는다 */
    private boolean unitConfirmed;

    /** 적힌 수량에 곱해 둔 수(SET당 개수 또는 용기당 용량, 바꾸지 않았으면 1). 금액을 SQL로 더할 때도 이 값을 쓴다 */
    private BigDecimal unitFactor = BigDecimal.ONE;

    /**
     * 표준코드를 정한 그때 그 부품의 SET당 개수(비면 SET로 관리하지 않는 부품). 수량·단가는 이 값으로 환산한 낱개 기준이다.
     * 부품의 값이 나중에 바뀌어도 이 줄은 그때 값으로 남는다(규칙 값은 그 줄에 남긴다)
     */
    private Integer unitsPerSet;

    /**
     * 표준코드를 정한 그때 그 부품의 용기당 용량·사 오는 단위(통·드럼·L)·재고 단위(L·KG). 용량 환산 부품이 아니면 모두 null.
     * 값이 있으면 수량·단가는 L·KG 기준이다(부동액 2드럼 → 400L)
     */
    private BigDecimal containerCapacity;

    private String containerUnit;

    @Enumerated(EnumType.STRING)
    private UnitKind capacityUnit;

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

    /**
     * 판독 실패 사유를 담은 줄(매핑방법 판독 실패). 재판독 전까지 승인을 막는다.
     * 바깥 서버가 긴 오류를 보내면 원문품명 칸(300자)을 넘어 실패 처리 전체가 저장되지 않으므로 줄인다.
     * 전체 사유는 문서의 readError에 있다.
     */
    public static DocumentItem readFailed(String reason) {
        String name = "(판독 실패) " + reason;
        DocumentItem item = new DocumentItem(1,
                name.length() > RAW_NAME_MAX ? name.substring(0, RAW_NAME_MAX - 1) + "…" : name, null, null, null);
        item.mappingMethod = MappingMethod.READ_FAILED;
        return item;
    }

    /** 수량을 OCR이 읽지 못한 줄로 표시한다(판독 결과를 넣을 때) */
    void markQuantityGuessed() {
        this.quantityGuessed = true;
    }

    /** 다른 크기로 다시 읽은 글자를 쓴 줄에 첫 번째로 읽은 품명을 남긴다(품명 확인) */
    void markFirstName(String firstName) {
        this.readName = firstName;
    }

    /** 잘못 읽은 품명을 등록된 이름으로 고치고 읽은 글자를 남긴다 */
    void correctName(String registeredName) {
        keepReadName();
        this.rawName = registeredName;
    }

    /** 품명에 붙은 수량을 나눈다. 코드를 정하기 전에만 쓴다(단위 환산은 코드를 정할 때 한다) */
    void splitQuantity(String name, BigDecimal quantity, String unit) {
        keepReadName();
        this.rawName = name;
        this.quantity = quantity;
        this.quantityGuessed = false;
        if (rawUnit == null) {
            this.rawUnit = unit;
            this.unitKind = UnitKind.fromWritten(unit);
        }
    }

    /** 두 번 고쳐도(수량을 떼고 이름도 고침) 처음 읽은 글자를 남긴다 */
    private void keepReadName() {
        if (readName == null) {
            this.readName = rawName;
        }
    }

    void attachTo(Document document) {
        this.document = document;
    }

    /**
     * 표준코드를 정한다. 부품이 바뀌면 SET당 개수·용기당 용량도 바뀌므로 수량·단가를 그 부품 기준으로 다시 환산한다.
     *
     * @param part 정한 부품(코드를 정하지 못했으면 null)
     */
    public void applyResolution(ResolveResult result, PartInfo part) {
        this.mappingMethod = result.method();
        this.partKindId = result.kindId();
        this.partId = result.partId();
        this.unitsPerSet = part == null ? null : part.unitsPerSet();
        this.containerCapacity = part == null ? null : part.containerCapacity();
        this.containerUnit = part == null ? null : part.containerUnit();
        this.capacityUnit = containerCapacity == null ? null : UnitKind.fromWritten(part.unit());
        if (!unitConfirmed) {
            UnitKind written = UnitKind.fromWritten(rawUnit);
            // 용량 환산 부품이 아니면 통·L은 재고에 쓰이지 않는 글자라 모름으로 둔다
            this.unitKind = capacityUnit != null || written == UnitKind.SET || written == UnitKind.EA ? written : null;
        }
        rescale();
    }

    /** 관리팀이 단위를 고른다(단위 확인 필요). 수량·단가를 고른 단위 기준으로 다시 환산한다 */
    public void chooseUnit(UnitKind kind) {
        this.unitKind = kind;
        this.unitConfirmed = true;
        rescale();
    }

    /** 관리팀이 수량을 재고 단위(L·KG)로 직접 넣었다. 화면의 수량이 이미 재고 단위라 숫자는 바꾸지 않고 단위만 정한다 */
    void confirmCapacityUnit() {
        this.unitKind = capacityUnit;
        this.unitConfirmed = true;
        this.unitFactor = BigDecimal.ONE;
    }

    /** 관리팀이 이 줄에서 고를 수 있는 단위. 비어 있으면 단위를 고르지 않는 부품이다 */
    public List<UnitKind> unitChoices() {
        if (capacityUnit != null) {
            return List.of(capacityUnit, UnitKind.CONTAINER);
        }
        return unitsPerSet == null ? List.of() : List.of(UnitKind.SET, UnitKind.EA);
    }

    /**
     * 단위에 따라 재고가 달라지는 부품인데 단위를 모르는 줄. 승인을 막는다.
     * 용량 환산 부품의 출고는 쓴 양(L·KG)이 적혀야 한다. "1통"은 한 통을 다 쓴 것인지 알 수 없어 관리팀이 고른다(DB v4.3 설정 탭).
     */
    public boolean unitCheckRequired() {
        List<UnitKind> choices = unitChoices();
        if (choices.isEmpty() || unitAssumed()) {
            return false;
        }
        if (unitKind == null || !choices.contains(unitKind)) {
            return true;
        }
        return unitKind == UnitKind.CONTAINER && !unitConfirmed && document.getDirection() == Direction.OUT;
    }

    /**
     * 단위가 적혀 있지 않아 부품의 사 오는 단위로 본 입고 줄(부동액 1 → 1드럼, 요소수 2000 → 2000L).
     * 실제 대장에 요소수 600L를 "1"로 적은 줄이 있어, 단가가 직전단가와 크게 다르면 DocumentChecker가 단위 확인 필요로 막는다.
     */
    public boolean unitAssumed() {
        return capacityUnit != null && !unitConfirmed && Texts.isBlank(rawUnit)
                && document.getDirection() == Direction.IN;
    }

    /** 구분(입고·출고)이 바뀌어 곱한 수가 지금 규칙과 달라졌는지. 코드가 그대로여도 다시 환산해야 한다 */
    boolean unitFactorOutdated() {
        return unitFactor.compareTo(currentFactor()) != 0;
    }

    private BigDecimal currentFactor() {
        if (capacityUnit != null) {
            boolean byContainer = unitAssumed() ? UnitKind.fromWritten(containerUnit) == UnitKind.CONTAINER
                    : unitKind == UnitKind.CONTAINER && !unitCheckRequired();
            return byContainer ? containerCapacity : BigDecimal.ONE;
        }
        return unitKind == UnitKind.SET && unitsPerSet != null ? BigDecimal.valueOf(unitsPerSet) : BigDecimal.ONE;
    }

    /**
     * 곱할 수가 바뀌면 지금 값에서 비율로 바꾼다(2SET → 20개, 단가 30,000 → 3,000).
     * 적힌 값에서 다시 계산하지 않고 지금 값에서 바꾸어, 관리팀이 고친 수량·단가가 사라지지 않게 한다.
     */
    private void rescale() {
        BigDecimal before = unitFactor;
        BigDecimal after = currentFactor();
        this.unitFactor = after;
        if (before.compareTo(after) == 0) {
            return;
        }
        if (quantity != null) {
            quantity = quantity.multiply(after).divide(before, 2, RoundingMode.HALF_UP);
        }
        if (unitPrice != null) {
            // L당 단가는 200을 되곱해도 1원이 어긋나지 않게 소수 넷째 자리까지 둔다
            unitPrice = writtenPrice(unitPrice, before)
                    .divide(after, capacityUnit == null ? 2 : 4, RoundingMode.HALF_UP);
        }
    }

    /**
     * 줄 금액(서류에 적힌 금액). 수량이나 단가가 없으면 null.
     * SET·통 줄은 나눈 단가가 나누어떨어지지 않으면(대메달 330,000원 ÷ 7 = 47,142.86원) 그대로 곱했을 때 330,000.02원이 되므로,
     * 적힌 단가로 되돌려 계산하고 원 단위로 맞춘다. SQL로 더하는 {@link DocumentAmounts#WRITTEN}과 같은 규칙
     */
    public BigDecimal amount() {
        if (quantity == null || unitPrice == null) {
            return null;
        }
        return unitFactor.compareTo(BigDecimal.ONE) == 0 ? quantity.multiply(unitPrice)
                : quantity.multiply(writtenPrice(unitPrice, unitFactor)).divide(unitFactor, 0, RoundingMode.HALF_UP);
    }

    /** 재고 단위당 단가 → 서류에 적힌 SET·통 단가. 나눌 때 반올림한 차이를 원 단위로 맞춰 없앤다 */
    private static BigDecimal writtenPrice(BigDecimal unitPrice, BigDecimal factor) {
        return factor.compareTo(BigDecimal.ONE) == 0 ? unitPrice
                : unitPrice.multiply(factor).setScale(0, RoundingMode.HALF_UP);
    }

    public void applyRecommendations(List<String> kindNames) {
        this.recommendations = kindNames;
        this.mappingMethod = kindNames.isEmpty() ? MappingMethod.NO_RECOMMENDATION : MappingMethod.AI_RECOMMENDED;
    }

    public void changeQuantity(BigDecimal quantity) {
        this.quantity = quantity;
        this.quantityGuessed = false;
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
