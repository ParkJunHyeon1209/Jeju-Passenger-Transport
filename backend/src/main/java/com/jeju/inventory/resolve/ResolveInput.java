package com.jeju.inventory.resolve;

import com.jeju.inventory.document.Direction;

/**
 * 한 줄의 코드 결정 입력. 입고는 거래처(vendorId)를, 출고는 차량(vehicle)을 쓴다.
 * vehicle이 null이면 차량번호를 못 읽었거나 차량 목록에 없는 것(차량 미확인).
 */
public record ResolveInput(Direction direction, String rawName, String rawPartNo, Long vendorId,
                           VehicleInfo vehicle) {
}
