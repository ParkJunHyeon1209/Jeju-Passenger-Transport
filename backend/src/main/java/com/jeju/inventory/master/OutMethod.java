package com.jeju.inventory.master;

import com.jeju.inventory.common.LabeledCode;

/**
 * 출고 방식(DB v4.3 부품 탭 Q열). 정비일지에 적힌 줄을 재고에서 어떻게 뺄지 정한다.
 * 기획 자료의 "재고 제외"(모터오일 등)는 쓰지 않고 용기 소진으로 합쳤다(2026-12-24 결정)
 */
public enum OutMethod implements LabeledCode {
    /** 적힌 수량만큼 뺀다 */
    NORMAL("일반"),
    /** 덜어 쓰는 부품. 쓴 양(L·KG)은 차량 기록만 남기고, 통·드럼을 다 썼다고 적은 줄만 뺀다 */
    CONTAINER("용기 소진");

    private final String label;

    OutMethod(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }
}
