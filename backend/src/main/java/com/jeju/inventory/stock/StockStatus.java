package com.jeju.inventory.stock;

import com.jeju.inventory.common.LabeledCode;

/** 재고 상태(stock_view.status). 음수는 출고가 입고보다 많이 확정된 것으로, 등록 누락·오판독 신호다. */
public enum StockStatus implements LabeledCode {
    NEGATIVE("음수 재고"),
    SHORTAGE("안전재고 미만"),
    NORMAL("정상");

    private final String label;

    StockStatus(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }
}
