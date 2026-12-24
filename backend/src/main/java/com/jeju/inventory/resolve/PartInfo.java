package com.jeju.inventory.resolve;

import com.jeju.inventory.master.CapacityUnit;
import com.jeju.inventory.master.OutMethod;
import com.jeju.inventory.master.PartScope;
import com.jeju.inventory.master.Powertrain;
import java.math.BigDecimal;
import java.util.Set;

/** 코드 결정용 부품 정보(엔티티와 분리해 DB 없이 단위 시험할 수 있게 함). */
public record PartInfo(long id, String code, String name, long kindId, PartScope scope, Powertrain powertrain,
                       Integer yearFrom, Integer yearTo, Set<Long> vehicleTypeIds, boolean active,
                       Integer unitsPerSet, OutMethod outMethod,
                       BigDecimal containerCapacity, CapacityUnit capacityUnit) {

    /** 이 코드가 차량 조건(동력원·차종·연식)에 맞는지. 빈칸은 조건 없음(PRD 7장 라 1). */
    public boolean fits(VehicleInfo vehicle) {
        return switch (scope) {
            case ALL -> true;
            case POWERTRAIN -> powertrain == vehicle.powertrain();
            case TYPE -> vehicleTypeIds.contains(vehicle.typeId());
            case TYPE_YEAR -> vehicleTypeIds.contains(vehicle.typeId())
                    && (yearFrom == null || vehicle.modelYear() >= yearFrom)
                    && (yearTo == null || vehicle.modelYear() <= yearTo);
        };
    }
}
