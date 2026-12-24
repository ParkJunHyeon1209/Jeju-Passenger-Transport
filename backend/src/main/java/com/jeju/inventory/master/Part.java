package com.jeju.inventory.master;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.util.HashSet;
import java.util.Set;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * 표준코드(부품). 문서에 쓰인 코드는 바꾸지 않는다: 코드 값은 만든 뒤 고치지 않고,
 * 바꿔야 하면 새 코드를 만들고 옛 코드를 사용 중지한다(PRD 7장 바).
 */
@Entity
@Table(name = "parts")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Part {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String code;

    private String name;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "part_kind_id")
    private PartKind partKind;

    @Enumerated(EnumType.STRING)
    private PartScope scope;

    @Enumerated(EnumType.STRING)
    private Powertrain powertrain;

    private Integer yearFrom;

    private Integer yearTo;

    private String unit;

    private BigDecimal safetyStock;

    private BigDecimal openingStock;

    private BigDecimal lastPrice;

    private boolean active;

    /** SET당 개수(DB v4.2). 값이 있으면 SET로 적힌 입고·출고 줄을 이 수만큼 곱해 낱개로 재고에 넣는다. 비면 SET로 관리하지 않음 */
    private Integer unitsPerSet;

    /** 출고 방식(DB v4.3). 용기 소진이면 통·드럼을 다 썼다고 적은 줄만 재고에서 뺀다 */
    @Enumerated(EnumType.STRING)
    private OutMethod outMethod;

    /** 공용소모품인지(DB v4.3). true면 차량번호 없이 출고할 수 있다. 어느 차에 맞는지는 scope가 따로 정한다 */
    private boolean sharedConsumable;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "part_vehicle_types",
            joinColumns = @JoinColumn(name = "part_id"),
            inverseJoinColumns = @JoinColumn(name = "vehicle_type_id"))
    private Set<VehicleType> vehicleTypes = new HashSet<>();

    /** 용기당 용량(2026-12-24). 통·드럼 하나에 담긴 양. 입고 서류의 L·KG를 통·드럼 수로 바꿀 때 나눈다. 비면 바꾸지 않음 */
    private BigDecimal containerCapacity;

    @Enumerated(EnumType.STRING)
    private CapacityUnit capacityUnit;

    public Part(String code, String name, PartKind partKind, PartScope scope, Powertrain powertrain,
                Integer yearFrom, Integer yearTo, String unit, BigDecimal safetyStock, BigDecimal openingStock,
                BigDecimal lastPrice) {
        this.code = code;
        this.name = name;
        this.partKind = partKind;
        this.scope = scope;
        this.powertrain = powertrain;
        this.yearFrom = yearFrom;
        this.yearTo = yearTo;
        this.unit = unit;
        this.safetyStock = safetyStock;
        this.openingStock = openingStock;
        this.lastPrice = lastPrice;
        this.active = true;
        this.outMethod = OutMethod.NORMAL;
    }

    public void changeName(String name) {
        this.name = name;
    }

    public void changeUnit(String unit) {
        this.unit = unit;
    }

    public void changeSafetyStock(BigDecimal safetyStock) {
        this.safetyStock = safetyStock;
    }

    public void changeOpeningStock(BigDecimal openingStock) {
        this.openingStock = openingStock;
    }

    public void changeApplication(PartScope scope, Powertrain powertrain, Integer yearFrom, Integer yearTo,
                                  Set<VehicleType> vehicleTypes) {
        this.scope = scope;
        this.powertrain = powertrain;
        this.yearFrom = yearFrom;
        this.yearTo = yearTo;
        this.vehicleTypes.clear();
        this.vehicleTypes.addAll(vehicleTypes);
    }

    public void changeActive(boolean active) {
        this.active = active;
    }

    public void changeOutMethod(OutMethod outMethod) {
        this.outMethod = outMethod;
    }

    public void changeSharedConsumable(boolean sharedConsumable) {
        this.sharedConsumable = sharedConsumable;
    }

    /** 용량과 단위는 둘 다 있거나 둘 다 비어 있어야 한다(단위 없는 20은 L인지 KG인지 알 수 없다) */
    public void changeContainerCapacity(BigDecimal containerCapacity, CapacityUnit capacityUnit) {
        this.containerCapacity = containerCapacity;
        this.capacityUnit = capacityUnit;
    }

    public void changeUnitsPerSet(Integer unitsPerSet) {
        this.unitsPerSet = unitsPerSet;
    }
}
