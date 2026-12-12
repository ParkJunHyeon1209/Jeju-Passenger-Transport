package com.jeju.inventory.resolve;

import com.jeju.inventory.master.Powertrain;

/** 코드 결정에 쓰는 차량 조건(차종·동력원·연식). 동력원은 차종에서 가져온다. */
public record VehicleInfo(long vehicleId, long typeId, String typeCode, Powertrain powertrain, int modelYear) {
}
