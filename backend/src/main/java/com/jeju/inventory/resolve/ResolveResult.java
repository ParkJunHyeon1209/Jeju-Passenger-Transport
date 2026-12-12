package com.jeju.inventory.resolve;

/** 코드 결정 결과: 매핑방법 + 부품종류(없을 수 있음) + 표준코드(없을 수 있음). */
public record ResolveResult(MappingMethod method, Long kindId, Long partId) {

    static ResolveResult of(MappingMethod method, Long kindId, Long partId) {
        return new ResolveResult(method, kindId, partId);
    }
}
